-- O AprovaArte como portal independente do squad.
--
-- A equipe (ou um bot, logado como membro) monta a pauta pelo painel ou pela
-- linha de comando: cliente do cadastro, peças, artes, legendas. O caminho do
-- squad continua funcionando, mas pauta que veio dele (`origem_run_id`) fica só
-- leitura para quem está logado — quem a altera é o squad, via service_role.
--
-- ADITIVA e segura de aplicar antes do front: nada aqui muda o que o cliente vê
-- em pauta que já existe, exceto ganhar a marca do cliente quando houver.
--
-- O que entra:
--   1. Marca do cliente (`clientes.logo_url`, cores, tema) e bucket público
--      `marcas` para os logos. Logo não é confidencial; arte de campanha é.
--   2. `bloco_arquivos.ordem`: a ordem dos slides de uma peça. Zero para tudo
--      que já existe, que mantém a ordem de antes (item, criação, id).
--   3. Guarda: membro logado não altera versão/peça/arte de pauta do squad.
--   4. `nova_versao`, `ativar_versao`: versão nova como rascunho (o cliente
--      continua vendo a anterior) e publicação atômica.
--   5. `resolver_apontamento`: a equipe marca o apontamento do cliente como
--      resolvido e responde. A policy de update só deixava o autor, e o autor
--      do apontamento do cliente é ninguém (`criado_por` nulo).
--   6. Upload de membros no bucket das artes, só debaixo de `manual/`: o
--      painel e os bots não conseguem sobrescrever arquivo do squad.
--   7. `pauta_publica` devolve `marca` (do `cliente_id`, ou do cadastro com o
--      mesmo nome — é assim que pauta do squad, que só grava o nome, ganha
--      a marca) e ordena as artes por `ordem`.
--   8. Portal por cliente: `clientes.slug` (aprova.../brb) e uma chave secreta
--      por cliente, que a equipe gera, troca e revoga. O endereço sozinho não
--      abre nada; com a chave, lista as pautas daquele cliente.

begin;

-- ── 1. Marca do cliente ─────────────────────────────────────────────────────

alter table public.clientes
  add column if not exists logo_url text,
  add column if not exists cor_primaria text,
  add column if not exists cor_secundaria text,
  add column if not exists tema text not null default 'padrao';

alter table public.clientes drop constraint if exists clientes_cor_primaria_hex;
alter table public.clientes add constraint clientes_cor_primaria_hex
  check (cor_primaria is null or cor_primaria ~ '^#[0-9A-Fa-f]{6}$');
alter table public.clientes drop constraint if exists clientes_cor_secundaria_hex;
alter table public.clientes add constraint clientes_cor_secundaria_hex
  check (cor_secundaria is null or cor_secundaria ~ '^#[0-9A-Fa-f]{6}$');
-- Os temas são definidos no front (src/lib/temasCliente.ts). Trocar o desenho
-- de um tema é mudar lá; criar um tema novo é acrescentar aqui e lá.
alter table public.clientes drop constraint if exists clientes_tema_conhecido;
alter table public.clientes add constraint clientes_tema_conhecido
  check (tema in ('padrao', 'brb'));

insert into storage.buckets (id, name, public)
values ('marcas', 'marcas', true)
on conflict (id) do nothing;

drop policy if exists marcas_membros_sobem on storage.objects;
create policy marcas_membros_sobem on storage.objects
  for insert to authenticated
  with check (bucket_id = 'marcas' and public.is_membro());

-- ── 2. Ordem dos slides ─────────────────────────────────────────────────────

alter table public.bloco_arquivos
  add column if not exists ordem integer not null default 0;

-- ── 3. Pauta do squad é só leitura para quem está logado ────────────────────
--
-- `security invoker` de propósito: dentro de uma função `security definer`
-- (as do cliente, `nova_versao`...) `current_user` é o dono, e a guarda não se
-- aplica — essas funções têm regra própria. O squad usa service_role, que
-- também não é `authenticated`. Sobra exatamente o painel e os bots.

create or replace function public.guard_pauta_do_squad()
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  v_pauta uuid;
  v_run text;
  v_linha record;
begin
  if current_user <> 'authenticated' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_linha := case when tg_op = 'DELETE' then old else new end;

  if tg_table_name = 'pauta_versoes' then
    v_pauta := v_linha.pauta_id;
  elsif tg_table_name = 'blocos_material' then
    select v.pauta_id into v_pauta from pauta_versoes v where v.id = v_linha.versao_id;
  elsif tg_table_name = 'bloco_itens' then
    select v.pauta_id into v_pauta
    from blocos_material b join pauta_versoes v on v.id = b.versao_id
    where b.id = v_linha.bloco_id;
  elsif tg_table_name = 'bloco_arquivos' then
    select v.pauta_id into v_pauta
    from bloco_itens i
    join blocos_material b on b.id = i.bloco_id
    join pauta_versoes v on v.id = b.versao_id
    where i.id = v_linha.item_id;
  end if;

  select origem_run_id into v_run from pautas where id = v_pauta;
  if v_run is not null then
    raise exception 'Esta pauta veio do squad e é só leitura no painel.' using errcode = '42501';
  end if;

  return v_linha;
end;
$$;

drop trigger if exists guard_squad on public.pauta_versoes;
create trigger guard_squad before insert or update or delete on public.pauta_versoes
  for each row execute function public.guard_pauta_do_squad();
drop trigger if exists guard_squad on public.blocos_material;
create trigger guard_squad before insert or update or delete on public.blocos_material
  for each row execute function public.guard_pauta_do_squad();
drop trigger if exists guard_squad on public.bloco_itens;
create trigger guard_squad before insert or update or delete on public.bloco_itens
  for each row execute function public.guard_pauta_do_squad();
drop trigger if exists guard_squad on public.bloco_arquivos;
create trigger guard_squad before insert or update or delete on public.bloco_arquivos
  for each row execute function public.guard_pauta_do_squad();

-- ── 4. Versões ──────────────────────────────────────────────────────────────

-- Copia a versão ativa como rascunho (inativa) e devolve o id. O cliente
-- continua vendo a versão anterior até `ativar_versao`. As decisões vão junto:
-- peça que não mudar continua aprovada; a tela zera a decisão de quem mudar.
-- Já existe rascunho mais novo que a ativa? Devolve ele em vez de criar outro.
create or replace function public.nova_versao(p_pauta uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_run text;
  v_ativa uuid;
  v_ativa_num integer;
  v_rascunho uuid;
  v_nova uuid;
  v_bloco record;
  v_item record;
  v_novo_bloco uuid;
  v_novo_item uuid;
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select origem_run_id into v_run from pautas where id = p_pauta;
  if not found then
    raise exception 'Pauta não encontrada.';
  end if;
  if v_run is not null then
    raise exception 'Esta pauta veio do squad: a versão nova sai de lá.' using errcode = '42501';
  end if;

  select id, numero_versao into v_ativa, v_ativa_num
  from pauta_versoes where pauta_id = p_pauta and ativa;

  select id into v_rascunho from pauta_versoes
  where pauta_id = p_pauta and not ativa and numero_versao > coalesce(v_ativa_num, 0)
  order by numero_versao desc limit 1;
  if v_rascunho is not null then
    return v_rascunho;
  end if;

  insert into pauta_versoes (pauta_id, numero_versao, ativa)
  values (p_pauta,
          coalesce((select max(numero_versao) from pauta_versoes where pauta_id = p_pauta), 0) + 1,
          false)
  returning id into v_nova;

  if v_ativa is null then
    return v_nova;
  end if;

  for v_bloco in select * from blocos_material where versao_id = v_ativa order by ordem loop
    insert into blocos_material
      (versao_id, tipo_material, status, ordem, origem_peca_id, origem_version, data_postagem,
       decisao_status, decisao_nota, decisao_por, decisao_em)
    values
      (v_nova, v_bloco.tipo_material, v_bloco.status, v_bloco.ordem, v_bloco.origem_peca_id,
       v_bloco.origem_version, v_bloco.data_postagem,
       v_bloco.decisao_status, v_bloco.decisao_nota, v_bloco.decisao_por, v_bloco.decisao_em)
    returning id into v_novo_bloco;

    for v_item in select * from bloco_itens where bloco_id = v_bloco.id order by ordem loop
      insert into bloco_itens (bloco_id, titulo, texto_conteudo, hashtags, ordem)
      values (v_novo_bloco, v_item.titulo, v_item.texto_conteudo, v_item.hashtags, v_item.ordem)
      returning id into v_novo_item;

      insert into bloco_arquivos (item_id, url, tipo, nome_arquivo, tamanho, ordem)
      select v_novo_item, a.url, a.tipo, a.nome_arquivo, a.tamanho, a.ordem
      from bloco_arquivos a where a.item_id = v_item.id;
    end loop;
  end loop;

  return v_nova;
end;
$$;

-- Publica: a versão passa a ser a que o cliente vê, e a pauta volta a esperar
-- resposta. A entrega anterior deixa de valer — versão nova é pergunta nova.
create or replace function public.ativar_versao(p_versao uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_pauta uuid;
  v_run text;
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select v.pauta_id, p.origem_run_id into v_pauta, v_run
  from pauta_versoes v join pautas p on p.id = v.pauta_id
  where v.id = p_versao;
  if v_pauta is null then
    raise exception 'Versão não encontrada.';
  end if;
  if v_run is not null then
    raise exception 'Esta pauta veio do squad: quem publica é ele.' using errcode = '42501';
  end if;
  if not exists (select 1 from blocos_material where versao_id = p_versao) then
    raise exception 'A versão não tem nenhuma peça.';
  end if;

  update pauta_versoes set ativa = false where pauta_id = v_pauta and ativa and id <> p_versao;
  update pauta_versoes set ativa = true where id = p_versao;
  update pautas
  set status = 'aguardando_aprovacao',
      publicado_em = now(),
      revisao_enviada_em = null,
      revisao_enviada_por = null
  where id = v_pauta;
end;
$$;

-- ── 5. Resolver apontamento do cliente ──────────────────────────────────────

create or replace function public.resolver_apontamento(
  p_id uuid, p_resolvido boolean, p_resposta text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update comentarios_pontuais
  set resolvido = p_resolvido,
      resposta = coalesce(nullif(trim(coalesce(p_resposta, '')), ''), resposta),
      respondido_por = case
        when nullif(trim(coalesce(p_resposta, '')), '') is not null or p_resolvido then auth.uid()
        else respondido_por end,
      data_resposta = case
        when nullif(trim(coalesce(p_resposta, '')), '') is not null then now()
        else data_resposta end
  where id = p_id;
  if not found then
    raise exception 'Apontamento não encontrado.';
  end if;
end;
$$;

revoke all on function public.nova_versao(uuid) from public, anon;
revoke all on function public.ativar_versao(uuid) from public, anon;
revoke all on function public.resolver_apontamento(uuid, boolean, text) from public, anon;
grant execute on function public.nova_versao(uuid) to authenticated;
grant execute on function public.ativar_versao(uuid) to authenticated;
grant execute on function public.resolver_apontamento(uuid, boolean, text) to authenticated;

-- ── 6. Upload de membros, só em manual/ ─────────────────────────────────────

drop policy if exists pauta_arquivos_membros_sobem on storage.objects;
create policy pauta_arquivos_membros_sobem on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pauta-arquivos' and name like 'manual/%' and public.is_membro());

-- ── 7. O que o cliente vê: marca e ordem dos slides ─────────────────────────

create or replace function public.marca_da_pauta(p_cliente_id uuid, p_cliente text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome', c.nome, 'logo_url', c.logo_url, 'tema', c.tema,
    'cor_primaria', c.cor_primaria, 'cor_secundaria', c.cor_secundaria
  )
  from clientes c
  where c.ativo and (
    c.id = p_cliente_id
    or (p_cliente_id is null and lower(trim(c.nome)) = lower(trim(p_cliente)))
  )
  order by (c.id = p_cliente_id) desc nulls last, c.created_at
  limit 1;
$$;
revoke all on function public.marca_da_pauta(uuid, text) from public, anon, authenticated;

create or replace function public.pauta_publica(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pauta', jsonb_build_object(
      'id', p.id, 'titulo', p.titulo, 'cliente', p.cliente,
      'descricao', p.descricao, 'data_prazo', p.data_prazo, 'status', p.status,
      'revisao_enviada_em', p.revisao_enviada_em,
      'revisao_enviada_por', p.revisao_enviada_por,
      'link_expira_em', p.token_expira_em,
      'marca', public.marca_da_pauta(p.cliente_id, p.cliente)
    ),
    'pecas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id,
        'peca', b.origem_peca_id,
        'tipo', b.tipo_material,
        'data_postagem', b.data_postagem,
        'ordem', b.ordem,
        'decisao', b.decisao_status,
        'decisao_nota', b.decisao_nota,
        'decisao_por', b.decisao_por,
        'decisao_em', b.decisao_em,
        'chamada', primeiro.titulo,
        'legenda', primeiro.texto_conteudo,
        'hashtags', primeiro.hashtags,
        'arquivos', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', a.id, 'url', a.url, 'tipo', a.tipo, 'nome', a.nome_arquivo,
            'caminho', public.caminho_da_arte(a.url),
            'item_ordem', i.ordem, 'item_titulo', i.titulo
          ) order by i.ordem, a.ordem, a.created_at, a.id)
          from bloco_itens i
          join bloco_arquivos a on a.item_id = i.id
          where i.bloco_id = b.id
        ), '[]'::jsonb),
        'comentarios', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', c.id, 'x', c.x_coordenada, 'y', c.y_coordenada,
            'arquivo_id', c.arquivo_id,
            'texto', c.comentario, 'autor', c.autor_nome,
            'resolvido', c.resolvido, 'resposta', c.resposta,
            'criado_em', c.created_at
          ) order by c.created_at, c.id)
          from comentarios_pontuais c where c.bloco_id = b.id
        ), '[]'::jsonb)
      ) order by b.ordem, b.origem_peca_id)
      from blocos_material b
      left join lateral (
        select * from bloco_itens x where x.bloco_id = b.id order by x.ordem, x.id limit 1
      ) primeiro on true
      where b.versao_id = v.id
    ), '[]'::jsonb)
  )
  from pautas p
  join pauta_versoes v on v.pauta_id = p.id and v.ativa
  where p.id = public.pauta_do_token(p_token);
$$;

grant execute on function public.pauta_publica(text) to anon, authenticated;

-- ── 8. Portal por cliente ───────────────────────────────────────────────────
--
-- aprova.morpheu.io/brb#<chave>. A chave vai depois do `#`: o navegador não a
-- manda em requisição nenhuma, então ela não aparece em log de servidor nem
-- em Referer. Sem chave válida o portal devolve nulo — a tela não sabe nem se
-- o cliente existe.
--
-- A chave fica em texto, como `pautas.token_publico`: a equipe precisa
-- copiar o link de novo sem gerar outro. Quem lê `clientes` já é membro.

alter table public.clientes
  add column if not exists slug text,
  add column if not exists portal_chave text,
  add column if not exists portal_chave_em timestamptz;

create unique index if not exists clientes_slug_idx on public.clientes(slug) where slug is not null;
create unique index if not exists clientes_portal_chave_idx on public.clientes(portal_chave) where portal_chave is not null;

alter table public.clientes drop constraint if exists clientes_slug_formato;
-- Minúsculas, números e hífen. Os nomes das rotas do painel ficam de fora:
-- /equipe não pode virar o portal de um cliente chamado "Equipe".
alter table public.clientes add constraint clientes_slug_formato check (
  slug is null or (
    slug ~ '^[a-z0-9][a-z0-9-]{1,29}$'
    and slug not in ('auth', 'aprovacao', 'pauta', 'pautas', 'criar-pauta', 'clientes', 'equipe',
                     'configuracoes', 'trocar-senha', 'assets', 'api', 'admin', 'login', 'c', 'montar')
  )
);

create or replace function public.gerar_chave_portal(p_cliente uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_chave text;
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  v_chave := encode(gen_random_bytes(24), 'hex');
  update clientes set portal_chave = v_chave, portal_chave_em = now() where id = p_cliente;
  if not found then
    raise exception 'Cliente não encontrado.';
  end if;
  return v_chave;
end;
$$;

create or replace function public.revogar_chave_portal(p_cliente uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update clientes set portal_chave = null, portal_chave_em = now() where id = p_cliente;
  if not found then
    raise exception 'Cliente não encontrado.';
  end if;
end;
$$;

revoke all on function public.gerar_chave_portal(uuid) from public, anon;
revoke all on function public.revogar_chave_portal(uuid) from public, anon;
grant execute on function public.gerar_chave_portal(uuid) to authenticated;
grant execute on function public.revogar_chave_portal(uuid) to authenticated;

-- As pautas do cliente que o link ainda abre: publicadas (versão ativa), link
-- nem vencido nem revogado. A pauta com o link revogado some do portal também
-- — revogar é cortar o acesso, não esconder um dos caminhos.
create or replace function public.portal_cliente(p_slug text, p_chave text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cliente', jsonb_build_object(
      'nome', c.nome, 'slug', c.slug, 'logo_url', c.logo_url, 'tema', c.tema,
      'cor_primaria', c.cor_primaria, 'cor_secundaria', c.cor_secundaria
    ),
    'pautas', coalesce((
      select jsonb_agg(x.j order by x.aberta desc, x.publicado_em desc nulls last)
      from (
        select
          (p.status = 'aguardando_aprovacao' and p.revisao_enviada_em is null) as aberta,
          p.publicado_em,
          jsonb_build_object(
            'titulo', p.titulo,
            'status', p.status,
            'data_prazo', p.data_prazo,
            'publicado_em', p.publicado_em,
            'revisao_enviada_em', p.revisao_enviada_em,
            'link_expira_em', p.token_expira_em,
            'token', p.token_publico,
            'total', (select count(*) from blocos_material b where b.versao_id = v.id),
            'decididas', (select count(*) from blocos_material b
                          where b.versao_id = v.id and b.decisao_status <> 'pendente'),
            'capa', (select a.url from blocos_material b
                     join bloco_itens i on i.bloco_id = b.id
                     join bloco_arquivos a on a.item_id = i.id
                     where b.versao_id = v.id
                     order by b.ordem, i.ordem, a.ordem, a.created_at limit 1),
            'capa_caminho', (select public.caminho_da_arte(a.url) from blocos_material b
                     join bloco_itens i on i.bloco_id = b.id
                     join bloco_arquivos a on a.item_id = i.id
                     where b.versao_id = v.id
                     order by b.ordem, i.ordem, a.ordem, a.created_at limit 1)
          ) as j
        from pautas p
        join pauta_versoes v on v.pauta_id = p.id and v.ativa
        where (p.cliente_id = c.id
               or (p.cliente_id is null and lower(trim(p.cliente)) = lower(trim(c.nome))))
          and p.id = public.pauta_do_token(p.token_publico)
      ) x
    ), '[]'::jsonb)
  )
  from clientes c
  where c.ativo
    and c.slug = lower(p_slug)
    and c.portal_chave is not null
    and p_chave is not null
    and length(p_chave) >= 32
    and c.portal_chave = p_chave;
$$;

grant execute on function public.portal_cliente(text, text) to anon, authenticated;

commit;
