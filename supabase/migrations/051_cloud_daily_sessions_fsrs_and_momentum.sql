-- ============================================================================
-- Migration 051: FSRS-Lite Columns on vocab_cards, Cloud Student Daily Sessions
-- (Multi-Device Streak Sync), & Teacher 8-Module Momentum / At-Risk Alerts RPC
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Adaptive FSRS-Lite Columns on `public.vocab_cards`
-- ----------------------------------------------------------------------------
alter table public.vocab_cards
  add column if not exists stability_days numeric(7,2) null,
  add column if not exists difficulty_score numeric(4,2) null,
  add column if not exists lapse_count integer not null default 0;

-- ----------------------------------------------------------------------------
-- 2. Cloud Daily Guided Session Progress (`public.student_daily_sessions`)
-- ----------------------------------------------------------------------------
create table if not exists public.student_daily_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  date_key text not null,
  budget_minutes int not null default 15,
  completed_today_total int not null default 0,
  remaining_today_total int not null default 0,
  is_all_clear boolean not null default false,
  streak_days int not null default 1,
  payload jsonb not null default '{}'::jsonb,
  started_at timestamptz null,
  finished_at timestamptz null,
  updated_at timestamptz not null default now(),
  unique (student_id, date_key)
);

create index if not exists idx_student_daily_sessions_student_date
  on public.student_daily_sessions (student_id, date_key desc);

create index if not exists idx_student_daily_sessions_teacher_updated
  on public.student_daily_sessions (teacher_id, updated_at desc);

alter table public.student_daily_sessions enable row level security;

drop policy if exists "student_daily_sessions_teacher_select" on public.student_daily_sessions;
create policy "student_daily_sessions_teacher_select"
  on public.student_daily_sessions
  for select
  to authenticated
  using (teacher_id = auth.uid());

drop policy if exists "student_daily_sessions_student_select" on public.student_daily_sessions;
create policy "student_daily_sessions_student_select"
  on public.student_daily_sessions
  for select
  to anon, authenticated
  using (student_id = public.current_student_id());

-- Helper: compute consecutive active streak up to Vietnam-timezone today/yesterday
create or replace function public.compute_student_daily_streak(p_student_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_cursor date;
  v_streak int := 0;
  v_dates date[];
begin
  select array_agg(distinct (date_key)::date order by (date_key)::date desc)
  into v_dates
  from public.student_daily_sessions
  where student_id = p_student_id
    and date_key ~ '^\d{4}-\d{2}-\d{2}$'
    and (completed_today_total > 0 or is_all_clear);

  if v_dates is null or cardinality(v_dates) = 0 then
    return 0;
  end if;

  if v_dates[1] = v_today then
    v_cursor := v_today;
  elsif v_dates[1] = (v_today - 1) then
    v_cursor := v_today - 1;
  else
    return 0;
  end if;

  for i in 1..cardinality(v_dates) loop
    if v_dates[i] = v_cursor then
      v_streak := v_streak + 1;
      v_cursor := v_cursor - 1;
    else
      exit;
    end if;
  end loop;

  return v_streak;
end;
$$;

revoke all on function public.compute_student_daily_streak(uuid) from public, anon, authenticated;
grant execute on function public.compute_student_daily_streak(uuid) to service_role;

-- Student RPC: Upsert today's daily guided session progress to Cloud
create or replace function public.sync_student_daily_session(
  p_date_key text,
  p_payload jsonb default '{}'::jsonb,
  p_is_all_clear boolean default false,
  p_completed_total int default 0,
  p_remaining_total int default 0,
  p_budget_minutes int default 15
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_teacher_id uuid;
  v_clean_date text := trim(coalesce(p_date_key, ''));
  v_streak int := 0;
  v_recent_dates jsonb;
begin
  v_student_id := public.resolve_authorized_student_id(null, null);

  if v_clean_date !~ '^\d{4}-\d{2}-\d{2}$' then
    v_clean_date := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD');
  end if;

  select teacher_id into v_teacher_id
  from public.students
  where id = v_student_id
  limit 1;

  if v_teacher_id is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  insert into public.student_daily_sessions (
    student_id,
    teacher_id,
    date_key,
    budget_minutes,
    completed_today_total,
    remaining_today_total,
    is_all_clear,
    payload,
    started_at,
    finished_at,
    updated_at
  )
  values (
    v_student_id,
    v_teacher_id,
    v_clean_date,
    greatest(5, least(60, coalesce(p_budget_minutes, 15))),
    greatest(0, coalesce(p_completed_total, 0)),
    greatest(0, coalesce(p_remaining_total, 0)),
    coalesce(p_is_all_clear, false),
    coalesce(p_payload, '{}'::jsonb),
    now(),
    case when coalesce(p_is_all_clear, false) then now() else null end,
    now()
  )
  on conflict (student_id, date_key) do update
  set
    budget_minutes = excluded.budget_minutes,
    completed_today_total = greatest(student_daily_sessions.completed_today_total, excluded.completed_today_total),
    remaining_today_total = excluded.remaining_today_total,
    is_all_clear = student_daily_sessions.is_all_clear or excluded.is_all_clear,
    payload = excluded.payload,
    started_at = coalesce(student_daily_sessions.started_at, now()),
    finished_at = case
      when excluded.is_all_clear then coalesce(student_daily_sessions.finished_at, now())
      else student_daily_sessions.finished_at
    end,
    updated_at = now();

  v_streak := public.compute_student_daily_streak(v_student_id);

  update public.student_daily_sessions
  set streak_days = v_streak
  where student_id = v_student_id
    and date_key = v_clean_date;

  select coalesce(jsonb_agg(date_key order by date_key desc), '[]'::jsonb)
  into v_recent_dates
  from (
    select date_key
    from public.student_daily_sessions
    where student_id = v_student_id
      and (completed_today_total > 0 or is_all_clear)
    order by date_key desc
    limit 30
  ) recent;

  return jsonb_build_object(
    'ok', true,
    'date_key', v_clean_date,
    'streak_days', v_streak,
    'recent_dates', v_recent_dates
  );
end;
$$;

revoke all on function public.sync_student_daily_session(text, jsonb, boolean, int, int, int) from public;
grant execute on function public.sync_student_daily_session(text, jsonb, boolean, int, int, int) to anon, authenticated, service_role;

-- Student RPC: Fetch recent Cloud daily session history + multi-device streak
create or replace function public.get_student_daily_session_history(
  p_days int default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_days int := greatest(1, least(coalesce(p_days, 30), 90));
  v_streak int := 0;
  v_sessions jsonb;
begin
  v_student_id := public.current_student_id();
  if v_student_id is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ.';
  end if;

  v_streak := public.compute_student_daily_streak(v_student_id);

  select coalesce(jsonb_agg(to_jsonb(s) order by s.date_key desc), '[]'::jsonb)
  into v_sessions
  from (
    select
      date_key,
      budget_minutes,
      completed_today_total,
      remaining_today_total,
      is_all_clear,
      streak_days,
      payload,
      started_at,
      finished_at,
      updated_at
    from public.student_daily_sessions
    where student_id = v_student_id
    order by date_key desc
    limit v_days
  ) s;

  return jsonb_build_object(
    'ok', true,
    'streak_days', v_streak,
    'sessions', v_sessions
  );
end;
$$;

revoke all on function public.get_student_daily_session_history(int) from public;
grant execute on function public.get_student_daily_session_history(int) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Teacher RPC: Student Momentum / At-Risk Alerts & 8-Module Metrics
-- ----------------------------------------------------------------------------
create or replace function public.get_teacher_student_momentum_alerts(
  p_inactive_days int default 3
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, video_worksheet_internal
as $$
declare
  v_teacher uuid := auth.uid();
  v_inactive_threshold int := greatest(1, least(coalesce(p_inactive_days, 3), 30));
  v_now timestamptz := now();
  v_7d timestamptz := v_now - interval '7 days';
  v_30d timestamptz := v_now - interval '30 days';
  v_today_vn date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  v_result jsonb;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  with real_students as (
    select
      s.id,
      s.name,
      s.pin_code,
      coalesce(s.active_tracks, '["toeic"]'::jsonb) as active_tracks,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}') as class_names,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null), '{}') as class_ids
    from public.students s
    left join public.class_members cm on cm.student_id = s.id
    left join public.classes c on c.id = cm.class_id and not c.is_archived
    where s.teacher_id = v_teacher
      and coalesce(s.is_test_student, s.is_demo_account, false) = false
    group by s.id
  ),
  activity_events as (
    select student_id, submitted_at as ts, 'exam' as mod from public.submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at), 'reading' from public.reading_submissions where student_id in (select id from real_students)
    union all
    select v.student_id, v.submitted_at, 'video_worksheet' from public.video_response_submissions v where v.student_id in (select id from real_students)
    union all
    select student_id, created_at, 'vocab_srs' from public.vocab_srs_review_logs where student_id in (select id from real_students)
    union all
    select student_id, played_at, 'vocab_game' from public.vocab_game_sessions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at), 'listening_redo' from public.listening_redo_submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(completed_at, updated_at), 'error_redo' from public.error_redo_tasks where workflow_status = 'completed' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at), 'structure_clinic' from public.structure_clinic_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(draft2_submitted_at, draft1_submitted_at, updated_at), 'writing' from public.writing_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(latest_submitted_at, updated_at), 'speaking' from public.speaking_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, created_at, 'speed_reading' from public.speed_reading_attempts where student_id in (select id from real_students)
    union all
    select student_id, updated_at, 'daily_session' from public.student_daily_sessions where (completed_today_total > 0 or is_all_clear) and student_id in (select id from real_students)
  ),
  per_student_activity as (
    select
      rs.id as student_id,
      max(ae.ts) as last_active_at,
      count(*) filter (where ae.mod = 'exam' and ae.ts >= v_7d)::int as exams_7d,
      count(*) filter (where ae.mod = 'reading' and ae.ts >= v_7d)::int as reading_7d,
      count(*) filter (where ae.mod = 'video_worksheet' and ae.ts >= v_7d)::int as video_7d,
      count(*) filter (where ae.mod in ('vocab_srs', 'vocab_game') and ae.ts >= v_7d)::int as vocab_7d,
      count(*) filter (where ae.mod = 'writing' and ae.ts >= v_7d)::int as writing_7d,
      count(*) filter (where ae.mod = 'structure_clinic' and ae.ts >= v_7d)::int as clinic_7d,
      count(*) filter (where ae.mod = 'speaking' and ae.ts >= v_7d)::int as speaking_7d,
      count(*) filter (where ae.mod in ('listening_redo', 'error_redo', 'speed_reading') and ae.ts >= v_7d)::int as drills_7d,
      count(*) filter (where ae.mod = 'exam' and ae.ts >= v_30d)::int as exams_30d,
      count(*) filter (where ae.mod = 'reading' and ae.ts >= v_30d)::int as reading_30d,
      count(*) filter (where ae.mod = 'video_worksheet' and ae.ts >= v_30d)::int as video_30d,
      count(*) filter (where ae.mod in ('vocab_srs', 'vocab_game') and ae.ts >= v_30d)::int as vocab_30d,
      count(*) filter (where ae.mod = 'writing' and ae.ts >= v_30d)::int as writing_30d,
      count(*) filter (where ae.mod = 'structure_clinic' and ae.ts >= v_30d)::int as clinic_30d,
      count(*) filter (where ae.mod = 'speaking' and ae.ts >= v_30d)::int as speaking_30d,
      count(*) filter (where ae.mod in ('listening_redo', 'error_redo', 'speed_reading') and ae.ts >= v_30d)::int as drills_30d
    from real_students rs
    left join activity_events ae on ae.student_id = rs.id
    group by rs.id
  )
  select coalesce(jsonb_agg(row_obj order by inactive_days desc, due_srs_cards_count desc, student_name asc), '[]'::jsonb)
  into v_result
  from (
    select
      rs.name as student_name,
      coalesce(
        case
          when psa.last_active_at is null then 999
          else greatest(0, (v_today_vn - (psa.last_active_at at time zone 'Asia/Ho_Chi_Minh')::date))
        end,
        999
      ) as inactive_days,
      (
        select count(*)::int
        from public.vocab_cards vc
        where vc.student_id = rs.id
          and coalesce(vc.status, 'approved') = 'approved'
          and vc.next_review_at <= v_now
      ) as due_srs_cards_count,
      jsonb_build_object(
        'student_id', rs.id,
        'student_name', rs.name,
        'class_names', rs.class_names,
        'class_ids', rs.class_ids,
        'active_tracks', rs.active_tracks,
        'last_active_at', psa.last_active_at,
        'inactive_days', coalesce(
          case
            when psa.last_active_at is null then 999
            else greatest(0, (v_today_vn - (psa.last_active_at at time zone 'Asia/Ho_Chi_Minh')::date))
          end,
          999
        ),
        'inactive_threshold_days', v_inactive_threshold,
        'current_streak_days', public.compute_student_daily_streak(rs.id),
        'active_days_last_14d', (
          select count(distinct date_key)::int
          from public.student_daily_sessions sds
          where sds.student_id = rs.id
            and sds.date_key >= to_char(v_today_vn - 13, 'YYYY-MM-DD')
            and (sds.completed_today_total > 0 or sds.is_all_clear)
        ),
        'due_srs_cards_count', (
          select count(*)::int
          from public.vocab_cards vc
          where vc.student_id = rs.id
            and coalesce(vc.status, 'approved') = 'approved'
            and vc.next_review_at <= v_now
        ),
        'overdue_srs_3d_count', (
          select count(*)::int
          from public.vocab_cards vc
          where vc.student_id = rs.id
            and coalesce(vc.status, 'approved') = 'approved'
            and vc.next_review_at <= (v_now - interval '3 days')
        ),
        'relapsed_tags_count', (
          select count(*)::int
          from public.student_tag_mastery stm
          where stm.student_id = rs.id
            and stm.mastery_state = 'relapsed'
        ),
        'pending_redo_count', (
          (select count(*)::int from public.submissions s where s.student_id = rs.id and s.status = 'needs_redo') +
          (select count(*)::int from public.writing_submissions w where w.student_id = rs.id and w.workflow_status = 'needs_redo') +
          (select count(*)::int from public.speaking_submissions sp where sp.student_id = rs.id and sp.workflow_status = 'needs_redo') +
          (select count(*)::int from public.error_redo_tasks er where er.student_id = rs.id and er.workflow_status <> 'completed') +
          (select count(*)::int from public.listening_redo_tasks lr where lr.student_id = rs.id and lr.workflow_status <> 'completed')
        ),
        'weekly_8module_counts', jsonb_build_object(
          'exams', psa.exams_7d,
          'reading', psa.reading_7d,
          'video_worksheets', psa.video_7d,
          'vocab', psa.vocab_7d,
          'writing', psa.writing_7d,
          'structure_clinic', psa.clinic_7d,
          'speaking', psa.speaking_7d,
          'drills', psa.drills_7d
        ),
        'monthly_8module_counts', jsonb_build_object(
          'exams', psa.exams_30d,
          'reading', psa.reading_30d,
          'video_worksheets', psa.video_30d,
          'vocab', psa.vocab_30d,
          'writing', psa.writing_30d,
          'structure_clinic', psa.clinic_30d,
          'speaking', psa.speaking_30d,
          'drills', psa.drills_30d
        )
      ) as row_obj
    from real_students rs
    join per_student_activity psa on psa.student_id = rs.id
  ) ranked;

  return jsonb_build_object(
    'ok', true,
    'generated_at', v_now,
    'inactive_threshold_days', v_inactive_threshold,
    'students', v_result
  );
end;
$$;

revoke all on function public.get_teacher_student_momentum_alerts(int) from public, anon;
grant execute on function public.get_teacher_student_momentum_alerts(int) to authenticated, service_role;

notify pgrst, 'reload schema';
