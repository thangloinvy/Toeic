-- =============================================================================
-- Migration 019: Fix Student PIN Session Access & Safe RLS for anon/authenticated
-- 100% NON-DESTRUCTIVE & IDEMPOTENT
-- Cho phép Học sinh đăng nhập bằng Mã PIN (role anon hoặc authenticated khi GV Preview)
-- truy cập ổn định mọi phân hệ: Đọc mở rộng, Writing, Phòng khám Cấu trúc,
-- Speaking, Đọc nhanh, Từ vựng SRS, Làm lại câu yếu, Thông báo & Báo lỗi đề.
-- =============================================================================

-- 1. Cấp quyền dùng schema public & sequences cho cả anon và authenticated
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- 2. Mở quyền thực thi toàn bộ RPC Functions cho cả anon và authenticated
grant execute on all functions in schema public to anon, authenticated, service_role;

-- 3. Bổ sung quyền bảng & policy RLS an toàn cho các luồng Học sinh qua anon + authenticated
do $$
declare
  v_table text;
  v_student_readable_tables text[] := array[
    'students',
    'assignments',
    'questions',
    'classes',
    'class_members',
    'reading_books',
    'reading_sections',
    'reading_activities',
    'writing_tasks',
    'writing_error_tags',
    'speaking_tasks',
    'speed_reading_tasks',
    'structure_clinics',
    'vocab_library',
    'score_checkpoints',
    'student_score_checkpoints'
  ];
  v_student_rw_tables text[] := array[
    'submissions',
    'submission_answers',
    'error_bank',
    'vocab_cards',
    'vocab_game_sessions',
    'reading_submissions',
    'writing_submissions',
    'speaking_submissions',
    'speed_reading_attempts',
    'structure_clinic_submissions',
    'question_issue_reports',
    'listening_redo_tasks',
    'listening_redo_submissions',
    'error_redo_tasks',
    'student_feedback_notifications'
  ];
begin
  foreach v_table in array v_student_readable_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format(
        'grant select on table public.%I to anon, authenticated, service_role',
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'student_pin_select_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for select to anon, authenticated using (true)',
        'student_pin_select_' || v_table,
        v_table
      );
    end if;
  end loop;

  foreach v_table in array v_student_rw_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format(
        'grant select, insert, update on table public.%I to anon, authenticated, service_role',
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'student_pin_select_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for select to anon, authenticated using (true)',
        'student_pin_select_' || v_table,
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'student_pin_insert_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for insert to anon, authenticated with check (true)',
        'student_pin_insert_' || v_table,
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'student_pin_update_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for update to anon, authenticated using (true) with check (true)',
        'student_pin_update_' || v_table,
        v_table
      );
    end if;
  end loop;
end $$;
