-- ============================================================================
-- Migration 072: Sửa lỗi học sinh / tài khoản demo không nhận được bài Đọc nhanh
--   1) Đổi volatility của get_student_speed_reading_hub sang VOLATILE
--      (vì hàm gọi resolve_authorized_student_id() vốn VOLATILE từ migration 050).
--   2) Cho phép cả is_test_student = true HOẶC is_demo_account = true xem mọi bài published.
--   3) Không chặn bài Tự luyện có track = 'general' khi active_tracks của HS là ['toeic'].
--   4) Bảo toàn tuyệt đối việc ẩn đáp án (correct_option, explanation, target_sentence_index).
-- Idempotent 100%.
-- ============================================================================

create or replace function public.get_student_speed_reading_hub(
  p_pin_code text default null,
  p_student_id uuid default null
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
  v_class_ids text[];
  v_is_test_or_demo boolean := false;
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

  v_is_test_or_demo := coalesce(v_student.is_test_student, false)
    or coalesce(v_student.is_demo_account, false);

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
      v_is_test_or_demo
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
      v_is_test_or_demo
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
        and (
          coalesce(t.track, 'general') = 'general'
          or coalesce(t.track, 'general') = any(coalesce(v_student.active_tracks, array['toeic']::text[]))
        )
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

notify pgrst, 'reload schema';
