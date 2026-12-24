-- PostgREST needs table privileges in addition to the existing owner-only RLS policy.
-- Student access continues through existing authorized RPCs, not direct table access.
alter table public.content_distributions enable row level security;
revoke all on table public.content_distributions from public, anon;
grant select, insert, update, delete on table public.content_distributions to authenticated, service_role;
notify pgrst, 'reload schema';
