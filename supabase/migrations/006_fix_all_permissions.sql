-- =============================================================================
-- Migration 006: Fix All Database Permissions (GRANT, RLS, DEFAULT auth.uid(), RPC)
-- 100% NON-DESTRUCTIVE, IDEMPOTENT & STAGE-AGNOSTIC
-- An toàn dù Supabase hiện tại mới chạy tới Giai đoạn 1, 2, 3, 4 hay 5.
-- Tuyệt đối không truy vấn trực tiếp bảng auth.users trong Policy/Function.
-- =============================================================================

-- 1. Cấp quyền dùng schema public & toàn bộ sequences (tránh lỗi permission denied on sequence)
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- 2. Đảm bảo toàn bộ các bảng lõi & bảng mới đều được cấp GRANT cho authenticated & service_role
do $$
declare
  v_table text;
  v_tables text[] := array[
    'students',
    'score_checkpoints',
    'assignment_folders',
    'assignments',
    'questions',
    'submissions',
    'submission_answers',
    'error_bank',
    'vocab_cards',
    'vocab_library',
    'vocab_game_sessions',
    'reading_books',
    'reading_sections',
    'reading_activities',
    'reading_submissions',
    'classes',
    'class_members',
    'speed_reading_tasks',
    'speed_reading_attempts',
    'writing_error_tags',
    'writing_comment_bank',
    'writing_tasks',
    'writing_submissions',
    'speaking_tasks',
    'speaking_submissions'
  ];
begin
  foreach v_table in array v_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format(
        'grant select, insert, update, delete on table public.%I to authenticated, service_role',
        v_table
      );
    end if;
  end loop;
end $$;

-- 3. Đặt DEFAULT auth.uid() cho mọi bảng có cột teacher_id (để INSERT từ Teacher luôn hợp lệ)
do $$
declare
  v_table text;
  v_teacher_owned_tables text[] := array[
    'students',
    'assignment_folders',
    'assignments',
    'error_bank',
    'vocab_cards',
    'classes',
    'speed_reading_tasks',
    'writing_error_tags',
    'writing_comment_bank',
    'writing_tasks',
    'speaking_tasks'
  ];
begin
  foreach v_table in array v_teacher_owned_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null
       and exists (
         select 1
         from information_schema.columns c
         where c.table_schema = 'public'
           and c.table_name = v_table
           and c.column_name = 'teacher_id'
       ) then
      execute format(
        'alter table public.%I alter column teacher_id set default auth.uid()',
        v_table
      );
    end if;
  end loop;
end $$;

-- 4. Chuẩn hóa RLS Policy (USING + WITH CHECK dùng auth.uid(), TO authenticated) cho toàn bộ bảng Stage 1 -> Stage 5

-- 4.1 classes
do $$
begin
  if to_regclass('public.classes') is not null then
    alter table public.classes enable row level security;
    drop policy if exists classes_teacher_all on public.classes;
    drop policy if exists "Teacher manages own classes" on public.classes;
    create policy classes_teacher_all
      on public.classes for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;

-- 4.2 class_members
do $$
begin
  if to_regclass('public.class_members') is not null then
    alter table public.class_members enable row level security;
    drop policy if exists class_members_teacher_all on public.class_members;
    drop policy if exists "Teacher manages own class_members" on public.class_members;
    create policy class_members_teacher_all
      on public.class_members for all
      to authenticated
      using (
        exists (
          select 1 from public.classes c
          where c.id = class_members.class_id
            and c.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.classes c
          where c.id = class_members.class_id
            and c.teacher_id = auth.uid()
        )
      );
  end if;
end $$;

-- 4.3 speed_reading_tasks
do $$
begin
  if to_regclass('public.speed_reading_tasks') is not null then
    alter table public.speed_reading_tasks enable row level security;
    drop policy if exists speed_reading_tasks_teacher_all on public.speed_reading_tasks;
    drop policy if exists "Teacher manages own speed_reading_tasks" on public.speed_reading_tasks;
    create policy speed_reading_tasks_teacher_all
      on public.speed_reading_tasks for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;

-- 4.4 speed_reading_attempts
do $$
begin
  if to_regclass('public.speed_reading_attempts') is not null then
    alter table public.speed_reading_attempts enable row level security;
    drop policy if exists speed_reading_attempts_teacher_all on public.speed_reading_attempts;
    drop policy if exists "Teacher manages own speed_reading_attempts" on public.speed_reading_attempts;
    create policy speed_reading_attempts_teacher_all
      on public.speed_reading_attempts for all
      to authenticated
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
  end if;
end $$;

-- 4.5 writing_error_tags
do $$
begin
  if to_regclass('public.writing_error_tags') is not null then
    alter table public.writing_error_tags enable row level security;
    drop policy if exists writing_error_tags_teacher_all on public.writing_error_tags;
    drop policy if exists "Teacher manages own writing_error_tags" on public.writing_error_tags;
    create policy writing_error_tags_teacher_all
      on public.writing_error_tags for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;

-- 4.6 writing_comment_bank
do $$
begin
  if to_regclass('public.writing_comment_bank') is not null then
    alter table public.writing_comment_bank enable row level security;
    drop policy if exists writing_comment_bank_teacher_all on public.writing_comment_bank;
    drop policy if exists "Teacher manages own writing_comment_bank" on public.writing_comment_bank;
    create policy writing_comment_bank_teacher_all
      on public.writing_comment_bank for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;

-- 4.7 writing_tasks
do $$
begin
  if to_regclass('public.writing_tasks') is not null then
    alter table public.writing_tasks enable row level security;
    drop policy if exists writing_tasks_teacher_all on public.writing_tasks;
    drop policy if exists "Teacher manages own writing_tasks" on public.writing_tasks;
    create policy writing_tasks_teacher_all
      on public.writing_tasks for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;

-- 4.8 writing_submissions
do $$
begin
  if to_regclass('public.writing_submissions') is not null then
    alter table public.writing_submissions enable row level security;
    drop policy if exists writing_submissions_teacher_all on public.writing_submissions;
    drop policy if exists "Teacher manages own writing_submissions" on public.writing_submissions;
    create policy writing_submissions_teacher_all
      on public.writing_submissions for all
      to authenticated
      using (
        exists (
          select 1 from public.students s
          where s.id = writing_submissions.student_id
            and s.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = writing_submissions.student_id
            and s.teacher_id = auth.uid()
        )
      );
  end if;
end $$;

-- 4.9 speaking_tasks
do $$
begin
  if to_regclass('public.speaking_tasks') is not null then
    alter table public.speaking_tasks enable row level security;
    drop policy if exists speaking_tasks_teacher_all on public.speaking_tasks;
    drop policy if exists "Teacher manages own speaking_tasks" on public.speaking_tasks;
    create policy speaking_tasks_teacher_all
      on public.speaking_tasks for all
      to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;

-- 4.10 speaking_submissions
do $$
begin
  if to_regclass('public.speaking_submissions') is not null then
    alter table public.speaking_submissions enable row level security;
    drop policy if exists speaking_submissions_teacher_all on public.speaking_submissions;
    drop policy if exists "Teacher manages own speaking_submissions" on public.speaking_submissions;
    create policy speaking_submissions_teacher_all
      on public.speaking_submissions for all
      to authenticated
      using (
        exists (
          select 1 from public.speaking_tasks t
          where t.id = speaking_submissions.task_id
            and t.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.speaking_tasks t
          where t.id = speaking_submissions.task_id
            and t.teacher_id = auth.uid()
        )
      );
  end if;
end $$;

-- 5. Chuẩn hóa SECURITY DEFINER + SET search_path = public + GRANT EXECUTE cho mọi RPC & Helper
do $$
declare
  v_sig text;
  v_public_rpcs text[] := array[
    'public.login_student_hub(text)',
    'public.start_student_exam(text, text)',
    'public.submit_student_exam(text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb)',
    'public.get_student_speed_reading_hub(text)',
    'public.submit_speed_reading_attempt(text, uuid, text, integer, numeric, integer, integer, integer, integer, numeric, integer)',
    'public.get_student_writing_hub(text)',
    'public.get_student_writing_task_detail(text, uuid)',
    'public.submit_student_writing_draft1(text, uuid, text, integer, jsonb, jsonb)',
    'public.submit_student_writing_rewrite(text, uuid, text, integer, jsonb, jsonb)',
    'public.get_student_speaking_hub(text)',
    'public.get_student_speaking_task_detail(text, uuid)',
    'public.submit_student_speaking_link(text, uuid, text, text, numeric, text, text)'
  ];
  v_teacher_rpcs text[] := array[
    'public.start_teacher_preview(text)',
    'public.get_teacher_speed_reading_preview(uuid)',
    'public.get_teacher_writing_hub_preview(uuid)',
    'public.get_teacher_speaking_hub_preview(uuid)',
    'public.seed_default_writing_error_tags(uuid)',
    'public.reset_demo_student_history(uuid)'
  ];
  v_helpers text[] := array[
    'public.expand_ielts_variants(text)',
    'public.grade_text_answer(text, jsonb, text)',
    'public.compute_ielts_band(integer, integer, text)'
  ];
begin
  foreach v_sig in array v_public_rpcs
  loop
    if to_regprocedure(v_sig) is not null then
      execute format('alter function %s security definer set search_path = public', v_sig);
      execute format('grant execute on function %s to anon, authenticated, service_role', v_sig);
    end if;
  end loop;

  foreach v_sig in array v_teacher_rpcs
  loop
    if to_regprocedure(v_sig) is not null then
      execute format('alter function %s security definer set search_path = public', v_sig);
      execute format('grant execute on function %s to authenticated, service_role', v_sig);
    end if;
  end loop;

  foreach v_sig in array v_helpers
  loop
    if to_regprocedure(v_sig) is not null then
      execute format('alter function %s set search_path = public', v_sig);
      execute format('grant execute on function %s to anon, authenticated, service_role', v_sig);
    end if;
  end loop;
end $$;

-- 6. Làm mới PostgREST schema cache để áp dụng quyền mới ngay lập tức
notify pgrst, 'reload schema';
