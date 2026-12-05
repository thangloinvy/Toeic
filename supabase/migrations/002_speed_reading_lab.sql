-- ============================================================================
-- Migration 002: Speed Reading Lab (3-in-1 Guided Pacer, Timed WPM, Skim/Scan)
-- 100% NON-DESTRUCTIVE & IDEMPOTENT (Zero destructive table edits, safe for live DB)
-- ============================================================================

-- 1. Bảng Nhiệm vụ Đọc nhanh (speed_reading_tasks)
create table if not exists public.speed_reading_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  topic text not null default '',
  cefr_level text not null default 'B1'
    check (cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  track text not null default 'general'
    check (track in ('ielts', 'thptqg', 'toeic', 'communication', 'general')),
  status text not null default 'published'
    check (status in ('draft', 'published', 'archived')),
  passage_text text not null,
  word_count int not null default 0,
  custom_chunks jsonb,
  enabled_modes jsonb not null default '{"guided_pacer":true,"timed_wpm":true,"skim_scan":true,"sequence_order":["guided_pacer","timed_wpm","skim_scan"]}'::jsonb,
  pacer_config jsonb not null default '{"initial_wpm":150,"target_wpm":220,"unit_mode":"chunk"}'::jsonb,
  comprehension_questions jsonb not null default '[]'::jsonb,
  scan_items jsonb not null default '[]'::jsonb,
  target_class_ids jsonb not null default '[]'::jsonb,
  assigned_student_ids jsonb not null default '[]'::jsonb,
  allow_self_practice boolean not null default true,
  due_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_speed_reading_tasks_teacher
  on public.speed_reading_tasks(teacher_id, created_at desc);

alter table public.speed_reading_tasks enable row level security;

drop policy if exists speed_reading_tasks_teacher_all on public.speed_reading_tasks;
create policy speed_reading_tasks_teacher_all on public.speed_reading_tasks
  for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 2. Bảng Lịch sử Luyện tập Đọc nhanh (speed_reading_attempts)
create table if not exists public.speed_reading_attempts (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.speed_reading_tasks(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  attempt_context text not null default 'homework'
    check (attempt_context in ('homework', 'self_practice')),
  pacer_max_wpm int,
  reading_seconds numeric,
  wpm_score int,
  is_suspicious_wpm boolean not null default false,
  comprehension_correct int not null default 0,
  comprehension_total int not null default 0,
  comprehension_pct numeric not null default 0,
  scan_correct int not null default 0,
  scan_total int not null default 0,
  scan_avg_seconds numeric not null default 0,
  tab_switch_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_speed_reading_attempts_student
  on public.speed_reading_attempts(student_id, created_at desc);

create index if not exists idx_speed_reading_attempts_task
  on public.speed_reading_attempts(task_id, created_at desc);

alter table public.speed_reading_attempts enable row level security;

drop policy if exists speed_reading_attempts_teacher_all on public.speed_reading_attempts;
create policy speed_reading_attempts_teacher_all on public.speed_reading_attempts
  for all
  using (
    exists (
      select 1 from public.students s
      where s.id = speed_reading_attempts.student_id
        and s.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = speed_reading_attempts.student_id
        and s.teacher_id = auth.uid()
    )
  );

-- 3. RPC SECURITY DEFINER: Lấy danh sách bài Đọc nhanh & Lịch sử WPM cho Học sinh
create or replace function public.get_student_speed_reading_hub(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_class_ids text[];
  v_assigned_tasks jsonb;
  v_self_practice_tasks jsonb;
  v_attempts jsonb;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select coalesce(array_agg(cm.class_id::text), array[]::text[])
  into v_class_ids
  from public.class_members cm
  where cm.student_id = v_student.id;

  -- Bài được giao về nhà: khớp trực tiếp student_id hoặc lớp đang học, hoặc bài giao chung (cả 2 mảng rỗng)
  select coalesce(
    jsonb_agg(to_jsonb(t) order by t.due_at asc nulls last, t.created_at desc),
    '[]'::jsonb
  )
  into v_assigned_tasks
  from public.speed_reading_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and (
      exists (
        select 1 from jsonb_array_elements_text(coalesce(t.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(t.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
      or (
        jsonb_array_length(coalesce(t.assigned_student_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(t.target_class_ids, '[]'::jsonb)) = 0
      )
    );

  -- Bài mở trong Khu Tự luyện (allow_self_practice = true)
  select coalesce(
    jsonb_agg(to_jsonb(t) order by t.created_at desc),
    '[]'::jsonb
  )
  into v_self_practice_tasks
  from public.speed_reading_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and t.allow_self_practice = true;

  -- Lịch sử WPM & độ hiểu bài của riêng học sinh này
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'task_id', a.task_id,
        'student_id', a.student_id,
        'attempt_context', a.attempt_context,
        'pacer_max_wpm', a.pacer_max_wpm,
        'reading_seconds', a.reading_seconds,
        'wpm_score', a.wpm_score,
        'is_suspicious_wpm', a.is_suspicious_wpm,
        'comprehension_correct', a.comprehension_correct,
        'comprehension_total', a.comprehension_total,
        'comprehension_pct', a.comprehension_pct,
        'scan_correct', a.scan_correct,
        'scan_total', a.scan_total,
        'scan_avg_seconds', a.scan_avg_seconds,
        'tab_switch_count', a.tab_switch_count,
        'created_at', a.created_at,
        'task_title', t.title
      )
      order by a.created_at asc
    ),
    '[]'::jsonb
  )
  into v_attempts
  from public.speed_reading_attempts a
  left join public.speed_reading_tasks t on t.id = a.task_id
  where a.student_id = v_student.id;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'assigned_tasks', v_assigned_tasks,
    'self_practice_tasks', v_self_practice_tasks,
    'attempts', v_attempts
  );
end;
$$;

grant execute on function public.get_student_speed_reading_hub(text) to anon, authenticated;

-- 4. RPC SECURITY DEFINER: Giáo viên xem thử Speed Reading Hub của học sinh
create or replace function public.get_teacher_speed_reading_preview(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select * into v_student
  from public.students
  where id = p_student_id
    and teacher_id = auth.uid()
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh thuộc quyền quản lý của bạn.';
  end if;

  return public.get_student_speed_reading_hub(v_student.pin_code);
end;
$$;

grant execute on function public.get_teacher_speed_reading_preview(uuid) to authenticated;

-- 5. RPC SECURITY DEFINER: Ghi nhận lượt luyện Đọc nhanh từ Học sinh (PIN)
create or replace function public.submit_speed_reading_attempt(
  p_pin_code text,
  p_task_id uuid,
  p_attempt_context text default 'homework',
  p_pacer_max_wpm int default null,
  p_reading_seconds numeric default null,
  p_comprehension_correct int default 0,
  p_comprehension_total int default 0,
  p_scan_correct int default 0,
  p_scan_total int default 0,
  p_scan_avg_seconds numeric default 0,
  p_tab_switch_count int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_task record;
  v_context text;
  v_wpm int := null;
  v_is_suspicious boolean := false;
  v_comp_pct numeric := 0;
  v_attempt record;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.speed_reading_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Đọc nhanh hợp lệ.';
  end if;

  v_context := case
    when p_attempt_context in ('homework', 'self_practice') then p_attempt_context
    else 'homework'
  end;

  if p_reading_seconds is not null and p_reading_seconds > 0 and v_task.word_count > 0 then
    v_wpm := greatest(1, round((v_task.word_count::numeric / p_reading_seconds) * 60)::int);
    if v_wpm > 600 then
      v_is_suspicious := true;
    end if;
  end if;

  if coalesce(p_comprehension_total, 0) > 0 then
    v_comp_pct := round((greatest(0, coalesce(p_comprehension_correct, 0))::numeric / p_comprehension_total::numeric) * 100, 1);
  end if;

  insert into public.speed_reading_attempts (
    task_id,
    student_id,
    attempt_context,
    pacer_max_wpm,
    reading_seconds,
    wpm_score,
    is_suspicious_wpm,
    comprehension_correct,
    comprehension_total,
    comprehension_pct,
    scan_correct,
    scan_total,
    scan_avg_seconds,
    tab_switch_count
  ) values (
    v_task.id,
    v_student.id,
    v_context,
    p_pacer_max_wpm,
    case when p_reading_seconds is not null then round(p_reading_seconds, 2) else null end,
    v_wpm,
    v_is_suspicious,
    greatest(0, coalesce(p_comprehension_correct, 0)),
    greatest(0, coalesce(p_comprehension_total, 0)),
    v_comp_pct,
    greatest(0, coalesce(p_scan_correct, 0)),
    greatest(0, coalesce(p_scan_total, 0)),
    round(greatest(0, coalesce(p_scan_avg_seconds, 0)), 2),
    greatest(0, coalesce(p_tab_switch_count, 0))
  )
  returning * into v_attempt;

  return to_jsonb(v_attempt) || jsonb_build_object('task_title', v_task.title);
end;
$$;

grant execute on function public.submit_speed_reading_attempt(
  text, uuid, text, int, numeric, int, int, int, int, numeric, int
) to anon, authenticated;

-- 6. Cập nhật RPC reset_demo_student_history để xóa thêm dữ liệu Đọc nhanh cho HS Demo
create or replace function public.reset_demo_student_history(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_del_subs int := 0;
  v_del_err int := 0;
  v_del_games int := 0;
  v_del_reading int := 0;
  v_del_speed int := 0;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select * into v_student
  from public.students
  where id = p_student_id
    and teacher_id = auth.uid()
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh thuộc quyền quản lý của bạn.';
  end if;

  if coalesce(v_student.is_demo_account, false) = false then
    raise exception 'Chỉ được phép xóa sạch lịch sử đối với Tài khoản Học sinh Thử nghiệm (is_demo_account = true).';
  end if;

  delete from public.submissions where student_id = p_student_id;
  get diagnostics v_del_subs = row_count;

  delete from public.error_bank where student_id = p_student_id;
  get diagnostics v_del_err = row_count;

  delete from public.vocab_game_sessions where student_id = p_student_id;
  get diagnostics v_del_games = row_count;

  delete from public.reading_submissions where student_id = p_student_id;
  get diagnostics v_del_reading = row_count;

  delete from public.speed_reading_attempts where student_id = p_student_id;
  get diagnostics v_del_speed = row_count;

  return jsonb_build_object(
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_err,
    'deleted_games', v_del_games,
    'deleted_reading', v_del_reading,
    'deleted_speed_reading', v_del_speed
  );
end;
$$;

grant execute on function public.reset_demo_student_history(uuid) to authenticated;

-- Làm mới PostgREST schema cache
notify pgrst, 'reload schema';
