-- 079: Separate temporary draft save (`grading_status = 'pending_review'`) from publishing
-- (`status = 'reviewed'`, `reviewed_at`, `teacher_reviewed_at`) in teacher_grade_reading_submission.
-- Keeps the exact 6-parameter RPC signature so generated types remain compatible.

create or replace function public.teacher_grade_reading_submission(
  p_submission_id uuid,
  p_teacher_feedback text default null,
  p_teacher_item_notes jsonb default '{}'::jsonb,
  p_manual_evaluations jsonb default '{}'::jsonb,
  p_grading_status text default 'teacher_graded',
  p_redo_required boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_saved public.reading_submissions;
  v_safe_grading_status text;
  v_is_draft boolean;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED: Chỉ giáo viên mới có quyền chấm bài Đọc mở rộng.';
  end if;

  if p_submission_id is null then
    raise exception 'Thiếu submission_id.';
  end if;

  select rsub.*, b.teacher_id as book_teacher_id
  into v_sub
  from public.reading_submissions rsub
  join public.reading_books b on b.id = rsub.book_id
  where rsub.id = p_submission_id
    and (b.teacher_id is null or b.teacher_id = v_uid)
  limit 1;

  if v_sub is null then
    raise exception 'FORBIDDEN: Không tìm thấy bài nộp hoặc bạn không có quyền chấm bài này.';
  end if;

  v_safe_grading_status := case
    when p_grading_status in ('auto_graded', 'pending_review', 'teacher_graded')
      then p_grading_status
    else 'teacher_graded'
  end;
  v_is_draft := (v_safe_grading_status = 'pending_review');

  update public.reading_submissions
  set
    status = case
      when v_is_draft then case when status = 'reviewed' then 'reviewed' else 'submitted' end
      else 'reviewed'
    end,
    grading_status = v_safe_grading_status,
    teacher_feedback = nullif(trim(coalesce(p_teacher_feedback, '')), ''),
    teacher_item_notes = coalesce(p_teacher_item_notes, '{}'::jsonb),
    manual_evaluations = coalesce(p_manual_evaluations, '{}'::jsonb),
    reviewed_at = case when v_is_draft then reviewed_at else now() end,
    teacher_reviewed_at = case when v_is_draft then teacher_reviewed_at else now() end,
    updated_at = now()
  where id = p_submission_id
  returning * into v_saved;

  return jsonb_build_object(
    'id', v_saved.id,
    'student_id', v_saved.student_id,
    'book_id', v_saved.book_id,
    'section_id', v_saved.section_id,
    'answers', coalesce(v_saved.answers, '{}'::jsonb),
    'auto_score', coalesce(v_saved.auto_score, 0),
    'auto_total', coalesce(v_saved.auto_total, 0),
    'status', v_saved.status,
    'grading_status', v_saved.grading_status,
    'manual_evaluations', coalesce(v_saved.manual_evaluations, '{}'::jsonb),
    'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
    'teacher_feedback', v_saved.teacher_feedback,
    'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
    'submitted_at', v_saved.submitted_at,
    'reviewed_at', v_saved.reviewed_at,
    'teacher_reviewed_at', v_saved.teacher_reviewed_at,
    'updated_at', v_saved.updated_at,
    'redo_required', coalesce(p_redo_required, false)
  );
end;
$$;

revoke all on function public.teacher_grade_reading_submission(uuid, text, jsonb, jsonb, text, boolean) from public, anon;
grant execute on function public.teacher_grade_reading_submission(uuid, text, jsonb, jsonb, text, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
