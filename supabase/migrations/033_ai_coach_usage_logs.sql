-- ============================================================================
-- Migration 033: AI Co-Pilot Usage Logs & Daily Teacher Quota Support
-- Idempotent 100% | Follows .agents/rules/02-supabase-security-and-migrations.md
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  action text not null
    check (
      action in (
        'grade_reading_submission',
        'generate_twin_questions',
        'grade_writing_submission',
        'generate_student_report'
      )
    ),
  provider text not null default 'gemini',
  model text not null default '',
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  total_tokens integer not null default 0 check (total_tokens >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  status text not null default 'ok'
    check (status in ('ok', 'error', 'rate_limited')),
  error_code text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_logs_teacher_created
  on public.ai_usage_logs (teacher_id, created_at desc);

create index if not exists idx_ai_usage_logs_teacher_status_created
  on public.ai_usage_logs (teacher_id, status, created_at desc);

alter table public.ai_usage_logs enable row level security;

revoke all on table public.ai_usage_logs from public, anon;
grant select on table public.ai_usage_logs to authenticated;
grant all on table public.ai_usage_logs to service_role;

drop policy if exists "Teacher views own ai_usage_logs" on public.ai_usage_logs;
create policy "Teacher views own ai_usage_logs"
  on public.ai_usage_logs
  for select
  to authenticated
  using (teacher_id = auth.uid());

-- Drop any prior overload before creating RPC (anti-PGRST203)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname = 'get_teacher_ai_usage_summary'
  loop
    execute format('drop function if exists public.get_teacher_ai_usage_summary(%s) cascade;', v_proc.args);
  end loop;
end
$$;

create or replace function public.get_teacher_ai_usage_summary(
  p_days integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := greatest(1, least(coalesce(p_days, 1), 90));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_today_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_today_used integer := 0;
  v_window_calls integer := 0;
  v_window_tokens bigint := 0;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS';
  end if;

  select count(*)::integer
    into v_today_used
  from public.ai_usage_logs
  where teacher_id = v_uid
    and status = 'ok'
    and created_at >= v_today_start;

  select count(*)::integer, coalesce(sum(total_tokens), 0)::bigint
    into v_window_calls, v_window_tokens
  from public.ai_usage_logs
  where teacher_id = v_uid
    and status = 'ok'
    and created_at >= v_since;

  return jsonb_build_object(
    'today_used', v_today_used,
    'window_days', v_days,
    'window_calls', v_window_calls,
    'window_tokens', v_window_tokens
  );
end;
$$;

revoke all on function public.get_teacher_ai_usage_summary(integer) from public, anon;
grant execute on function public.get_teacher_ai_usage_summary(integer) to authenticated;

notify pgrst, 'reload schema';
