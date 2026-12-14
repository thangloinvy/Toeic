-- Only for an empty, disposable PostgreSQL cluster. Minimal Supabase stand-ins.
create role anon;
create role authenticated;
create role service_role;
create publication supabase_realtime;
create schema auth;
create schema extensions;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
grant usage on schema auth,extensions,public to authenticated,anon;
alter default privileges in schema public grant all on tables to authenticated,anon;
create extension pgcrypto with schema extensions;
set search_path=public,extensions;
