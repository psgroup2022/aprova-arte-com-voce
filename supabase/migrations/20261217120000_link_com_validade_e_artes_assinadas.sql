-- Link do cliente com validade e revogação, e artes servidas por URL assinada.
--
-- Preparação para o piloto com a Previdência BRB, em que material de campanha
-- é confidencial. Esta migration é ADITIVA: aplicada sozinha, nada muda para
-- quem já usa. O squad continua publicando via service_role do mesmo jeito,
-- os links existentes continuam abrindo (validade nula = sem prazo) e o bucket
-- continua público. Fechar o bucket é um passo separado, manual, que só deve
-- acontecer depois da Edge Function `artes-assinadas` e do front novo estarem
-- no ar: ver `supabase/pendentes/README.md`.
--
-- O que entra:
--
-- 1. `pautas.token_expira_em` e `pautas.token_revogado_em`. Um link revogado
--    ou vencido passa a se comportar como link inexistente nas quatro funções
--    públicas — inclusive para gravar.
-- 2. `pauta_do_token(token)`: o único lugar que decide se um token abre uma
--    pauta. Antes cada função repetia o `where` e as quatro podiam divergir.
-- 3. `pauta_publica` devolve, por arte, o `caminho` no bucket (para a Edge
--    Function assinar) e, na pauta, `link_expira_em` (para a tela avisar).
-- 4. `revogar_link` e `renovar_link` para a equipe.
-- 5. Leitura do bucket `pauta-arquivos` para membros logados, que é o que o
--    painel precisa para gerar URL assinada quando o bucket fechar.
--
-- Convivência com o squad: na republicação ele grava em `token_publico` o
-- valor que lê do banco (`existente.token_publico`), então um link renovado
-- aqui sobrevive à republicação. Ele não toca em `token_revogado_em`: um link
-- revogado continua revogado depois de republicar, até alguém gerar um novo.

begin;

-- ── Colunas ─────────────────────────────────────────────────────────────────

alter table public.pautas
  add column if not exists token_expira_em timestamptz,
  add column if not exists token_revogado_em timestamptz;

comment on column public.pautas.token_expira_em is
  'Depois disso o link do cliente não abre nem grava. Nulo = sem prazo (comportamento anterior).';
comment on column public.pautas.token_revogado_em is
  'Link cortado pela equipe. Só volta a valer com renovar_link, que gera outro token.';

-- ── Quem o token abre ───────────────────────────────────────────────────────

create or replace function public.pauta_do_token(p_token text)
returns uuid language sql stable security definer set search_path = public as $$
  select p.id
  from pautas p
  join pauta_versoes v on v.pauta_id = p.id and v.ativa
  where p_token is not null
    and length(p_token) >= 32
    and p.token_publico = p_token
    and p.token_revogado_em is null
    and (p.token_expira_em is null or p.token_expira_em > now())
  limit 1;
$$;

-- Uso interno das funções abaixo, que rodam como dono. Ninguém de fora
-- precisa perguntar "esse token vale?" sem levar junto a pauta.
revoke all on function public.pauta_do_token(text) from public, anon, authenticated;

-- O caminho dentro do bucket, a partir da URL pública que o squad grava em
-- `bloco_arquivos.url` (…/storage/v1/object/public/pauta-arquivos/<caminho>).
-- Nulo para qualquer outra coisa: arte fora do bucket não se assina.
create or replace function public.caminho_da_arte(p_url text)
returns text language sql immutable set search_path = public as $$
  select nullif(substring(p_url from '/storage/v1/object/(?:public|sign|authenticated)/pauta-arquivos/([^?#]+)'), '');
$$;

-- ── O que o cliente vê ──────────────────────────────────────────────────────

create or replace function public.pauta_publica(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pauta', jsonb_build_object(
      'id', p.id, 'titulo', p.titulo, 'cliente', p.cliente,
      'descricao', p.descricao, 'data_prazo', p.data_prazo, 'status', p.status,
      'revisao_enviada_em', p.revisao_enviada_em,
      'revisao_enviada_por', p.revisao_enviada_por,
      'link_expira_em', p.token_expira_em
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
          ) order by i.ordem, a.created_at, a.id)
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

-- ── Escritas do cliente: mesma regra de antes, porta de entrada única ───────

create or replace function public.decidir_bloco(
  p_token text, p_bloco_id uuid, p_status text, p_nota text, p_por text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_pauta uuid;
begin
  if p_status not in ('aprovada', 'reprovada') then
    raise exception 'Decisão inválida.';
  end if;
  if p_status = 'reprovada' and coalesce(trim(p_nota), '') = '' then
    raise exception 'Diga no comentário o que precisa mudar.';
  end if;
  if coalesce(trim(p_por), '') = '' then
    raise exception 'Identifique quem está revisando.';
  end if;

  select p.id into v_pauta
  from pautas p
  join pauta_versoes v on v.pauta_id = p.id and v.ativa
  join blocos_material b on b.versao_id = v.id
  where p.id = public.pauta_do_token(p_token) and b.id = p_bloco_id;

  if v_pauta is null then
    raise exception 'Peça não encontrada neste link.';
  end if;

  update blocos_material
  set decisao_status = p_status::decisao_cliente,
      decisao_nota = nullif(trim(coalesce(p_nota, '')), ''),
      decisao_por = trim(p_por),
      decisao_em = now()
  where id = p_bloco_id;

  update pautas set revisao_enviada_em = null, revisao_enviada_por = null
  where id = v_pauta and revisao_enviada_em is not null;

  return public.pauta_publica(p_token);
end;
$$;

create or replace function public.comentar_bloco(
  p_token text, p_bloco_id uuid, p_arquivo_id uuid,
  p_x integer, p_y integer, p_texto text, p_por text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_pauta uuid;
begin
  if coalesce(trim(p_texto), '') = '' then
    raise exception 'O comentário não pode ficar vazio.';
  end if;

  select p.id into v_pauta
  from pautas p
  join pauta_versoes v on v.pauta_id = p.id and v.ativa
  join blocos_material b on b.versao_id = v.id
  where p.id = public.pauta_do_token(p_token) and b.id = p_bloco_id;

  if v_pauta is null then
    raise exception 'Peça não encontrada neste link.';
  end if;

  insert into comentarios_pontuais
    (pauta_id, bloco_id, arquivo_id, x_coordenada, y_coordenada, comentario, autor_nome)
  values
    (v_pauta, p_bloco_id, p_arquivo_id,
     greatest(0, least(100, coalesce(p_x, 0))),
     greatest(0, least(100, coalesce(p_y, 0))),
     trim(p_texto), nullif(trim(coalesce(p_por, '')), ''));

  update blocos_material
  set decisao_status = 'reprovada',
      decisao_por = coalesce(nullif(trim(coalesce(p_por, '')), ''), decisao_por),
      decisao_em = now()
  where id = p_bloco_id and decisao_status is distinct from 'reprovada';

  update pautas set revisao_enviada_em = null, revisao_enviada_por = null
  where id = v_pauta and revisao_enviada_em is not null;

  return public.pauta_publica(p_token);
end;
$$;

create or replace function public.enviar_revisao(p_token text, p_por text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_pauta uuid; v_pendentes integer; v_reprovadas integer;
begin
  if coalesce(trim(p_por), '') = '' then
    raise exception 'Identifique quem está revisando.';
  end if;

  v_pauta := public.pauta_do_token(p_token);

  if v_pauta is null then
    raise exception 'Este link não abre nenhuma pauta.';
  end if;

  select count(*) filter (where b.decisao_status = 'pendente'),
         count(*) filter (where b.decisao_status = 'reprovada')
    into v_pendentes, v_reprovadas
  from blocos_material b
  join pauta_versoes v on v.id = b.versao_id
  where v.pauta_id = v_pauta and v.ativa;

  if v_pendentes > 0 then
    raise exception 'Faltam % peça(s) para decidir.', v_pendentes;
  end if;

  update pautas
  set revisao_enviada_em = now(),
      revisao_enviada_por = trim(p_por),
      status = (case when v_reprovadas > 0 then 'rejeitada' else 'aprovada' end)::pauta_status
  where id = v_pauta;

  return public.pauta_publica(p_token);
end;
$$;

grant execute on function public.pauta_publica(text) to anon, authenticated;
grant execute on function public.decidir_bloco(text, uuid, text, text, text) to anon, authenticated;
grant execute on function public.comentar_bloco(text, uuid, uuid, integer, integer, text, text) to anon, authenticated;
grant execute on function public.enviar_revisao(text, text) to anon, authenticated;

-- ── Controle do link pela equipe ────────────────────────────────────────────

-- Corta o link na hora. O cliente que estiver com a página aberta passa a
-- receber "link não abre" na próxima ação.
create or replace function public.revogar_link(p_pauta uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update pautas set token_revogado_em = now() where id = p_pauta;
  if not found then
    raise exception 'Pauta não encontrada.';
  end if;
end;
$$;

-- Gera um token novo (mesmo formato do squad: 24 bytes em hex) e define a
-- validade. O link antigo para de abrir no mesmo instante. Devolve o token
-- para a tela montar o link; ele não é segredo para quem já lê a pauta.
create or replace function public.renovar_link(p_pauta uuid, p_expira_em timestamptz default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_token text;
begin
  if not public.is_membro() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if p_expira_em is not null and p_expira_em <= now() then
    raise exception 'A validade precisa ser no futuro.';
  end if;

  v_token := encode(gen_random_bytes(24), 'hex');

  update pautas
  set token_publico = v_token,
      token_revogado_em = null,
      token_expira_em = p_expira_em
  where id = p_pauta;

  if not found then
    raise exception 'Pauta não encontrada.';
  end if;
  return v_token;
end;
$$;

revoke all on function public.revogar_link(uuid) from public, anon;
revoke all on function public.renovar_link(uuid, timestamptz) from public, anon;
grant execute on function public.revogar_link(uuid) to authenticated;
grant execute on function public.renovar_link(uuid, timestamptz) to authenticated;

-- ── Storage: a equipe lê o bucket para assinar URLs ─────────────────────────
--
-- Com o bucket público isto não muda nada. Quando ele fechar, é o que permite
-- ao painel chamar `createSignedUrls`. O cliente não ganha nada aqui: as URLs
-- dele vêm da Edge Function `artes-assinadas`, que roda com service_role e só
-- assina os caminhos que `pauta_publica(token)` devolve.

drop policy if exists pauta_arquivos_membros_leem on storage.objects;
create policy pauta_arquivos_membros_leem on storage.objects
  for select to authenticated
  using (bucket_id = 'pauta-arquivos' and public.is_membro());

commit;
