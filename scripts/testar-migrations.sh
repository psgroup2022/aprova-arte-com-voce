#!/bin/bash
# Aplica todas as migrations num Postgres local descartável (com stubs mínimos
# de auth/storage do Supabase) e roda supabase/tests/*.sql.
#
# Não precisa de Docker nem do Supabase CLI: só do Postgres (brew install
# postgresql@14 ou mais novo). Não toca em nenhum banco remoto.
#
#   bash scripts/testar-migrations.sh
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d /tmp/aprovaarte-pg.XXXXXX)"
PORTA="${PORTA_PG_TESTE:-55439}"
trap 'pg_ctl -D "$TMP/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

initdb -D "$TMP/data" -U postgres -A trust >/dev/null
pg_ctl -D "$TMP/data" -o "-p $PORTA -k $TMP" -l "$TMP/log" -w start >/dev/null
P() { psql -h "$TMP" -p "$PORTA" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

P -d postgres -c "create database t"
P -d t <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions;
create extension pgcrypto schema extensions;
create table auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema public, auth, extensions, storage to anon, authenticated, service_role;
grant select, insert, delete on storage.objects to authenticated;
SQL

for f in "$RAIZ"/supabase/migrations/*.sql; do
  echo "migration: $(basename "$f")"
  P -d t -f "$f" 2>&1 | grep -v NOTICE || true
done
# Privilégios que o Supabase dá por padrão (a baseline tira os do anon).
P -d t -c "grant select, insert, update, delete on all tables in schema public to authenticated, service_role;"

for t in "$RAIZ"/supabase/tests/*.sql; do
  echo "teste: $(basename "$t")"
  P -d t -At -f "$t" | grep -E "passaram|FALHOU" || { echo "sem confirmação de sucesso em $t"; exit 1; }
done
