-- =============================================================================
-- Migration 024: RLS Phase 3 — Lock 6 Exam/Grading Tables, Hide Answer Keys,
-- Server-Side Grading (CBT / Speed Reading / Error Redo / Error Bank Review /
-- Extensive Reading) & Test Student Infrastructure (is_test_student)
-- 100% IDEMPOTENT & NON-DESTRUCTIVE
-- =============================================================================

-- 1. Bảo đảm schema extensions & pgcrypto khả dụng
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- 2. Hạ tầng Tài khoản Học sinh Test (is_test_student)
-- -----------------------------------------------------------------------------
alter table public.students
  add column if not exists is_test_student boolean not null default false;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'students'
      and column_name = 'is_demo_account'
  ) then
    update public.students
    set is_test_student = true
    where coalesce(is_demo_account, false) = true
      and is_test_student = false;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Chống lỗi nạp chồng PostgREST (PGRST203): Drop mọi overload cũ của các RPC
--    thay đổi chữ ký hoặc định nghĩa lại trong Migration 024, và khóa helper cũ
-- -----------------------------------------------------------------------------
do $$
declare
  v_proc record;
  v_phase3_funcs text[] := array[
    'start_student_exam',
    'submit_student_exam',
    'reset_test_student_data',
    'get_student_speed_reading_hub',
    'submit_speed_reading_attempt',
    'get_student_error_redo_tasks',
    'submit_student_error_redo_task',
    'record_error_review_attempt',
    'get_student_reading_books',
    'get_reading_book_detail',
    'save_student_reading_section'
  ];
begin
  for v_proc in
    select p.oid::regprocedure::text as fn_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any(v_phase3_funcs)
  loop
    execute format('drop function if exists %s', v_proc.fn_sig);
  end loop;

  -- Khóa hàm legacy record_self_practice_attempt khỏi PUBLIC và anon
  for v_proc in
    select p.oid::regprocedure::text as fn_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'record_self_practice_attempt'
  loop
    execute format('revoke all on function %s from public, anon', v_proc.fn_sig);
    execute format('grant execute on function %s to authenticated, service_role', v_proc.fn_sig);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Khóa hoàn toàn 6 bảng Đề thi & Bài nộp khỏi PUBLIC / anon
--    Khẳng định đầy đủ Policy Giáo viên (TO authenticated)
-- -----------------------------------------------------------------------------
do $$
declare
  v_table text;
  v_pol record;
  v_phase3_tables text[] := array[
    'assignments',
    'questions',
    'reading_activities',
    'speed_reading_tasks',
    'submissions',
    'submission_answers'
  ];
begin
  -- Khẳng định policy TO authenticated cho Giáo viên trên cả 6 bảng
  if to_regclass('public.assignments') is not null then
    alter table public.assignments enable row level security;
    drop policy if exists "Teacher manages own assignments" on public.assignments;
    create policy "Teacher manages own assignments"
      on public.assignments for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.questions') is not null then
    alter table public.questions enable row level security;
    drop policy if exists "Teacher manages questions of own assignments" on public.questions;
    create policy "Teacher manages questions of own assignments"
      on public.questions for all
      to authenticated
      using (
        exists (
          select 1 from public.assignments a
          where a.id = questions.assignment_id
            and a.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.assignments a
          where a.id = questions.assignment_id
            and a.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.reading_activities') is not null then
    alter table public.reading_activities enable row level security;
    drop policy if exists "Teacher manages activities of own reading books" on public.reading_activities;
    create policy "Teacher manages activities of own reading books"
      on public.reading_activities for all
      to authenticated
      using (
        exists (
          select 1
          from public.reading_sections s
          join public.reading_books b on b.id = s.book_id
          where s.id = reading_activities.section_id
            and (b.teacher_id is null or b.teacher_id = auth.uid())
        )
      )
      with check (
        exists (
          select 1
          from public.reading_sections s
          join public.reading_books b on b.id = s.book_id
          where s.id = reading_activities.section_id
            and (b.teacher_id is null or b.teacher_id = auth.uid())
        )
      );
  end if;

  if to_regclass('public.speed_reading_tasks') is not null then
    alter table public.speed_reading_tasks enable row level security;
    drop policy if exists speed_reading_tasks_teacher_all on public.speed_reading_tasks;
    create policy speed_reading_tasks_teacher_all
      on public.speed_reading_tasks for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.submissions') is not null then
    alter table public.submissions enable row level security;
    drop policy if exists "Teacher views and updates submissions of own assignments" on public.submissions;
    create policy "Teacher views and updates submissions of own assignments"
      on public.submissions for all
      to authenticated
      using (
        exists (
          select 1 from public.assignments a
          where a.id = submissions.assignment_id
            and a.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.assignments a
          where a.id = submissions.assignment_id
            and a.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.submission_answers') is not null then
    alter table public.submission_answers enable row level security;
    drop policy if exists "Teacher views submission answers of own assignments" on public.submission_answers;
    create policy "Teacher views submission answers of own assignments"
      on public.submission_answers for all
      to authenticated
      using (
        exists (
          select 1
          from public.submissions s
          join public.assignments a on a.id = s.assignment_id
          where s.id = submission_answers.submission_id
            and a.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1
          from public.submissions s
          join public.assignments a on a.id = s.assignment_id
          where s.id = submission_answers.submission_id
            and a.teacher_id = auth.uid()
        )
      );
  end if;

  -- Xóa sạch mọi policy anon/public/true và REVOKE ALL khỏi PUBLIC, anon trên cả 6 bảng
  foreach v_table in array v_phase3_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('alter table public.%I enable row level security', v_table);

      for v_pol in
        select policyname
        from pg_policies
        where schemaname = 'public'
          and tablename = v_table
          and (
            roles && array['anon', 'public']::name[]
            or coalesce(btrim(qual), '') in ('true', '(true)')
            or coalesce(btrim(with_check), '') in ('true', '(true)')
          )
      loop
        execute format('drop policy if exists %I on public.%I', v_pol.policyname, v_table);
      end loop;

      execute format('revoke all on table public.%I from public, anon', v_table);
      execute format('grant select, insert, update, delete on table public.%I to authenticated, service_role', v_table);
    end if;
  end loop;

  -- Siết policy SELECT của anon trên error_redo_tasks: chỉ đọc dòng ĐÃ hoàn thành (completed)
  if to_regclass('public.error_redo_tasks') is not null then
    drop policy if exists student_token_select_error_redo_tasks on public.error_redo_tasks;
    create policy student_token_select_error_redo_tasks
      on public.error_redo_tasks for select
      to anon
      using (
        student_id = (select public.current_student_id())
        and workflow_status = 'completed'
      );
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. RPC Quản trị Giáo viên: reset_test_student_data (Chốt an toàn kép)
-- -----------------------------------------------------------------------------
create or replace function public.reset_test_student_data(
  p_student_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student public.students;
  v_cnt integer := 0;
  v_del_sub_ans integer := 0;
  v_del_subs integer := 0;
  v_del_eb integer := 0;
  v_del_tag_att integer := 0;
  v_del_tag_mas integer := 0;
  v_del_read integer := 0;
  v_del_write integer := 0;
  v_del_speak integer := 0;
  v_del_sr integer := 0;
  v_del_sc integer := 0;
  v_del_lr_sub integer := 0;
  v_del_lr_task integer := 0;
  v_del_er_task integer := 0;
  v_del_notifs integer := 0;
  v_del_reports integer := 0;
  v_del_games integer := 0;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_student_id is null then
    raise exception 'INVALID_STUDENT_ID: Thiếu student_id cần reset.';
  end if;

  select s.*
  into v_student
  from public.students s
  where s.id = p_student_id
    and s.teacher_id = auth.uid()
    and s.is_test_student = true
  limit 1;

  if v_student.id is null then
    raise exception 'FORBIDDEN_RESET_REAL_STUDENT: Chỉ được phép xóa dữ liệu của Tài khoản Học sinh Test (is_test_student = true) thuộc quyền quản lý của bạn.';
  end if;

  if to_regclass('public.submission_answers') is not null and to_regclass('public.submissions') is not null then
    delete from public.submission_answers
    where submission_id in (
      select id from public.submissions where student_id = p_student_id
    );
    get diagnostics v_del_sub_ans = row_count;
  end if;

  if to_regclass('public.submissions') is not null then
    delete from public.submissions where student_id = p_student_id;
    get diagnostics v_del_subs = row_count;
  end if;

  if to_regclass('public.error_bank') is not null then
    delete from public.error_bank where student_id = p_student_id;
    get diagnostics v_del_eb = row_count;
  end if;

  if to_regclass('public.student_tag_attempts') is not null then
    delete from public.student_tag_attempts where student_id = p_student_id;
    get diagnostics v_del_tag_att = row_count;
  end if;

  if to_regclass('public.student_tag_mastery') is not null then
    delete from public.student_tag_mastery where student_id = p_student_id;
    get diagnostics v_del_tag_mas = row_count;
  end if;

  if to_regclass('public.reading_submissions') is not null then
    delete from public.reading_submissions where student_id = p_student_id;
    get diagnostics v_del_read = row_count;
  end if;

  if to_regclass('public.writing_submissions') is not null then
    delete from public.writing_submissions where student_id = p_student_id;
    get diagnostics v_del_write = row_count;
  end if;

  if to_regclass('public.speaking_submissions') is not null then
    delete from public.speaking_submissions where student_id = p_student_id;
    get diagnostics v_del_speak = row_count;
  end if;

  if to_regclass('public.speed_reading_attempts') is not null then
    delete from public.speed_reading_attempts where student_id = p_student_id;
    get diagnostics v_del_sr = row_count;
  end if;

  if to_regclass('public.structure_clinic_submissions') is not null then
    delete from public.structure_clinic_submissions where student_id = p_student_id;
    get diagnostics v_del_sc = row_count;
  end if;

  if to_regclass('public.listening_redo_submissions') is not null then
    delete from public.listening_redo_submissions
    where student_id = p_student_id
       or redo_task_id in (
         select id from public.listening_redo_tasks where student_id = p_student_id
       );
    get diagnostics v_del_lr_sub = row_count;
  end if;

  if to_regclass('public.listening_redo_tasks') is not null then
    delete from public.listening_redo_tasks where student_id = p_student_id;
    get diagnostics v_del_lr_task = row_count;
  end if;

  if to_regclass('public.error_redo_tasks') is not null then
    delete from public.error_redo_tasks where student_id = p_student_id;
    get diagnostics v_del_er_task = row_count;
  end if;

  if to_regclass('public.student_feedback_notifications') is not null then
    delete from public.student_feedback_notifications where student_id = p_student_id;
    get diagnostics v_del_notifs = row_count;
  end if;

  if to_regclass('public.question_issue_reports') is not null then
    delete from public.question_issue_reports where student_id = p_student_id;
    get diagnostics v_del_reports = row_count;
  end if;

  if to_regclass('public.vocab_game_sessions') is not null then
    delete from public.vocab_game_sessions where student_id = p_student_id;
    get diagnostics v_del_games = row_count;
  end if;

  v_cnt :=
    v_del_sub_ans + v_del_subs + v_del_eb + v_del_tag_att + v_del_tag_mas +
    v_del_read + v_del_write + v_del_speak + v_del_sr + v_del_sc +
    v_del_lr_sub + v_del_lr_task + v_del_er_task + v_del_notifs + v_del_reports + v_del_games;

  return jsonb_build_object(
    'student_id', p_student_id,
    'total_deleted', v_cnt,
    'deleted_submission_answers', v_del_sub_ans,
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_eb,
    'deleted_tag_attempts', v_del_tag_att,
    'deleted_tag_mastery', v_del_tag_mas,
    'deleted_reading', v_del_read,
    'deleted_writing', v_del_write,
    'deleted_speaking', v_del_speak,
    'deleted_speed_reading', v_del_sr,
    'deleted_structure_clinic', v_del_sc,
    'deleted_listening_redo_submissions', v_del_lr_sub,
    'deleted_listening_redo_tasks', v_del_lr_task,
    'deleted_error_redo_tasks', v_del_er_task,
    'deleted_feedback_notifications', v_del_notifs,
    'deleted_issue_reports', v_del_reports,
    'deleted_games', v_del_games
  );
end;
$$;

revoke all on function public.reset_test_student_data(uuid) from public, anon;
grant execute on function public.reset_test_student_data(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Bảo mật Phòng thi CBT: start_student_exam & submit_student_exam
-- -----------------------------------------------------------------------------
create or replace function public.start_student_exam(
  p_code text,
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_assign record;
  v_assign_json jsonb;
  v_tok_student_id uuid;
  v_clean_pin text;
  v_pin_student record;
  v_student record;
  v_sess jsonb;
  v_questions jsonb;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(coalesce(p_code, '')))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy mã bài tập "%".', p_code;
  end if;

  v_tok_student_id := public.current_student_id();
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');

  if v_clean_pin is not null then
    select s.* into v_pin_student
    from public.students s
    where s.teacher_id = v_assign.teacher_id
      and trim(upper(s.pin_code)) = trim(upper(v_clean_pin))
    order by s.created_at asc
    limit 1;

    if v_pin_student is null then
      raise exception 'INVALID_STUDENT_PIN: Mã PIN 4 số không chính xác.';
    end if;
  elsif v_tok_student_id is not null then
    select s.* into v_pin_student
    from public.students s
    where s.id = v_tok_student_id
      and s.teacher_id = v_assign.teacher_id
    limit 1;

    if v_pin_student is null then
      raise exception 'INVALID_STUDENT_PIN: Phiên học sinh không hợp lệ cho bài tập này.';
    end if;
  else
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN 4 số.';
  end if;

  -- Chỉ Học sinh Test (is_test_student = true) cùng teacher_id được mở đề nháp/chưa xuất bản
  if coalesce(v_assign.status, 'published') <> 'published'
     and not coalesce(v_pin_student.is_test_student, false) then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  -- Học sinh Test (is_test_student = true) thuộc cùng teacher_id được mở thẳng mọi đề không cần gán lớp/giao đích danh
  select s.* into v_student
  from public.students s
  where s.id = v_pin_student.id
    and (
      coalesce(s.is_test_student, false) = true
      or v_assign.student_id = s.id
      or coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = s.id
          and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
      )
      or exists (
        select 1 from public.submissions s2
        where s2.assignment_id = v_assign.id and s2.student_id = s.id
      )
      or (
        v_assign.student_id is null
        and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
  limit 1;

  if v_student is null then
    raise exception 'ASSIGNMENT_NOT_ASSIGNED: Mã PIN hợp lệ nhưng bạn không nằm trong danh sách được giao bài này.';
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);
  v_assign_json := to_jsonb(v_assign);

  select coalesce(jsonb_agg(
    (
      to_jsonb(q)
      - 'correct_option'
      - 'accepted_answers'
      - 'explanation'
      - 'evidence_sentence'
      - 'audio_script'
    )
    order by q.order_index asc
  ), '[]'::jsonb)
  into v_questions
  from public.questions q
  where q.assignment_id = v_assign.id;

  return jsonb_build_object(
    'assignment', jsonb_build_object(
      'id', v_assign.id,
      'code', v_assign.code,
      'title', v_assign.title,
      'type', v_assign.type,
      'status', coalesce(v_assign.status, 'published'),
      'track', coalesce(v_assign_json->>'track', 'toeic'),
      'module_type', coalesce(v_assign_json->>'module_type', 'standard_exam'),
      'due_at', v_assign_json->'due_at',
      'time_limit_minutes', v_assign.time_limit_minutes,
      'show_result_immediately', coalesce(v_assign.show_result_immediately, true),
      'max_audio_replays', v_assign.max_audio_replays,
      'pre_read_seconds', v_assign.pre_read_seconds,
      'listening_mask_mode', coalesce(v_assign_json->>'listening_mask_mode', 'exam_standard'),
      'allow_student_toggle_mask', coalesce((v_assign_json->>'allow_student_toggle_mask')::boolean, true)
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id,
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'questions', v_questions
  );
end;
$$;

revoke all on function public.start_student_exam(text, text) from public;
grant execute on function public.start_student_exam(text, text) to anon, authenticated, service_role;

create or replace function public.submit_student_exam(
  p_code text,
  p_pin text default null,
  p_started_at timestamptz default now(),
  p_total_seconds integer default 0,
  p_tab_switch_count integer default 0,
  p_time_log_by_part jsonb default '{}'::jsonb,
  p_answers jsonb default '[]'::jsonb,
  p_auto_analysis jsonb default '[]'::jsonb,
  p_tag_attempts jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_assign record;
  v_auth_student_id uuid;
  v_student record;
  v_submission_id uuid;
  v_q record;
  v_ans jsonb;
  v_ana jsonb;
  v_tag_item jsonb;
  v_selected text;
  v_initial text;
  v_text_answer text;
  v_multi_selected jsonb;
  v_q_format text;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_time_spent int;
  v_changes int;
  v_replays int;
  v_score_correct int := 0;
  v_score_total int := 0;
  v_existing_err record;
  v_review_items jsonb := '[]'::jsonb;
  v_auto_tags_json jsonb;
  v_auto_tags_arr text[];
  v_primary_tag text;
  v_sub_skill text;
  v_confidence numeric(3,2);
  v_reason text;
  v_diagnostic_evidence jsonb;
  v_merged_tags text[];
  v_beh_tag text;
  v_track text;
  v_scale_type text := 'toeic_raw';
  v_scaled_score numeric(4,2) := null;
  v_is_estimated_band boolean := false;
  v_primary_skill_section text := 'reading';
  v_listening_count int := 0;
  v_reading_count int := 0;
  v_breakdown jsonb := '{}'::jsonb;
  v_bk_cur jsonb;
  v_bk_correct int;
  v_bk_total int;
  v_stu_multi text[];
  v_exp_multi text[];
  v_latest_tags jsonb;
  v_latest_reason text;
  v_latest_primary text;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_seen_before boolean;
  v_q_tag_list text[];
  v_tag text;
  v_touched_tags text[] := '{}';
  v_is_interleaved boolean;
  v_meets_cbt boolean;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(coalesce(p_code, '')))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select s.* into v_student
  from public.students s
  where s.id = v_auth_student_id
    and s.teacher_id = v_assign.teacher_id
    and (
      coalesce(s.is_test_student, false) = true
      or v_assign.student_id = s.id
      or coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = s.id
          and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
      )
      or (
        v_assign.student_id is null
        and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc không có quyền nộp bài này.';
  end if;

  if coalesce(v_assign.status, 'published') <> 'published'
     and not coalesce(v_student.is_test_student, false) then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  insert into public.submissions (
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status
  )
  values (
    v_assign.id, v_student.id, coalesce(p_started_at, v_now), v_now,
    greatest(0, coalesce(p_total_seconds, 0)), 0, 0, greatest(0, coalesce(p_tab_switch_count, 0)),
    coalesce(p_time_log_by_part, '{}'::jsonb), 'submitted'
  )
  returning id into v_submission_id;

  for v_q in
    select * from public.questions where assignment_id = v_assign.id order by order_index asc
  loop
    v_score_total := v_score_total + 1;
    v_q_format := coalesce(v_q.question_format, 'mcq_single');

    if coalesce(v_q.skill_section, 'reading') = 'listening' then
      v_listening_count := v_listening_count + 1;
    else
      v_reading_count := v_reading_count + 1;
    end if;

    select (
      exists (
        select 1 from public.submission_answers sa
        join public.submissions sub on sub.id = sa.submission_id
        where sub.student_id = v_student.id
          and sub.id <> v_submission_id
          and sa.question_id = v_q.id
      )
      or exists (
        select 1 from public.error_bank eb
        where eb.student_id = v_student.id
          and eb.question_id = v_q.id
      )
    ) into v_seen_before;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    v_selected := nullif(trim(coalesce(v_ans->>'selected_option', '')), '');
    v_initial := nullif(trim(coalesce(v_ans->>'initial_option', '')), '');
    v_text_answer := nullif(trim(coalesce(v_ans->>'text_answer', '')), '');
    v_multi_selected := case
      when v_ans ? 'multi_selected_options' and jsonb_typeof(v_ans->'multi_selected_options') = 'array'
        then v_ans->'multi_selected_options'
      else null
    end;

    v_is_lucky := coalesce((v_ans->>'is_lucky_guess')::boolean, false);
    v_time_spent := greatest(0, coalesce((v_ans->>'time_spent_seconds')::int, 0));
    v_changes := greatest(0, coalesce((v_ans->>'answer_change_count')::int, 0));
    v_replays := greatest(0, coalesce((v_ans->>'audio_replay_count')::int, 0));

    if v_q_format in ('gap_fill', 'short_answer') then
      v_is_correct := public.grade_text_answer(
        coalesce(v_text_answer, v_selected),
        v_q.accepted_answers,
        v_q.correct_option
      );
      if v_selected is null and v_text_answer is not null then
        v_selected := left(v_text_answer, 200);
      end if;
    elsif v_q_format = 'mcq_multi' then
      select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
      into v_stu_multi
      from jsonb_array_elements_text(coalesce(v_multi_selected, '[]'::jsonb)) x
      where trim(x) <> '';

      if jsonb_typeof(coalesce(v_q.accepted_answers, '[]'::jsonb)) = 'array'
         and jsonb_array_length(coalesce(v_q.accepted_answers, '[]'::jsonb)) > 0 then
        select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
        into v_exp_multi
        from jsonb_array_elements_text(v_q.accepted_answers) x
        where trim(x) <> '';
      else
        select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
        into v_exp_multi
        from unnest(regexp_split_to_array(coalesce(v_q.correct_option, ''), '[,;\s]+')) x
        where trim(x) <> '';
      end if;

      v_is_correct := (coalesce(array_length(v_exp_multi, 1), 0) > 0 and v_stu_multi = v_exp_multi);
      if v_selected is null and coalesce(array_length(v_stu_multi, 1), 0) > 0 then
        v_selected := array_to_string(v_stu_multi, ',');
      end if;
    else
      v_is_correct := (
        v_selected is not null
        and lower(trim(v_selected)) = lower(trim(coalesce(v_q.correct_option, '')))
      );
    end if;

    if v_is_correct then
      v_score_correct := v_score_correct + 1;
    end if;

    v_bk_cur := coalesce(v_breakdown->v_q_format, '{"correct":0,"total":0}'::jsonb);
    v_bk_correct := coalesce((v_bk_cur->>'correct')::int, 0) + case when v_is_correct then 1 else 0 end;
    v_bk_total := coalesce((v_bk_cur->>'total')::int, 0) + 1;
    v_breakdown := jsonb_set(
      v_breakdown,
      array[v_q_format],
      jsonb_build_object('correct', v_bk_correct, 'total', v_bk_total)
    );

    insert into public.submission_answers (
      submission_id, question_id, selected_option, initial_option,
      text_answer, multi_selected_options,
      is_correct, is_lucky_guess, time_spent_seconds,
      answer_change_count, audio_replay_count
    ) values (
      v_submission_id, v_q.id, v_selected, v_initial,
      v_text_answer, v_multi_selected,
      v_is_correct, v_is_lucky, v_time_spent,
      v_changes, v_replays
    );

    v_primary_tag := null;
    v_reason := null;
    v_diagnostic_evidence := null;

    if (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then
      select elem into v_ana
      from jsonb_array_elements(coalesce(p_auto_analysis, '[]'::jsonb)) elem
      where (elem->>'question_id')::uuid = v_q.id
      limit 1;

      if v_ana is not null and jsonb_typeof(v_ana->'error_tags') = 'array' and jsonb_array_length(v_ana->'error_tags') > 0 then
        v_auto_tags_json := v_ana->'error_tags';
        v_primary_tag := nullif(trim(coalesce(v_ana->>'primary_tag', '')), '');
        v_sub_skill := nullif(trim(coalesce(v_ana->>'sub_skill', '')), '');
        v_confidence := greatest(0.00, least(1.00, coalesce((v_ana->>'auto_confidence')::numeric(3,2), 0.70)));
        v_reason := nullif(trim(coalesce(v_ana->>'auto_tag_reason', '')), '');
        v_diagnostic_evidence := case
          when v_ana ? 'diagnostic_evidence' and jsonb_typeof(v_ana->'diagnostic_evidence') = 'object'
            then v_ana->'diagnostic_evidence'
          else null
        end;
      else
        v_primary_tag := case
          when v_q.part = 1 then 'p1_passive_being_confusion'
          when v_q.part = 2 then 'p2_indirect_response'
          when v_q.part in (3, 4) then 'p34_missed_opening'
          when v_q.part = 7 then 'p7_scanning_miss'
          else 'p56_vocab_context'
        end;
        v_auto_tags_json := jsonb_build_array(v_primary_tag);
        if v_is_lucky and v_primary_tag <> 'beh_lucky_guess' then
          v_auto_tags_json := v_auto_tags_json || jsonb_build_array('beh_lucky_guess');
        end if;
        v_sub_skill := format('Kỹ năng Part %s', v_q.part);
        v_confidence := 0.65;
        v_reason := 'Gắn nhãn tự động mặc định theo dạng câu hỏi & hành vi làm bài (chờ GV kiểm tra)';
        v_diagnostic_evidence := null;
      end if;

      select coalesce(array_agg(distinct x), '{}'::text[]) into v_auto_tags_arr
      from jsonb_array_elements_text(v_auto_tags_json) x;

      if v_primary_tag is null and coalesce(array_length(v_auto_tags_arr, 1), 0) > 0 then
        v_primary_tag := v_auto_tags_arr[1];
      end if;

      select * into v_existing_err
      from public.error_bank
      where student_id = v_student.id
        and question_id = v_q.id
      order by created_at desc
      limit 1;

      if v_existing_err.id is not null then
        v_merged_tags := coalesce(v_existing_err.error_tags, '{}'::text[]);
        foreach v_beh_tag in array v_auto_tags_arr
        loop
          if v_beh_tag like 'beh_%' and not (v_beh_tag = any(v_merged_tags)) then
            v_merged_tags := array_append(v_merged_tags, v_beh_tag);
          end if;
        end loop;

        update public.error_bank
        set consecutive_correct_count = 0,
            wrong_count = coalesce(wrong_count, 1) + 1,
            audio_script = coalesce(v_q.audio_script, audio_script),
            selected_option = v_selected,
            last_selected_option = v_selected,
            last_time_spent_seconds = v_time_spent,
            last_is_lucky_guess = v_is_lucky,
            unlock_review_at = v_now + interval '24 hours',
            last_review_verified_reason = false,
            mastered_at = null,
            status = case when status in ('mastered', 'resolved') then 'relapsed' else coalesce(status, 'new') end,
            error_tags = case when coalesce(tag_verified, false) then v_merged_tags else v_auto_tags_arr end,
            primary_tag = case when coalesce(tag_verified, false) then primary_tag else v_primary_tag end,
            auto_tags = v_auto_tags_json,
            auto_tag_reason = v_reason,
            diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
            sub_skill = case when coalesce(tag_verified, false) then sub_skill else v_sub_skill end,
            updated_at = v_now
        where id = v_existing_err.id
          and student_id = v_student.id;
      else
        insert into public.error_bank (
          teacher_id, student_id, question_id, assignment_id, source_label, part,
          question_text, passage_text, audio_script, audio_url, group_id,
          options, correct_option, selected_option,
          explanation, evidence_sentence, error_tags,
          primary_tag, auto_tags, tag_source, tag_verified,
          auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          last_selected_option, last_time_spent_seconds, last_is_lucky_guess,
          wrong_count, self_practice_correct_count,
          unlock_review_at, review_pass_count, last_review_verified_reason,
          teacher_note, status, consecutive_correct_count, updated_at
        ) values (
          v_assign.teacher_id, v_student.id, v_q.id, v_assign.id, v_q.source_label, v_q.part,
          v_q.question_text, v_q.passage_text, v_q.audio_script, v_q.audio_url, v_q.group_id,
          v_q.options, coalesce(v_q.correct_option, ''), v_selected,
          v_q.explanation, v_q.evidence_sentence, v_auto_tags_arr,
          v_primary_tag, v_auto_tags_json, 'auto', false,
          v_confidence, v_reason, v_diagnostic_evidence, v_sub_skill,
          v_selected, v_time_spent, v_is_lucky,
          1, 0,
          v_now + interval '24 hours', 0, false,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự gắn nhãn.' else '' end,
          'new', 0, v_now
        );
      end if;
    end if;

    v_meets_cbt := (
      v_is_correct
      and not v_is_lucky
      and (
        (v_q.part <= 4 and v_replays <= 1)
        or (v_q.part = 5 and (v_time_spent = 0 or v_time_spent <= 30))
        or (v_q.part = 6 and (v_time_spent = 0 or v_time_spent <= 35))
        or (v_q.part >= 7 and (v_time_spent = 0 or v_time_spent <= 85))
      )
    );

    select elem into v_tag_item
    from jsonb_array_elements(coalesce(p_tag_attempts, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    if v_tag_item is not null and jsonb_typeof(v_tag_item->'target_tags') = 'array' then
      select coalesce(array_agg(distinct t), '{}'::text[]) into v_q_tag_list
      from jsonb_array_elements_text(v_tag_item->'target_tags') t
      where trim(t) <> '' and t not like 'beh_%';
      v_is_interleaved := coalesce((v_tag_item->>'is_interleaved')::boolean, false);
    else
      select coalesce(array_agg(distinct t), '{}'::text[]) into v_q_tag_list
      from unnest(coalesce(v_q.target_tags, '{}'::text[])) t
      where trim(t) <> '' and t not like 'beh_%';
      v_is_interleaved := (v_assign.type in ('mini_test', 'full_test'));
    end if;

    foreach v_tag in array v_q_tag_list
    loop
      insert into public.student_tag_attempts (
        teacher_id, student_id, tag_id, question_id, assignment_id, submission_id,
        part, is_correct, is_unseen, is_interleaved, is_lucky_guess,
        time_spent_seconds, audio_replay_count, meets_cbt_threshold,
        attempt_date, attempted_at
      ) values (
        v_assign.teacher_id, v_student.id, v_tag, v_q.id, v_assign.id, v_submission_id,
        v_q.part, v_is_correct, not coalesce(v_seen_before, false), v_is_interleaved, v_is_lucky,
        v_time_spent, v_replays, v_meets_cbt,
        v_today, v_now
      );
      if not (v_tag = any(v_touched_tags)) then
        v_touched_tags := array_append(v_touched_tags, v_tag);
      end if;
    end loop;

    -- CHỈ trả khóa đáp án, lời giải & review_items khi show_result_immediately = true
    if coalesce(v_assign.show_result_immediately, true) then
      select eb.primary_tag, eb.auto_tag_reason, eb.diagnostic_evidence
      into v_latest_primary, v_latest_reason, v_diagnostic_evidence
      from public.error_bank eb
      where eb.student_id = v_student.id
        and eb.question_id = v_q.id
      limit 1;

      v_review_items := v_review_items || jsonb_build_object(
        'question_id', v_q.id,
        'order_index', v_q.order_index,
        'part', v_q.part,
        'group_id', v_q.group_id,
        'source_label', v_q.source_label,
        'audio_url', v_q.audio_url,
        'audio_script', v_q.audio_script,
        'passage_text', v_q.passage_text,
        'question_text', v_q.question_text,
        'options', v_q.options,
        'selected_option', v_selected,
        'text_answer', v_text_answer,
        'multi_selected_options', v_multi_selected,
        'correct_option', v_q.correct_option,
        'accepted_answers', coalesce(v_q.accepted_answers, '[]'::jsonb),
        'question_format', v_q_format,
        'word_limit_rule', v_q.word_limit_rule,
        'shared_options_pool', v_q.shared_options_pool,
        'is_correct', v_is_correct,
        'is_lucky_guess', v_is_lucky,
        'explanation', v_q.explanation,
        'evidence_sentence', v_q.evidence_sentence,
        'primary_tag', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then coalesce(v_latest_primary, v_primary_tag) else null end,
        'auto_tag_reason', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then coalesce(v_latest_reason, v_reason) else null end,
        'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
      );
    end if;
  end loop;

  foreach v_tag in array v_touched_tags
  loop
    perform public.recompute_student_tag_mastery(v_student.id, v_tag);
  end loop;

  v_track := coalesce(v_assign.track, 'toeic');
  v_primary_skill_section := case when v_listening_count > v_reading_count then 'listening' else 'reading' end;

  if v_track = 'ielts' then
    v_scale_type := 'ielts_band';
    v_scaled_score := public.compute_ielts_band(v_score_correct, v_score_total, v_primary_skill_section);
    v_is_estimated_band := (v_score_total <> 40);
  elsif v_track = 'thptqg' then
    v_scale_type := 'scale_10';
    v_scaled_score := case
      when v_score_total > 0 then round((v_score_correct::numeric / v_score_total::numeric) * 10.0, 2)
      else 0.0
    end;
  else
    v_scale_type := 'toeic_raw';
    v_scaled_score := null;
  end if;

  update public.submissions
  set score_correct = v_score_correct,
      score_total = v_score_total,
      scaled_score = v_scaled_score,
      score_scale_type = v_scale_type,
      section_breakdown = v_breakdown
  where id = v_submission_id;

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'assignment_title', v_assign.title,
    'student_name', v_student.name,
    'score_correct', v_score_correct,
    'score_total', v_score_total,
    'scaled_score', v_scaled_score,
    'score_scale_type', v_scale_type,
    'is_estimated_band', v_is_estimated_band,
    'section_breakdown', v_breakdown,
    'total_seconds', coalesce(p_total_seconds, 0),
    'show_result_immediately', coalesce(v_assign.show_result_immediately, true),
    'review_items', v_review_items
  );
end;
$$;

revoke all on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb
) from public;
grant execute on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb
) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Speed Reading Lab: Ẩn khóa đáp án khi tải đề & Chấm Server-Side 100%
-- -----------------------------------------------------------------------------
create or replace function public.get_student_speed_reading_hub(
  p_pin_code text default null,
  p_student_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_class_ids text[];
  v_assigned_tasks jsonb;
  v_self_practice_tasks jsonb;
  v_attempts jsonb;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    p_student_id,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select coalesce(array_agg(cm.class_id::text), array[]::text[])
  into v_class_ids
  from public.class_members cm
  where cm.student_id = v_student.id;

  select coalesce(
    jsonb_agg(
      (
        to_jsonb(t) || jsonb_build_object(
          'comprehension_questions', coalesce((
            select jsonb_agg(elem - 'correct_option' - 'explanation' order by ord)
            from jsonb_array_elements(coalesce(t.comprehension_questions, '[]'::jsonb)) with ordinality as cq(elem, ord)
          ), '[]'::jsonb),
          'scan_items', coalesce((
            select jsonb_agg(elem - 'target_sentence_index' - 'explanation' order by ord)
            from jsonb_array_elements(coalesce(t.scan_items, '[]'::jsonb)) with ordinality as si(elem, ord)
          ), '[]'::jsonb)
        )
      )
      order by t.due_at asc nulls last, t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_assigned_tasks
  from public.speed_reading_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and (
      coalesce(v_student.is_test_student, false) = true
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(t.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(t.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
      or exists (
        select 1 from public.speed_reading_attempts sra
        where sra.task_id = t.id and sra.student_id = v_student.id
      )
    );

  select coalesce(
    jsonb_agg(
      (
        to_jsonb(t) || jsonb_build_object(
          'comprehension_questions', coalesce((
            select jsonb_agg(elem - 'correct_option' - 'explanation' order by ord)
            from jsonb_array_elements(coalesce(t.comprehension_questions, '[]'::jsonb)) with ordinality as cq(elem, ord)
          ), '[]'::jsonb),
          'scan_items', coalesce((
            select jsonb_agg(elem - 'target_sentence_index' - 'explanation' order by ord)
            from jsonb_array_elements(coalesce(t.scan_items, '[]'::jsonb)) with ordinality as si(elem, ord)
          ), '[]'::jsonb)
        )
      )
      order by t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_self_practice_tasks
  from public.speed_reading_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and t.allow_self_practice = true
    and (
      coalesce(v_student.is_test_student, false) = true
      or exists (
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
        and coalesce(t.track, 'general') = any(coalesce(v_student.active_tracks, array['toeic']::text[]))
      )
    );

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
      'is_demo_account', coalesce(v_student.is_demo_account, false),
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'assigned_tasks', v_assigned_tasks,
    'self_practice_tasks', v_self_practice_tasks,
    'attempts', v_attempts
  );
end;
$$;

revoke all on function public.get_student_speed_reading_hub(text, uuid) from public;
grant execute on function public.get_student_speed_reading_hub(text, uuid) to anon, authenticated, service_role;

create or replace function public.submit_speed_reading_attempt(
  p_task_id uuid,
  p_pin_code text default null,
  p_student_id uuid default null,
  p_attempt_context text default 'homework',
  p_pacer_max_wpm int default null,
  p_reading_seconds numeric default null,
  p_quiz_answers jsonb default '{}'::jsonb,
  p_scan_answers jsonb default '[]'::jsonb,
  p_scan_avg_seconds numeric default 0,
  p_tab_switch_count int default 0,
  p_comprehension_correct int default null,
  p_scan_correct int default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_task record;
  v_context text;
  v_timed_enabled boolean;
  v_scan_enabled boolean;
  v_wpm int := null;
  v_is_suspicious boolean := false;
  v_idx int;
  v_q jsonb;
  v_q_id text;
  v_picked text;
  v_expected text;
  v_q_ok boolean;
  v_comp_correct int := 0;
  v_comp_total int := 0;
  v_comp_pct numeric := 0;
  v_comp_review jsonb := '[]'::jsonb;
  v_si jsonb;
  v_si_id text;
  v_scan_elem jsonb;
  v_picked_idx int;
  v_target_idx int;
  v_reaction_sec numeric;
  v_scan_ok boolean;
  v_scan_correct int := 0;
  v_scan_total int := 0;
  v_scan_sum_sec numeric := 0;
  v_scan_timed_cnt int := 0;
  v_final_scan_avg numeric := 0;
  v_scan_review jsonb := '[]'::jsonb;
  v_attempt record;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    p_student_id,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_task
  from public.speed_reading_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
    and status = 'published'
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Đọc nhanh hợp lệ.';
  end if;

  v_context := case
    when p_attempt_context in ('homework', 'self_practice') then p_attempt_context
    else 'homework'
  end;

  v_timed_enabled := coalesce((v_task.enabled_modes->>'timed_wpm')::boolean, true);
  v_scan_enabled := coalesce((v_task.enabled_modes->>'skim_scan')::boolean, true);

  if p_reading_seconds is not null and p_reading_seconds > 0 and v_task.word_count > 0 then
    v_wpm := greatest(1, round((v_task.word_count::numeric / p_reading_seconds) * 60)::int);
    if v_wpm > 600 then
      v_is_suspicious := true;
    end if;
  end if;

  -- Chấm Server-Side chặng Comprehension (BỎ QUA hoàn toàn p_comprehension_correct từ client)
  if v_timed_enabled and jsonb_typeof(coalesce(v_task.comprehension_questions, '[]'::jsonb)) = 'array' then
    v_idx := 0;
    for v_q in
      select value from jsonb_array_elements(coalesce(v_task.comprehension_questions, '[]'::jsonb))
    loop
      v_comp_total := v_comp_total + 1;
      v_q_id := coalesce(nullif(trim(v_q->>'id'), ''), v_idx::text);
      v_picked := null;

      if jsonb_typeof(coalesce(p_quiz_answers, '{}'::jsonb)) = 'object' then
        v_picked := nullif(trim(coalesce(p_quiz_answers->>v_q_id, p_quiz_answers->>(v_idx::text), '')), '');
      elsif jsonb_typeof(coalesce(p_quiz_answers, '[]'::jsonb)) = 'array' then
        select nullif(trim(coalesce(el->>'selected_option', el->>'answer', '')), '')
        into v_picked
        from jsonb_array_elements(p_quiz_answers) el
        where el->>'id' = v_q_id or el->>'question_id' = v_q_id
        limit 1;

        if v_picked is null and jsonb_typeof(p_quiz_answers->v_idx) = 'string' then
          v_picked := nullif(trim(p_quiz_answers->>v_idx), '');
        end if;
      end if;

      v_picked := upper(v_picked);
      v_expected := upper(trim(coalesce(v_q->>'correct_option', '')));
      v_q_ok := (v_picked is not null and v_expected <> '' and v_picked = v_expected);
      if v_q_ok then
        v_comp_correct := v_comp_correct + 1;
      end if;

      v_comp_review := v_comp_review || jsonb_build_object(
        'id', v_q_id,
        'question', v_q->>'question',
        'options', coalesce(v_q->'options', '{}'::jsonb),
        'correct_option', v_expected,
        'explanation', coalesce(v_q->>'explanation', ''),
        'selected_option', v_picked,
        'is_correct', v_q_ok
      );

      v_idx := v_idx + 1;
    end loop;
  end if;

  if v_comp_total > 0 then
    v_comp_pct := round((v_comp_correct::numeric / v_comp_total::numeric) * 100, 1);
  end if;

  -- Chấm Server-Side chặng Skim & Scan (BỎ QUA hoàn toàn p_scan_correct từ client)
  if v_scan_enabled and jsonb_typeof(coalesce(v_task.scan_items, '[]'::jsonb)) = 'array' then
    v_idx := 0;
    for v_si in
      select value from jsonb_array_elements(coalesce(v_task.scan_items, '[]'::jsonb))
    loop
      v_scan_total := v_scan_total + 1;
      v_si_id := coalesce(nullif(trim(v_si->>'id'), ''), v_idx::text);
      v_picked_idx := null;
      v_reaction_sec := null;

      if jsonb_typeof(coalesce(p_scan_answers, '[]'::jsonb)) = 'array' then
        select el into v_scan_elem
        from jsonb_array_elements(p_scan_answers) el
        where jsonb_typeof(el) = 'object'
          and (el->>'id' = v_si_id or el->>'scan_id' = v_si_id)
        limit 1;

        if v_scan_elem is null and jsonb_typeof(p_scan_answers->v_idx) = 'object' then
          v_scan_elem := p_scan_answers->v_idx;
        end if;

        if v_scan_elem is not null then
          if nullif(trim(coalesce(v_scan_elem->>'picked_sentence_index', v_scan_elem->>'sentence_index', '')), '') ~ '^-?\d+$' then
            v_picked_idx := (coalesce(v_scan_elem->>'picked_sentence_index', v_scan_elem->>'sentence_index'))::int;
          end if;
          if nullif(trim(coalesce(v_scan_elem->>'reaction_sec', '')), '') ~ '^\d+(\.\d+)?$' then
            v_reaction_sec := (v_scan_elem->>'reaction_sec')::numeric;
          end if;
        elsif jsonb_typeof(p_scan_answers->v_idx) = 'number' then
          v_picked_idx := (p_scan_answers->>v_idx)::int;
        end if;
      elsif jsonb_typeof(coalesce(p_scan_answers, '{}'::jsonb)) = 'object' then
        v_scan_elem := coalesce(p_scan_answers->v_si_id, p_scan_answers->(v_idx::text));
        if jsonb_typeof(v_scan_elem) = 'number' then
          v_picked_idx := (v_scan_elem::text)::int;
        elsif jsonb_typeof(v_scan_elem) = 'object' then
          if nullif(trim(coalesce(v_scan_elem->>'picked_sentence_index', v_scan_elem->>'sentence_index', '')), '') ~ '^-?\d+$' then
            v_picked_idx := (coalesce(v_scan_elem->>'picked_sentence_index', v_scan_elem->>'sentence_index'))::int;
          end if;
          if nullif(trim(coalesce(v_scan_elem->>'reaction_sec', '')), '') ~ '^\d+(\.\d+)?$' then
            v_reaction_sec := (v_scan_elem->>'reaction_sec')::numeric;
          end if;
        end if;
      end if;

      v_target_idx := case
        when nullif(trim(coalesce(v_si->>'target_sentence_index', '')), '') ~ '^-?\d+$'
          then (v_si->>'target_sentence_index')::int
        else -1
      end;

      v_scan_ok := (v_picked_idx is not null and v_target_idx >= 0 and v_picked_idx = v_target_idx);
      if v_scan_ok then
        v_scan_correct := v_scan_correct + 1;
      end if;
      if v_reaction_sec is not null then
        v_scan_sum_sec := v_scan_sum_sec + greatest(0, v_reaction_sec);
        v_scan_timed_cnt := v_scan_timed_cnt + 1;
      end if;

      v_scan_review := v_scan_review || jsonb_build_object(
        'id', v_si_id,
        'prompt', v_si->>'prompt',
        'target_sentence_index', v_target_idx,
        'time_limit_seconds', coalesce((v_si->>'time_limit_seconds')::int, 20),
        'explanation', coalesce(v_si->>'explanation', ''),
        'picked_sentence_index', v_picked_idx,
        'is_correct', v_scan_ok
      );

      v_idx := v_idx + 1;
    end loop;
  end if;

  if v_scan_timed_cnt > 0 then
    v_final_scan_avg := round(v_scan_sum_sec / v_scan_timed_cnt::numeric, 2);
  else
    v_final_scan_avg := round(greatest(0, coalesce(p_scan_avg_seconds, 0)), 2);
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
  )
  values (
    v_task.id,
    v_student.id,
    v_context,
    p_pacer_max_wpm,
    p_reading_seconds,
    v_wpm,
    v_is_suspicious,
    v_comp_correct,
    v_comp_total,
    v_comp_pct,
    v_scan_correct,
    v_scan_total,
    v_final_scan_avg,
    greatest(0, coalesce(p_tab_switch_count, 0))
  )
  returning * into v_attempt;

  return to_jsonb(v_attempt) || jsonb_build_object(
    'task_title', v_task.title,
    'comprehension_review', v_comp_review,
    'scan_review', v_scan_review
  );
end;
$$;

revoke all on function public.submit_speed_reading_attempt(
  uuid, text, uuid, text, int, numeric, jsonb, jsonb, numeric, int, int, int
) from public;
grant execute on function public.submit_speed_reading_attempt(
  uuid, text, uuid, text, int, numeric, jsonb, jsonb, numeric, int, int, int
) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 8. Targeted Error Redo: Ẩn đáp án khi chưa completed & Chấm Server-Side chuẩn option_mapping
-- -----------------------------------------------------------------------------
create or replace function public.get_student_error_redo_tasks(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_tasks jsonb;
begin
  if p_student_id is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  select coalesce(jsonb_agg(
    (
      to_jsonb(t) || jsonb_build_object(
        'items', case
          when t.workflow_status = 'completed' then coalesce(t.items, '[]'::jsonb)
          else coalesce((
            select jsonb_agg(
              (
                item
                - 'correct_option'
                - 'accepted_answers'
                - 'explanation'
                - 'evidence_sentence'
                - 'audio_script'
              ) || case
                when jsonb_typeof(item->'non_target_blanks') = 'array' then
                  jsonb_build_object(
                    'non_target_blanks',
                    coalesce((
                      select jsonb_agg(nb - 'correct_option' order by nb_ord)
                      from jsonb_array_elements(item->'non_target_blanks') with ordinality as nb_t(nb, nb_ord)
                    ), '[]'::jsonb)
                  )
                else '{}'::jsonb
              end
              order by ord
            )
            from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as it_t(item, ord)
          ), '[]'::jsonb)
        end
      )
    )
    order by t.created_at desc
  ), '[]'::jsonb)
  into v_tasks
  from public.error_redo_tasks t
  where t.student_id = v_auth_student_id;

  return v_tasks;
end;
$$;

revoke all on function public.get_student_error_redo_tasks(uuid) from public;
grant execute on function public.get_student_error_redo_tasks(uuid) to anon, authenticated, service_role;

create or replace function public.submit_student_error_redo_task(
  p_task_id uuid,
  p_student_id uuid,
  p_answers jsonb,
  p_score_correct int default 0,
  p_score_total int default 0
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_task public.error_redo_tasks;
  v_now timestamptz := now();
  v_item jsonb;
  v_idx int := 0;
  v_item_key text;
  v_ans jsonb;
  v_map jsonb;
  v_map_total int;
  v_map_distinct int;
  v_disp text;
  v_selected_orig text;
  v_text_ans text;
  v_q_format text;
  v_is_ok boolean;
  v_real_correct int := 0;
  v_real_total int := 0;
  v_verified_answers jsonb := '{}'::jsonb;
  v_eb_id uuid;
  v_eb_row public.error_bank;
  v_cur_consec int;
  v_cur_status text;
  v_next_consec int;
  v_next_status text;
  v_mastered_ids text[] := '{}';
  v_upgraded_count int := 0;
  v_tag text;
  v_touched_tags text[] := '{}';
begin
  if p_student_id is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  select * into v_task
  from public.error_redo_tasks
  where id = p_task_id
    and student_id = v_auth_student_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy phiếu làm lại câu yếu thuộc tài khoản học sinh này.';
  end if;

  -- Chấm Server-Side từng item dựa trên v_task.items (BỎ QUA p_score_correct, p_score_total & is_correct từ client)
  if jsonb_typeof(coalesce(v_task.items, '[]'::jsonb)) = 'array' then
    for v_item in
      select value from jsonb_array_elements(coalesce(v_task.items, '[]'::jsonb))
    loop
      v_real_total := v_real_total + 1;
      v_item_key := coalesce(
        nullif(trim(v_item->>'error_bank_id'), ''),
        nullif(trim(v_item->>'question_id'), ''),
        'item-' || v_idx::text
      );

      v_ans := coalesce(
        p_answers->v_item_key,
        case when nullif(trim(v_item->>'error_bank_id'), '') is not null then p_answers->(v_item->>'error_bank_id') else null end,
        case when nullif(trim(v_item->>'question_id'), '') is not null then p_answers->(v_item->>'question_id') else null end,
        '{}'::jsonb
      );

      v_disp := upper(trim(coalesce(v_ans->>'selected_display_letter', '')));
      v_map := coalesce(v_ans->'option_mapping', v_ans->'display_to_original');
      v_selected_orig := '';

      if v_map is not null and jsonb_typeof(v_map) = 'object' and v_disp <> '' and (v_map ? v_disp) then
        -- Kiểm tra option_mapping là song ánh 1-1 hợp lệ (chống giả mạo nhiều chữ cái trỏ vào 1 đáp án đúng)
        select count(*)::int, count(distinct upper(trim(value)))::int
        into v_map_total, v_map_distinct
        from jsonb_each_text(v_map);

        if v_map_total > 0 and v_map_total = v_map_distinct then
          v_selected_orig := upper(trim(coalesce(v_map->>v_disp, '')));
        end if;
      else
        v_selected_orig := upper(trim(coalesce(
          nullif(v_ans->>'selected_display_letter', ''),
          nullif(v_ans->>'selected_original_key', ''),
          nullif(v_ans->>'selected_option', ''),
          ''
        )));
      end if;

      v_text_ans := nullif(trim(coalesce(v_ans->>'text_answer', '')), '');
      v_q_format := coalesce(v_item->>'question_format', 'mcq_single');

      if v_q_format in ('gap_fill', 'short_answer') then
        v_is_ok := public.grade_text_answer(
          coalesce(v_text_ans, v_selected_orig),
          coalesce(v_item->'accepted_answers', '[]'::jsonb),
          v_item->>'correct_option'
        );
      else
        v_is_ok := (
          v_selected_orig <> ''
          and upper(trim(coalesce(v_item->>'correct_option', ''))) <> ''
          and v_selected_orig = upper(trim(coalesce(v_item->>'correct_option', '')))
        );
      end if;

      if v_is_ok then
        v_real_correct := v_real_correct + 1;
      end if;

      v_verified_answers := v_verified_answers || jsonb_build_object(
        v_item_key,
        jsonb_strip_nulls(jsonb_build_object(
          'error_bank_id', v_item->'error_bank_id',
          'question_id', v_item->'question_id',
          'selected_display_letter', nullif(v_disp, ''),
          'selected_original_key', nullif(v_selected_orig, ''),
          'text_answer', v_text_ans,
          'evidence_quote', nullif(trim(coalesce(v_ans->>'evidence_quote', '')), ''),
          'display_to_original', coalesce(v_ans->'display_to_original', v_ans->'option_mapping'),
          'option_mapping', coalesce(v_ans->'option_mapping', v_ans->'display_to_original'),
          'shuffled_entries', v_ans->'shuffled_entries',
          'is_correct', v_is_ok
        ))
      );

      begin
        v_eb_id := nullif(trim(coalesce(v_item->>'error_bank_id', '')), '')::uuid;
      exception when others then
        v_eb_id := null;
      end;

      if v_eb_id is not null then
        select *
        into v_eb_row
        from public.error_bank
        where id = v_eb_id
          and student_id = v_auth_student_id;

        if found then
          v_cur_consec := coalesce(v_eb_row.consecutive_correct_count, 0);
          v_cur_status := coalesce(v_eb_row.status, 'new');

          if v_is_ok then
            v_next_consec := v_cur_consec + 1;
            v_next_status := case
              when v_cur_status = 'mastered' then 'mastered'
              when v_next_consec >= 2 then 'resolved'
              else 'reviewing'
            end;

            update public.error_bank
            set
              consecutive_correct_count = v_next_consec,
              self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
              review_pass_count = coalesce(review_pass_count, 0) + 1,
              resolved_at = case
                when v_next_status in ('resolved', 'mastered') then coalesce(resolved_at, v_now)
                else resolved_at
              end,
              status = v_next_status,
              updated_at = v_now
            where id = v_eb_id
              and student_id = v_auth_student_id;

            v_upgraded_count := v_upgraded_count + 1;
            if v_next_status in ('resolved', 'mastered') then
              v_mastered_ids := array_append(v_mastered_ids, v_eb_id::text);
            end if;
          else
            update public.error_bank
            set
              consecutive_correct_count = 0,
              status = case when status in ('mastered', 'resolved') then 'relapsed' else status end,
              updated_at = v_now
            where id = v_eb_id
              and student_id = v_auth_student_id;
          end if;

          if v_eb_row.primary_tag is not null and not (v_eb_row.primary_tag = any(v_touched_tags)) then
            v_touched_tags := array_append(v_touched_tags, v_eb_row.primary_tag);
          end if;
          if v_eb_row.error_tags is not null then
            foreach v_tag in array v_eb_row.error_tags
            loop
              if v_tag not like 'beh_%' and not (v_tag = any(v_touched_tags)) then
                v_touched_tags := array_append(v_touched_tags, v_tag);
              end if;
            end loop;
          end if;
        end if;
      end if;

      v_idx := v_idx + 1;
    end loop;
  end if;

  update public.error_redo_tasks
  set
    student_answers = v_verified_answers,
    score_correct = v_real_correct,
    score_total = v_real_total,
    workflow_status = 'completed',
    completed_at = coalesce(completed_at, v_now),
    updated_at = v_now
  where id = p_task_id
    and student_id = v_auth_student_id
  returning * into v_task;

  foreach v_tag in array v_touched_tags
  loop
    perform public.recompute_student_tag_mastery(v_auth_student_id, v_tag);
  end loop;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'items', coalesce(v_task.items, '[]'::jsonb),
    'upgraded_count', v_upgraded_count,
    'mastered_error_bank_ids', to_jsonb(v_mastered_ids)
  );
end;
$$;

revoke all on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int) from public;
grant execute on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9. Khóa gian lận Error Bank 3 tầng: record_error_review_attempt chấm trên Server
-- -----------------------------------------------------------------------------
create or replace function public.record_error_review_attempt(
  p_error_bank_id uuid,
  p_selected_option text default null,
  p_verified_reason boolean default false,
  p_is_lucky_guess boolean default false,
  p_pin text default null,
  p_is_correct boolean default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_err public.error_bank;
  v_auth_student_id uuid;
  v_updated public.error_bank;
  v_now timestamptz := now();
  v_tag text;
  v_clean_selected text;
  v_real_is_correct boolean := false;
begin
  if p_error_bank_id is null then
    raise exception 'Thiếu error_bank_id.';
  end if;

  select * into v_err
  from public.error_bank
  where id = p_error_bank_id
  limit 1;

  if v_err.id is null then
    raise exception 'Không tìm thấy câu yếu thuộc tài khoản của em.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    v_err.student_id,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_auth_student_id is null or v_auth_student_id <> v_err.student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không có quyền cập nhật câu yếu của học sinh khác.';
  end if;

  -- RÀO CHẮN SERVER: Nếu chưa qua khóa 24 giờ thì từ chối nâng trạng thái
  if v_err.unlock_review_at is not null and v_now < v_err.unlock_review_at then
    return jsonb_build_object(
      'id', v_err.id,
      'error_id', v_err.id,
      'locked', true,
      'unlock_review_at', v_err.unlock_review_at,
      'status', v_err.status,
      'resolved_at', v_err.resolved_at,
      'review_pass_count', coalesce(v_err.review_pass_count, 0),
      'last_review_verified_reason', coalesce(v_err.last_review_verified_reason, false),
      'message', 'Câu này đang trong thời gian giãn cách 24 giờ để tránh học vẹt.'
    );
  end if;

  -- Đối chiếu trực tiếp p_selected_option với error_bank.correct_option trên Server (BỎ QUA p_is_correct)
  v_clean_selected := upper(trim(coalesce(p_selected_option, '')));
  v_real_is_correct := (
    v_clean_selected <> ''
    and upper(trim(coalesce(v_err.correct_option, ''))) <> ''
    and v_clean_selected = upper(trim(v_err.correct_option))
  );

  if v_real_is_correct
     and coalesce(p_verified_reason, false)
     and not coalesce(p_is_lucky_guess, false) then
    update public.error_bank
    set
      status = case when status = 'mastered' then 'mastered' else 'resolved' end,
      resolved_at = coalesce(resolved_at, v_now),
      review_pass_count = coalesce(review_pass_count, 0) + 1,
      self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
      consecutive_correct_count = coalesce(consecutive_correct_count, 0) + 1,
      last_selected_option = v_clean_selected,
      last_review_verified_reason = true,
      last_is_lucky_guess = false,
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  elsif v_real_is_correct then
    update public.error_bank
    set
      status = case when status in ('mastered', 'resolved') then status else 'reviewing' end,
      last_selected_option = v_clean_selected,
      last_review_verified_reason = false,
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  else
    update public.error_bank
    set
      status = case when status in ('mastered', 'resolved') then 'relapsed' else 'reviewing' end,
      wrong_count = coalesce(wrong_count, 1) + 1,
      consecutive_correct_count = 0,
      last_selected_option = coalesce(nullif(v_clean_selected, ''), last_selected_option),
      last_review_verified_reason = false,
      unlock_review_at = v_now + interval '24 hours',
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  end if;

  if v_updated.primary_tag is not null then
    perform public.recompute_student_tag_mastery(v_auth_student_id, v_updated.primary_tag);
  end if;
  if v_updated.error_tags is not null then
    foreach v_tag in array v_updated.error_tags
    loop
      if v_tag <> coalesce(v_updated.primary_tag, '') and v_tag not like 'beh_%' then
        perform public.recompute_student_tag_mastery(v_auth_student_id, v_tag);
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'error_id', v_updated.id,
    'locked', false,
    'is_correct', v_real_is_correct,
    'unlock_review_at', v_updated.unlock_review_at,
    'status', v_updated.status,
    'resolved_at', v_updated.resolved_at,
    'review_pass_count', coalesce(v_updated.review_pass_count, 0),
    'consecutive_correct_count', coalesce(v_updated.consecutive_correct_count, 0),
    'last_review_verified_reason', coalesce(v_updated.last_review_verified_reason, false)
  );
end;
$$;

revoke all on function public.record_error_review_attempt(uuid, text, boolean, boolean, text, boolean) from public;
grant execute on function public.record_error_review_attempt(uuid, text, boolean, boolean, text, boolean) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 10. Khép kín Extensive Reading: get_student_reading_books, get_reading_book_detail,
--     save_student_reading_section (không cần quyền anon trên reading_activities)
-- -----------------------------------------------------------------------------
create or replace function public.get_student_reading_books(
  p_pin text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_result jsonb;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select coalesce(jsonb_agg(book_item order by created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.created_at,
      jsonb_build_object(
        'book', jsonb_build_object(
          'id', b.id,
          'title', b.title,
          'level', b.level,
          'description', b.description,
          'cover_url', b.cover_url,
          'status', b.status,
          'show_answers_after_submit', coalesce(b.show_answers_after_submit, true),
          'assigned_student_ids', coalesce(b.assigned_student_ids, '[]'::jsonb),
          'created_at', b.created_at
        ),
        'total_sections', (
          select count(*)::int from public.reading_sections rs where rs.book_id = b.id
        ),
        'completed_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status in ('submitted', 'reviewed')
        ),
        'reviewed_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status = 'reviewed'
        ),
        'in_progress_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status = 'in_progress'
        ),
        'section_progress', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'section_id', rsub.section_id,
              'status', rsub.status,
              'auto_score', coalesce(rsub.auto_score, 0),
              'auto_total', coalesce(rsub.auto_total, 0),
              'time_spent_seconds', coalesce(rsub.time_spent_seconds, 0),
              'submitted_at', rsub.submitted_at,
              'reviewed_at', rsub.reviewed_at
            )
          )
          from public.reading_submissions rsub
          where rsub.book_id = b.id and rsub.student_id = v_student.id
        ), '[]'::jsonb)
      ) as book_item
    from public.reading_books b
    where b.status = 'published'
      and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
      and (
        coalesce(v_student.is_test_student, false) = true
        or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
        or exists (
          select 1 from public.reading_submissions rsub
          where rsub.book_id = b.id and rsub.student_id = v_student.id
        )
      )
  ) sub_books;

  return v_result;
end;
$$;

revoke all on function public.get_student_reading_books(text) from public;
grant execute on function public.get_student_reading_books(text) to anon, authenticated, service_role;

create or replace function public.get_reading_book_detail(
  p_pin text default null,
  p_book_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_book record;
  v_sections jsonb;
  v_activities jsonb;
  v_submissions jsonb;
begin
  if p_book_id is null then
    raise exception 'Thiếu book_id.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_book
  from public.reading_books b
  where b.id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      coalesce(v_student.is_test_student, false) = true
      or jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
      or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      or exists (
        select 1 from public.reading_submissions rsub
        where rsub.book_id = b.id and rsub.student_id = v_student.id
      )
    )
  limit 1;

  if v_book is null then
    raise exception 'Không tìm thấy cuốn sách hoặc sách chưa được mở cho bạn.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'book_id', s.book_id,
      'category', s.category,
      'title', s.title,
      'sort_order', s.sort_order,
      'is_unlocked', s.is_unlocked
    ) order by s.sort_order asc
  ), '[]'::jsonb)
  into v_sections
  from public.reading_sections s
  where s.book_id = v_book.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'section_id', a.section_id,
      'sort_order', a.sort_order,
      'title', a.title,
      'instruction', a.instruction,
      'activity_type', a.activity_type,
      'grading_mode', a.grading_mode,
      'payload', a.payload,
      'has_answer_key', (a.answer_key is not null),
      'answer_key', case
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_student.id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then a.answer_key
        else null
      end
    ) order by s.sort_order asc, a.sort_order asc
  ), '[]'::jsonb)
  into v_activities
  from public.reading_activities a
  join public.reading_sections s on s.id = a.section_id
  where s.book_id = v_book.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', sub.id,
      'student_id', sub.student_id,
      'book_id', sub.book_id,
      'section_id', sub.section_id,
      'answers', coalesce(sub.answers, '{}'::jsonb),
      'auto_score', coalesce(sub.auto_score, 0),
      'auto_total', coalesce(sub.auto_total, 0),
      'status', sub.status,
      'time_spent_seconds', coalesce(sub.time_spent_seconds, 0),
      'teacher_feedback', sub.teacher_feedback,
      'teacher_item_notes', coalesce(sub.teacher_item_notes, '{}'::jsonb),
      'submitted_at', sub.submitted_at,
      'reviewed_at', sub.reviewed_at,
      'updated_at', sub.updated_at
    )
  ), '[]'::jsonb)
  into v_submissions
  from public.reading_submissions sub
  where sub.book_id = v_book.id and sub.student_id = v_student.id;

  return jsonb_build_object(
    'book', jsonb_build_object(
      'id', v_book.id,
      'title', v_book.title,
      'level', v_book.level,
      'description', v_book.description,
      'cover_url', v_book.cover_url,
      'status', v_book.status,
      'show_answers_after_submit', coalesce(v_book.show_answers_after_submit, true),
      'assigned_student_ids', coalesce(v_book.assigned_student_ids, '[]'::jsonb),
      'created_at', v_book.created_at
    ),
    'sections', v_sections,
    'activities', v_activities,
    'submissions', v_submissions
  );
end;
$$;

revoke all on function public.get_reading_book_detail(text, uuid) from public;
grant execute on function public.get_reading_book_detail(text, uuid) to anon, authenticated, service_role;

create or replace function public.save_student_reading_section(
  p_pin text default null,
  p_book_id uuid default null,
  p_section_id uuid default null,
  p_answers jsonb default '{}'::jsonb,
  p_status text default 'in_progress',
  p_time_spent_seconds int default 0
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_section record;
  v_act record;
  v_student_ans jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_hits int;
  v_misses int;
  v_idx int;
  v_len int;
  v_kv record;
  v_saved public.reading_submissions;
begin
  if p_book_id is null or p_section_id is null then
    raise exception 'Thiếu book_id hoặc section_id.';
  end if;

  if p_status not in ('in_progress', 'submitted') then
    raise exception 'Trạng thái lưu bài không hợp lệ.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select s.* into v_section
  from public.reading_sections s
  join public.reading_books b on b.id = s.book_id
  where s.id = p_section_id
    and s.book_id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
  limit 1;

  if v_section is null then
    raise exception 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.';
  end if;

  if not coalesce(v_section.is_unlocked, true) then
    raise exception 'Mục bài tập này hiện đang khóa bởi giáo viên.';
  end if;

  for v_act in
    select id, activity_type, grading_mode, answer_key
    from public.reading_activities
    where section_id = p_section_id
      and grading_mode = 'auto'
      and answer_key is not null
  loop
    v_student_ans := coalesce(p_answers -> (v_act.id::text), 'null'::jsonb);

    if v_act.activity_type in ('multi_select', 'text_highlight')
       and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        select count(*)::int into v_hits
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        select count(*)::int into v_misses
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where not exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        v_auto_score := v_auto_score + greatest(0, v_hits - v_misses);
      end if;

    elsif v_act.activity_type = 'ordering'
          and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        for v_idx in 0 .. (v_len - 1) loop
          if coalesce(v_student_ans ->> v_idx, '') = coalesce(v_act.answer_key ->> v_idx, '__none__') then
            v_auto_score := v_auto_score + 1;
          end if;
        end loop;
      end if;

    elsif v_act.activity_type = 'true_false'
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' and (v_student_ans -> v_kv.key) = v_kv.value then
          v_auto_score := v_auto_score + 1;
        end if;
      end loop;

    elsif v_act.activity_type in ('fill_word_bank', 'matching', 'inline_choice')
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each_text(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object'
           and lower(trim(coalesce(v_student_ans ->> v_kv.key, ''))) = lower(trim(coalesce(v_kv.value, '__none__'))) then
          v_auto_score := v_auto_score + 1;
        end if;
      end loop;
    end if;
  end loop;

  insert into public.reading_submissions (
    student_id,
    book_id,
    section_id,
    answers,
    auto_score,
    auto_total,
    status,
    time_spent_seconds,
    submitted_at,
    updated_at
  )
  values (
    v_student.id,
    p_book_id,
    p_section_id,
    coalesce(p_answers, '{}'::jsonb),
    v_auto_score,
    v_auto_total,
    p_status,
    greatest(0, coalesce(p_time_spent_seconds, 0)),
    case when p_status = 'submitted' then now() else null end,
    now()
  )
  on conflict (student_id, section_id)
  do update set
    answers = excluded.answers,
    auto_score = excluded.auto_score,
    auto_total = excluded.auto_total,
    status = case
      when public.reading_submissions.status = 'reviewed' and excluded.status = 'in_progress'
        then 'in_progress'
      else excluded.status
    end,
    time_spent_seconds = greatest(
      coalesce(public.reading_submissions.time_spent_seconds, 0),
      excluded.time_spent_seconds
    ),
    submitted_at = case
      when excluded.status = 'submitted' then now()
      else public.reading_submissions.submitted_at
    end,
    updated_at = now()
  returning * into v_saved;

  return jsonb_build_object(
    'submission', jsonb_build_object(
      'id', v_saved.id,
      'student_id', v_saved.student_id,
      'book_id', v_saved.book_id,
      'section_id', v_saved.section_id,
      'answers', coalesce(v_saved.answers, '{}'::jsonb),
      'auto_score', coalesce(v_saved.auto_score, 0),
      'auto_total', coalesce(v_saved.auto_total, 0),
      'status', v_saved.status,
      'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
      'teacher_feedback', v_saved.teacher_feedback,
      'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
      'submitted_at', v_saved.submitted_at,
      'reviewed_at', v_saved.reviewed_at,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

revoke all on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int) from public;
grant execute on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
