-- ============================================================================
-- Migration 032: Lưu Timed Reading WPM trong RPC save_student_reading_section
-- Idempotent 100% — Chạy sau Migration 031 trong Supabase SQL Editor.
-- ============================================================================

-- 1) Bảo đảm cột reading_duration_seconds & reading_wpm tồn tại ngay cả khi chạy độc lập
alter table public.reading_submissions
  add column if not exists reading_duration_seconds int not null default 0;

alter table public.reading_submissions
  add column if not exists reading_wpm int not null default 0;

-- 2) Dọn toàn bộ overload cũ của save_student_reading_section (chống PGRST203)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'save_student_reading_section'
  loop
    execute format('drop function if exists public.save_student_reading_section(%s) cascade;', v_proc.args);
  end loop;
end $$;

-- 3) Tạo mới save_student_reading_section với hỗ trợ Timed Reading WPM
create or replace function public.save_student_reading_section(
  p_pin text default null,
  p_book_id uuid default null,
  p_section_id uuid default null,
  p_answers jsonb default '{}'::jsonb,
  p_status text default 'in_progress',
  p_time_spent_seconds int default 0,
  p_reading_duration_seconds int default null,
  p_reading_wpm int default null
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
  v_eval jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_has_manual boolean := false;
  v_next_grading_status text := 'auto_graded';
  v_reading_duration int := 0;
  v_reading_wpm int := 0;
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

  v_eval := public._compute_reading_section_evaluation(
    p_section_id,
    coalesce(p_answers, '{}'::jsonb)
  );
  v_auto_score := coalesce((v_eval ->> 'auto_score')::int, 0);
  v_auto_total := coalesce((v_eval ->> 'auto_total')::int, 0);
  v_has_manual := coalesce((v_eval ->> 'has_manual')::boolean, false);

  v_next_grading_status := case
    when v_has_manual then 'pending_review'
    else 'auto_graded'
  end;

  v_reading_duration := greatest(0, coalesce(p_reading_duration_seconds, 0));
  if coalesce(v_section.word_count, 0) > 0 and v_reading_duration >= 5 then
    v_reading_wpm := least(
      1200,
      greatest(1, round((v_section.word_count::numeric / v_reading_duration::numeric) * 60)::int)
    );
  else
    v_reading_wpm := least(1200, greatest(0, coalesce(p_reading_wpm, 0)));
  end if;

  insert into public.reading_submissions (
    student_id,
    book_id,
    section_id,
    answers,
    auto_score,
    auto_total,
    status,
    grading_status,
    time_spent_seconds,
    reading_duration_seconds,
    reading_wpm,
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
    v_next_grading_status,
    greatest(0, coalesce(p_time_spent_seconds, 0)),
    v_reading_duration,
    v_reading_wpm,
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
    grading_status = case
      when excluded.status = 'submitted' then excluded.grading_status
      else public.reading_submissions.grading_status
    end,
    time_spent_seconds = greatest(
      coalesce(public.reading_submissions.time_spent_seconds, 0),
      excluded.time_spent_seconds
    ),
    reading_duration_seconds = case
      when excluded.reading_duration_seconds > 0 then excluded.reading_duration_seconds
      else coalesce(public.reading_submissions.reading_duration_seconds, 0)
    end,
    reading_wpm = case
      when excluded.reading_duration_seconds > 0 and excluded.reading_wpm > 0 then excluded.reading_wpm
      when excluded.reading_wpm > 0 and coalesce(public.reading_submissions.reading_wpm, 0) = 0 then excluded.reading_wpm
      else coalesce(public.reading_submissions.reading_wpm, 0)
    end,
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
      'grading_status', coalesce(v_saved.grading_status, 'auto_graded'),
      'manual_evaluations', coalesce(v_saved.manual_evaluations, '{}'::jsonb),
      'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
      'reading_duration_seconds', coalesce(v_saved.reading_duration_seconds, 0),
      'reading_wpm', coalesce(v_saved.reading_wpm, 0),
      'teacher_feedback', v_saved.teacher_feedback,
      'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
      'submitted_at', v_saved.submitted_at,
      'reviewed_at', v_saved.reviewed_at,
      'teacher_reviewed_at', v_saved.teacher_reviewed_at,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

revoke all on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int, int, int) from public;
grant execute on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int, int, int) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
