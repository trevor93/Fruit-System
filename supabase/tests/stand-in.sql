-- LOCAL ONLY: what a Supabase project already has (API roles, auth.jwt(), auth.users, pgcrypto in "extensions") and what
-- the company's framework adds in its second migration (naim.invites). Never run this on a real project.
do $$ begin
  if exists (select 1 from pg_namespace where nspname in ('storage', 'graphql', 'realtime')) then
    raise exception 'LOCAL ONLY: this creates throwaway roles, tables and clients';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists auth;
grant usage on schema auth, extensions to anon, authenticated, service_role;
create or replace function auth.jwt() returns jsonb language sql stable
  as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text, raw_app_meta_data jsonb);
