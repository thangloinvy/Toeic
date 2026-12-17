-- ============================================================================
-- 064: Theo dõi học sinh có VÀO web hay không (không chỉ có làm bài).
--   * public.student_visit_logs        — nhật ký lượt vào (ngày/giờ VN, tab, thiết bị)
--   * public.record_student_visit      — học sinh (x-student-token) ghi lượt vào, có throttle
--   * public.get_teacher_student_visit_summary — tóm tắt "vào" vs "học" theo học viên
--   * public.get_teacher_student_visit_heatmap — bản đồ nhiệt giờ vào + lượt vào gần đây
-- Idempotent 100%. Không lưu IP / thông tin nhạy cảm.
-- ============================================================================

create table if not exists public.student_visit_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid,
  visited_at timestamptz not null default now(),
  visit_date date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  is_visit_start boolean not null default false,
  tab text,
  device text
);

create index if not exists idx_student_visit_logs_student_time
  on public.student_visit_logs (student_id, visited_at desc);
create index if not exists idx_student_visit_logs_teacher_time
  on public.student_visit_logs (teacher_id, visited_at desc);

alter table public.student_visit_logs enable row level security;

drop policy if exists "Teacher reads own students visit logs" on public.student_visit_logs;
create policy "Teacher reads own students visit logs" on public.student_visit_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = student_visit_logs.student_id
        and s.teacher_id = auth.uid()
    )
  );

revoke all on public.student_visit_logs from anon;

-- ----------------------------------------------------------------------------
-- 1. Học sinh ghi lượt vào (token-only, throttle 10 phút / tab)
-- ----------------------------------------------------------------------------
create or replace function public.record_student_visit(
  p_tab text default null,
  p_device text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_teacher uuid;
  v_tab text;
  v_device text;
  v_last timestamptz;
  v_last_tab timestamptz;
  v_start boolean;
begin
  v_student_id := public.current_student_id();
  if v_student_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_session');
  end if;

  v_tab := left(nullif(trim(coalesce(p_tab, '')), ''), 40);
  v_device := case
    when lower(coalesce(p_device, '')) in ('mobile', 'tablet', 'desktop') then lower(p_device)
    else null
  end;

  select max(visited_at) into v_last
  from public.student_visit_logs
  where student_id = v_student_id;

  select max(visited_at) into v_last_tab
  from public.student_visit_logs
  where student_id = v_student_id
    and tab is not distinct from v_tab;

  if v_last_tab is not null and v_last_tab > now() - interval '10 minutes' then
    return jsonb_build_object('ok', true, 'logged', false);
  end if;

  v_start := v_last is null or v_last < now() - interval '30 minutes';

  select teacher_id into v_teacher
  from public.students
  where id = v_student_id;

  insert into public.student_visit_logs (student_id, teacher_id, is_visit_start, tab, device)
  values (v_student_id, v_teacher, v_start, v_tab, v_device);

  -- Giữ nhật ký gọn: chỉ lưu 180 ngày gần nhất cho học sinh này
  delete from public.student_visit_logs
  where student_id = v_student_id
    and visited_at < now() - interval '180 days';

  return jsonb_build_object('ok', true, 'logged', true, 'visit_start', v_start);
end;
$$;

revoke all on function public.record_student_visit(text, text) from public;
grant execute on function public.record_student_visit(text, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Giáo viên: tóm tắt "vào web" vs "có học" theo từng học viên thật
-- ----------------------------------------------------------------------------
create or replace function public.get_teacher_student_visit_summary(
  p_days int default 14
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, video_worksheet_internal
as $$
declare
  v_teacher uuid := auth.uid();
  v_days int := greatest(1, least(coalesce(p_days, 14), 60));
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 14), 60)));
  v_floor timestamptz := now() - interval '60 days';
  v_result jsonb;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  with real_students as (
    select
      s.id,
      s.name,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}') as class_names,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null), '{}') as class_ids
    from public.students s
    left join public.class_members cm on cm.student_id = s.id
    left join public.classes c on c.id = cm.class_id and not c.is_archived
    where s.teacher_id = v_teacher
      and coalesce(s.is_test_student, s.is_demo_account, false) = false
    group by s.id
  ),
  study_events as (
    select student_id, submitted_at as ts from public.submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at) from public.reading_submissions where student_id in (select id from real_students)
    union all
    select v.student_id, v.submitted_at from public.video_response_submissions v where v.student_id in (select id from real_students)
    union all
    select student_id, reviewed_at from public.vocab_srs_review_logs where student_id in (select id from real_students)
    union all
    select student_id, played_at from public.vocab_game_sessions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at) from public.listening_redo_submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(completed_at, updated_at) from public.error_redo_tasks where workflow_status = 'completed' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at) from public.structure_clinic_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(draft2_submitted_at, draft1_submitted_at, updated_at) from public.writing_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(latest_submitted_at, updated_at) from public.speaking_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, created_at from public.speed_reading_attempts where student_id in (select id from real_students)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'student_id', rs.id,
        'student_name', rs.name,
        'class_names', rs.class_names,
        'class_ids', rs.class_ids,
        'last_visit_at', vv.last_visit_at,
        'visit_days', coalesce(vv.visit_days, 0),
        'visit_count', coalesce(vv.visit_count, 0),
        'last_device', vv.last_device,
        'top_tab', vv.top_tab,
        'last_study_at', ss.last_study_at,
        'study_days', coalesce(ss.study_days, 0)
      )
      order by vv.last_visit_at asc nulls first, rs.name asc
    ),
    '[]'::jsonb
  )
  into v_result
  from real_students rs
  left join lateral (
    select
      max(v.visited_at) as last_visit_at,
      count(distinct v.visit_date) filter (where v.visited_at >= v_since)::int as visit_days,
      (count(*) filter (where v.is_visit_start and v.visited_at >= v_since))::int as visit_count,
      (array_agg(v.device order by v.visited_at desc) filter (where v.device is not null))[1] as last_device,
      mode() within group (order by v.tab) filter (where v.tab is not null and v.visited_at >= v_since) as top_tab
    from public.student_visit_logs v
    where v.student_id = rs.id and v.visited_at >= v_floor
  ) vv on true
  left join lateral (
    select
      max(se.ts) as last_study_at,
      count(distinct (se.ts at time zone 'Asia/Ho_Chi_Minh')::date) filter (where se.ts >= v_since)::int as study_days
    from study_events se
    where se.student_id = rs.id and se.ts >= v_floor
  ) ss on true;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'days', v_days,
    'students', v_result
  );
end;
$$;

revoke all on function public.get_teacher_student_visit_summary(int) from public, anon;
grant execute on function public.get_teacher_student_visit_summary(int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Giáo viên: bản đồ nhiệt giờ vào (T2..CN x 0..23, giờ VN) + lượt vào gần đây
-- ----------------------------------------------------------------------------
create or replace function public.get_teacher_student_visit_heatmap(
  p_student_id uuid default null,
  p_days int default 28
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_teacher uuid := auth.uid();
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 28), 90)));
  v_cells jsonb;
  v_recent jsonb;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.teacher_id = v_teacher
  ) then
    raise exception 'FORBIDDEN: Học sinh không thuộc giáo viên này.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('dow', dow, 'hour', hr, 'count', n) order by dow, hr), '[]'::jsonb)
  into v_cells
  from (
    select
      extract(dow from l.visited_at at time zone 'Asia/Ho_Chi_Minh')::int as dow,
      extract(hour from l.visited_at at time zone 'Asia/Ho_Chi_Minh')::int as hr,
      count(*)::int as n
    from public.student_visit_logs l
    join public.students s on s.id = l.student_id
    where s.teacher_id = v_teacher
      and l.is_visit_start
      and l.visited_at >= v_since
      and (p_student_id is null or l.student_id = p_student_id)
      and (p_student_id is not null or coalesce(s.is_test_student, s.is_demo_account, false) = false)
    group by 1, 2
  ) cells;

  select coalesce(jsonb_agg(row_obj order by visited_at desc), '[]'::jsonb)
  into v_recent
  from (
    select
      l.visited_at,
      jsonb_build_object(
        'visited_at', l.visited_at,
        'student_id', l.student_id,
        'student_name', s.name,
        'tab', l.tab,
        'device', l.device,
        'is_visit_start', l.is_visit_start
      ) as row_obj
    from public.student_visit_logs l
    join public.students s on s.id = l.student_id
    where s.teacher_id = v_teacher
      and l.visited_at >= v_since
      and (p_student_id is null or l.student_id = p_student_id)
      and (p_student_id is not null or coalesce(s.is_test_student, s.is_demo_account, false) = false)
    order by l.visited_at desc
    limit 30
  ) recent;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'cells', v_cells,
    'recent', v_recent
  );
end;
$$;

revoke all on function public.get_teacher_student_visit_heatmap(uuid, int) from public, anon;
grant execute on function public.get_teacher_student_visit_heatmap(uuid, int) to authenticated, service_role;

NOTIFY pgrst, 'reload schema';
