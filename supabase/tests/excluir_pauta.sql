-- Excluir pauta: admin apaga qualquer uma, inclusive a do squad (a guarda de
-- "só leitura" não pode barrar a cascata); membro não apaga nada, e o banco
-- não dá erro — por isso o painel confere as linhas devolvidas.
-- Também: só admin apaga arte do bucket `pauta-arquivos`.

\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.espera(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;
create or replace function pg_temp.sub(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
$$;

insert into auth.users values
  ('00000000-0000-0000-0000-0000000000a1'),  -- admin
  ('00000000-0000-0000-0000-0000000000b1');  -- membro (o bot)
insert into profiles (auth_user_id, nome, papel) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'Bot', 'membro');

-- uma pauta do squad completa: versão, peça, item, arte, comentário
insert into pautas (id, titulo, cliente, origem_run_id)
values ('a0000000-0000-0000-0000-0000000000e1', 'Do squad', 'brb', 'run-excluir');
insert into pauta_versoes (id, pauta_id) values ('f0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000e1');
insert into blocos_material (id, versao_id, tipo_material, origem_peca_id)
values ('b0000000-0000-0000-0000-0000000000e1', 'f0000000-0000-0000-0000-0000000000e1', 'estatico', 'P01');
insert into bloco_itens (id, bloco_id) values ('d0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-0000000000e1');
insert into bloco_arquivos (item_id, url, tipo, nome_arquivo)
values ('d0000000-0000-0000-0000-0000000000e1', 'https://x/storage/v1/object/public/pauta-arquivos/run-excluir/P01.webp', 'imagem', 'P01.webp');
insert into comentarios_pontuais (pauta_id, bloco_id, comentario)
values ('a0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-0000000000e1', 'ajustar');
insert into storage.objects (bucket_id, name) values ('pauta-arquivos', 'run-excluir/P01.webp');

-- membro: o delete "passa" sem apagar nada (RLS), nem a pauta nem a arte
select pg_temp.sub('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
do $$ declare n int; begin
  with d as (delete from pautas where id = 'a0000000-0000-0000-0000-0000000000e1' returning id)
  select count(*) into n from d;
  perform pg_temp.espera(n = 0, 'membro apagou pauta');
  with d as (delete from storage.objects where name = 'run-excluir/P01.webp' returning id)
  select count(*) into n from d;
  perform pg_temp.espera(n = 0, 'membro apagou arte do bucket');
end $$;
reset role;
select pg_temp.espera(exists (select 1 from pautas where id = 'a0000000-0000-0000-0000-0000000000e1'), 'pauta continua');

-- admin: apaga a pauta do squad, com tudo o que pendura nela
select pg_temp.sub('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
do $$ declare n int; begin
  with d as (delete from pautas where id = 'a0000000-0000-0000-0000-0000000000e1' returning id)
  select count(*) into n from d;
  perform pg_temp.espera(n = 1, 'admin apagou pauta do squad');
  with d as (delete from storage.objects where bucket_id = 'pauta-arquivos' and name = 'run-excluir/P01.webp' returning id)
  select count(*) into n from d;
  perform pg_temp.espera(n = 1, 'admin apagou arte do bucket');
end $$;
reset role;
select pg_temp.espera(not exists (select 1 from pauta_versoes where pauta_id = 'a0000000-0000-0000-0000-0000000000e1')
                      and not exists (select 1 from blocos_material where id = 'b0000000-0000-0000-0000-0000000000e1')
                      and not exists (select 1 from bloco_arquivos where item_id = 'd0000000-0000-0000-0000-0000000000e1')
                      and not exists (select 1 from comentarios_pontuais where pauta_id = 'a0000000-0000-0000-0000-0000000000e1'),
                      'cascata levou versão, peça, arte e comentário');

-- a guarda do squad continua valendo para alterar (só a exclusão inteira passa)
insert into pautas (id, titulo, cliente, origem_run_id)
values ('a0000000-0000-0000-0000-0000000000e2', 'Do squad 2', 'brb', 'run-excluir-2');
insert into pauta_versoes (id, pauta_id) values ('f0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-0000000000e2');
set role authenticated;
do $$ begin
  begin
    delete from pauta_versoes where id = 'f0000000-0000-0000-0000-0000000000e2';
    raise exception 'FALHOU: admin apagou versão avulsa de pauta do squad';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

\echo 'excluir_pauta: todos os testes passaram'
