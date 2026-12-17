-- Testes das migrations 20261217120000 e 20261218120000.
--
-- Rodam num Postgres local com stubs de auth/storage: ver
-- scripts/testar-migrations.sh. Cada bloco levanta exceção se a regra falhar,
-- então "chegou ao fim" = passou.

\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.espera(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

-- como_membro / como_anon: troca de papel como faz o PostgREST
create or replace function pg_temp.sub(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
$$;

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'),  -- membro
  ('00000000-0000-0000-0000-000000000009');  -- logado sem perfil
insert into profiles (auth_user_id, nome, papel) values
  ('00000000-0000-0000-0000-000000000001', 'Bot', 'membro');

insert into clientes (id, nome, tema, cor_primaria, cor_secundaria, logo_url) values
  ('c0000000-0000-0000-0000-000000000001', 'Previdência BRB', 'brb', '#0047BB', '#00A3E0', 'https://x/marcas/brb.svg');

-- ── marca: cor inválida e tema desconhecido são recusados ───────────────────
do $$ begin
  begin
    update clientes set cor_primaria = 'azul' where nome = 'Previdência BRB';
    raise exception 'FALHOU: aceitou cor fora de #RRGGBB';
  exception when check_violation then null; end;
  begin
    update clientes set tema = 'neon' where nome = 'Previdência BRB';
    raise exception 'FALHOU: aceitou tema desconhecido';
  exception when check_violation then null; end;
end $$;

-- ── pauta manual montada como membro ────────────────────────────────────────
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;

insert into pautas (id, titulo, cliente, cliente_id, status)
values ('a0000000-0000-0000-0000-000000000001', 'Janeiro', 'Previdência BRB',
        'c0000000-0000-0000-0000-000000000001', 'rascunho');
select renovar_link('a0000000-0000-0000-0000-000000000001', now() + interval '30 days') as tk \gset

select nova_versao('a0000000-0000-0000-0000-000000000001') as v1 \gset
-- pedir de novo devolve o mesmo rascunho, não cria outro
select pg_temp.espera(nova_versao('a0000000-0000-0000-0000-000000000001') = :'v1', 'rascunho repetido');

insert into blocos_material (id, versao_id, tipo_material, ordem, origem_peca_id, status)
values ('b0000000-0000-0000-0000-000000000001', :'v1', 'carrossel', 0, 'P01', 'enviado_aprovacao'),
       ('b0000000-0000-0000-0000-000000000002', :'v1', 'estatico', 1, 'P02', 'enviado_aprovacao');
insert into bloco_itens (id, bloco_id, texto_conteudo, hashtags, ordem)
values ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Legenda P01', '#brb', 0),
       ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'Legenda P02', null, 0);
-- slides inseridos fora de ordem: quem manda é `ordem`
insert into bloco_arquivos (id, item_id, url, tipo, nome_arquivo, ordem) values
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001',
   'https://x/storage/v1/object/public/pauta-arquivos/manual/a/2.jpg', 'imagem', '2.jpg', 1),
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
   'https://x/storage/v1/object/public/pauta-arquivos/manual/a/1.jpg', 'imagem', '1.jpg', 0),
  ('e0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000002',
   'https://x/storage/v1/object/public/pauta-arquivos/manual/a/3.jpg', 'imagem', '3.jpg', 0);

-- upload só em manual/
insert into storage.objects (bucket_id, name) values ('pauta-arquivos', 'manual/a/1.jpg');
do $$ begin
  begin
    insert into storage.objects (bucket_id, name) values ('pauta-arquivos', 'run-123/arte.jpg');
    raise exception 'FALHOU: membro subiu fora de manual/';
  exception when insufficient_privilege then null; end;
end $$;
insert into storage.objects (bucket_id, name) values ('marcas', 'brb.svg');

reset role;

-- rascunho: o link ainda não abre nada
set role anon;
select pg_temp.espera(pauta_publica(:'tk') is null, 'rascunho apareceu para o cliente');
reset role;

-- ativar_versao publica
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select ativar_versao(:'v1');
reset role;

set role anon;
select pauta_publica(:'tk') as pp \gset
reset role;
select pg_temp.espera((:'pp'::jsonb)->'pauta'->'marca'->>'tema' = 'brb', 'marca do cliente_id');
select pg_temp.espera((:'pp'::jsonb)->'pecas'->0->'arquivos'->0->>'nome' = '1.jpg', 'ordem dos slides');
select pg_temp.espera((:'pp'::jsonb)->'pecas'->0->'arquivos'->1->>'nome' = '2.jpg', 'ordem dos slides (2)');
select pg_temp.espera((select status from pautas where id = 'a0000000-0000-0000-0000-000000000001') = 'aguardando_aprovacao', 'status depois de publicar');

-- cliente responde: aprova P02, aponta em P01, entrega
set role anon;
select decidir_bloco(:'tk', 'b0000000-0000-0000-0000-000000000002', 'aprovada', '', 'Ana') is not null;
select comentar_bloco(:'tk', 'b0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 40, 50, 'Trocar a cor', 'Ana') is not null;
select enviar_revisao(:'tk', 'Ana') is not null;
reset role;

-- equipe resolve o apontamento
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select id as com from comentarios_pontuais limit 1 \gset
select resolver_apontamento(:'com', true, 'Feito na V2');
reset role;
select pg_temp.espera((select resolvido and resposta = 'Feito na V2' and respondido_por is not null
                       from comentarios_pontuais where id = :'com'), 'resolver apontamento');

-- logado sem perfil não resolve nem versiona
select pg_temp.sub('00000000-0000-0000-0000-000000000009');
set role authenticated;
do $$ begin
  begin perform resolver_apontamento((select id from comentarios_pontuais limit 1), false);
        raise exception 'FALHOU: não-membro resolveu';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- nova versão: rascunho com as decisões copiadas, cliente segue vendo a V1
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select nova_versao('a0000000-0000-0000-0000-000000000001') as v2 \gset
reset role;
select pg_temp.espera(:'v2' <> :'v1', 'versão nova é outra');
select pg_temp.espera((select count(*) = 2 from blocos_material where versao_id = :'v2'), 'peças copiadas');
select pg_temp.espera((select count(*) = 3 from bloco_arquivos a join bloco_itens i on i.id = a.item_id
                       join blocos_material b on b.id = i.bloco_id where b.versao_id = :'v2'), 'artes copiadas');
select pg_temp.espera((select decisao_status = 'aprovada' from blocos_material
                       where versao_id = :'v2' and origem_peca_id = 'P02'), 'decisão copiada');
set role anon;
select pg_temp.espera((pauta_publica(:'tk')->'pecas'->0->>'id') = 'b0000000-0000-0000-0000-000000000001', 'cliente ainda na V1');
reset role;

-- publicar a V2 zera a entrega e troca o que o cliente vê
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select ativar_versao(:'v2');
reset role;
select pg_temp.espera((select revisao_enviada_em is null from pautas where id = 'a0000000-0000-0000-0000-000000000001'), 'entrega zerada');
set role anon;
select pg_temp.espera((pauta_publica(:'tk')->'pecas'->0->>'id') <> 'b0000000-0000-0000-0000-000000000001', 'cliente na V2');
reset role;

-- ── pauta do squad é só leitura para quem está logado ───────────────────────
insert into pautas (id, titulo, cliente, origem_run_id, token_publico)
values ('a0000000-0000-0000-0000-000000000002', 'Do squad', 'Previdência BRB', 'run-1', repeat('s', 48));
insert into pauta_versoes (id, pauta_id) values ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002');
insert into blocos_material (id, versao_id, tipo_material, origem_peca_id)
values ('b0000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-000000000001', 'estatico', 'P01');

select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
do $$ begin
  begin
    update blocos_material set ordem = 5 where id = 'b0000000-0000-0000-0000-000000000009';
    raise exception 'FALHOU: membro alterou peça do squad';
  exception when insufficient_privilege then null; end;
  begin
    insert into pauta_versoes (pauta_id, numero_versao) values ('a0000000-0000-0000-0000-000000000002', 2);
    raise exception 'FALHOU: membro criou versão em pauta do squad';
  exception when insufficient_privilege then null; end;
  begin
    perform nova_versao('a0000000-0000-0000-0000-000000000002');
    raise exception 'FALHOU: nova_versao em pauta do squad';
  exception when insufficient_privilege then null; end;
  begin
    perform ativar_versao('f0000000-0000-0000-0000-000000000001');
    raise exception 'FALHOU: ativar_versao em pauta do squad';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- o cliente da pauta do squad continua decidindo (função definer, não é o painel)
set role anon;
select pg_temp.espera(decidir_bloco(repeat('s', 48), 'b0000000-0000-0000-0000-000000000009', 'aprovada', '', 'Ana') is not null,
                      'cliente decide em pauta do squad');
-- e ganha a marca pelo nome, já que o squad não grava cliente_id
select pg_temp.espera(pauta_publica(repeat('s', 48))->'pauta'->'marca'->>'tema' = 'brb', 'marca pelo nome');
reset role;

-- o squad (service_role) segue podendo escrever
set role service_role;
update blocos_material set ordem = 5 where id = 'b0000000-0000-0000-0000-000000000009';
reset role;


-- ── portal por cliente ──────────────────────────────────────────────────────
do $$ begin
  begin
    update clientes set slug = 'equipe' where nome = 'Previdência BRB';
    raise exception 'FALHOU: aceitou slug de rota do painel';
  exception when check_violation then null; end;
  begin
    update clientes set slug = 'BRB' where nome = 'Previdência BRB';
    raise exception 'FALHOU: aceitou slug com maiúscula';
  exception when check_violation then null; end;
end $$;
update clientes set slug = 'brb' where nome = 'Previdência BRB';

-- sem chave gerada, nada abre
set role anon;
select pg_temp.espera(portal_cliente('brb', repeat('x', 48)) is null, 'portal sem chave');
reset role;

select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select gerar_chave_portal('c0000000-0000-0000-0000-000000000001') as chave \gset
reset role;

set role anon;
select portal_cliente('brb', :'chave') as portal \gset
select pg_temp.espera(portal_cliente('brb', repeat('x', 48)) is null, 'chave errada');
select pg_temp.espera(portal_cliente('vwpp', :'chave') is null, 'chave de outro cliente');
select pg_temp.espera(portal_cliente('brb', null) is null, 'sem chave');
reset role;
select pg_temp.espera((:'portal'::jsonb)->'cliente'->>'tema' = 'brb', 'portal traz a marca');
-- a pauta manual (cliente_id) e a do squad (pelo nome) aparecem
select pg_temp.espera(jsonb_array_length((:'portal'::jsonb)->'pautas') = 2, 'duas pautas no portal');
select pg_temp.espera((:'portal'::jsonb)->'pautas'->0->>'capa_caminho' like 'manual/%'
                      or (:'portal'::jsonb)->'pautas'->1->>'capa_caminho' like 'manual/%', 'capa com caminho');

-- pauta com link revogado some do portal
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select revogar_link('a0000000-0000-0000-0000-000000000002');
reset role;
set role anon;
select pg_temp.espera(jsonb_array_length(portal_cliente('brb', :'chave')->'pautas') = 1, 'revogada some');
reset role;

-- trocar a chave mata a anterior; revogar fecha o portal
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select gerar_chave_portal('c0000000-0000-0000-0000-000000000001') as chave2 \gset
reset role;
set role anon;
select pg_temp.espera(portal_cliente('brb', :'chave') is null, 'chave antiga morreu');
select pg_temp.espera(portal_cliente('brb', :'chave2') is not null, 'chave nova abre');
reset role;
select pg_temp.sub('00000000-0000-0000-0000-000000000001');
set role authenticated;
select revogar_chave_portal('c0000000-0000-0000-0000-000000000001');
reset role;
set role anon;
select pg_temp.espera(portal_cliente('brb', :'chave2') is null, 'portal revogado');
do $$ begin
  begin perform gerar_chave_portal('c0000000-0000-0000-0000-000000000001');
        raise exception 'FALHOU: anon gerou chave';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

\echo 'portal_independente: todos os testes passaram'
