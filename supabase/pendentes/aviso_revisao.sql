-- PASSO MANUAL, OPCIONAL. NÃO mover para supabase/migrations.
--
-- Liga o aviso "o cliente entregou a revisão": quando `pautas.revisao_enviada_em`
-- passa de vazio para preenchido, o banco chama a Edge Function `aviso-revisao`,
-- que manda a mensagem para AVISO_DESTINO_URL (Slack, Google Chat, Discord, n8n).
--
-- Antes de rodar:
--   1. supabase functions deploy aviso-revisao --no-verify-jwt --project-ref <ref>
--   2. supabase secrets set AVISO_SEGREDO=<segredo longo> AVISO_DESTINO_URL=<webhook> --project-ref <ref>
--   3. No SQL editor, guardar no Vault (o segredo é o mesmo do passo 2):
--        select vault.create_secret('<segredo longo>', 'aviso_revisao_segredo');
--        select vault.create_secret('https://<ref>.supabase.co/functions/v1/aviso-revisao', 'aviso_revisao_url');
--
-- Desligar: drop trigger pautas_aviso_revisao on public.pautas;
--
-- pg_net faz a chamada de forma assíncrona: se a função ou o destino falharem,
-- a entrega do cliente não falha junto.

create extension if not exists pg_net with schema extensions;

create or replace function public.avisar_revisao_entregue()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_segredo text;
begin
  if old.revisao_enviada_em is not null or new.revisao_enviada_em is null then
    return new;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'aviso_revisao_url';
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'aviso_revisao_segredo';
  if v_url is null or v_segredo is null then
    return new;  -- sem configuração, não avisa, mas também não atrapalha a entrega
  end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('pauta_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aviso-segredo', v_segredo)
  );
  return new;
end;
$$;

revoke all on function public.avisar_revisao_entregue() from public, anon, authenticated;

drop trigger if exists pautas_aviso_revisao on public.pautas;
create trigger pautas_aviso_revisao
  after update of revisao_enviada_em on public.pautas
  for each row execute function public.avisar_revisao_entregue();
