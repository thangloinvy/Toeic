-- ============================================================================
-- Migration 015: Safe Answer Key Correction & Instant Submission/ErrorBank Regrade
-- Đổi đáp án chuẩn (correct_option) cho câu hỏi, đồng bộ các bản sao cùng mã câu,
-- tự động chấm lại submission_answers + tổng điểm submissions + dọn lỗi oan error_bank.
-- Chỉ dùng biến scalar v_uid / v_owner_uid trong khối PL/pgSQL chuẩn.
-- ============================================================================

create or replace function public.update_question_key_and_regrade(
  p_question_id uuid,
  p_new_correct_option text,
  p_sync_same_code boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner_uid uuid;
  v_source_label text;
  v_question_text text;
  v_part int;
  v_new_opt text := upper(trim(coalesce(p_new_correct_option, '')));
  v_norm_code text;
  v_target_q_ids uuid[] := '{}';
  v_updated_questions int := 0;
  v_regraded_answers int := 0;
  v_updated_submissions int := 0;
  v_updated_error_bank int := 0;
  v_deleted_false_errors int := 0;
  v_affected_sub_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập tài khoản Giáo viên hợp lệ.';
  end if;

  if v_new_opt not in ('A', 'B', 'C', 'D') then
    raise exception 'Đáp án chuẩn mới không hợp lệ (%). Chỉ chấp nhận A, B, C, hoặc D.', v_new_opt;
  end if;

  select a.teacher_id, q.source_label, q.question_text, q.part
    into v_owner_uid, v_source_label, v_question_text, v_part
  from public.questions q
  join public.assignments a on a.id = q.assignment_id
  where q.id = p_question_id;

  if v_owner_uid is null then
    raise exception 'Không tìm thấy câu hỏi cần cập nhật đáp án.';
  end if;

  if v_owner_uid <> v_uid then
    raise exception 'Bạn không có quyền chỉnh sửa đáp án của câu hỏi này.';
  end if;

  if v_part = 2 and v_new_opt = 'D' then
    raise exception 'Listening Part 2 chỉ có 3 lựa chọn A, B, C.';
  end if;

  v_norm_code := coalesce(
    public.normalize_question_code(v_source_label),
    public.normalize_question_code(v_question_text)
  );

  if p_sync_same_code and v_norm_code is not null then
    select coalesce(array_agg(distinct q.id), array[p_question_id])
      into v_target_q_ids
    from public.questions q
    join public.assignments a on a.id = q.assignment_id
    where a.teacher_id = v_owner_uid
      and (
        q.id = p_question_id
        or public.normalize_question_code(q.source_label) = v_norm_code
        or public.normalize_question_code(q.question_text) = v_norm_code
      );
  else
    v_target_q_ids := array[p_question_id];
  end if;

  if coalesce(array_length(v_target_q_ids, 1), 0) = 0 then
    v_target_q_ids := array[p_question_id];
  end if;

  -- 1) Cập nhật correct_option mới cho tất cả câu hỏi mục tiêu
  update public.questions q
  set correct_option = v_new_opt
  where q.id = any(v_target_q_ids);
  get diagnostics v_updated_questions = row_count;

  -- 2) Chấm lại toàn bộ submission_answers của các câu hỏi vừa đổi đáp án
  with updated_ans as (
    update public.submission_answers sa
    set is_correct = (upper(trim(coalesce(sa.selected_option, ''))) = v_new_opt)
    where sa.question_id = any(v_target_q_ids)
    returning sa.id, sa.submission_id
  )
  select count(*)::int, coalesce(array_agg(distinct submission_id), '{}')
    into v_regraded_answers, v_affected_sub_ids
  from updated_ans;

  -- 3) Tính lại tổng điểm score_correct trên các submissions bị ảnh hưởng
  if coalesce(array_length(v_affected_sub_ids, 1), 0) > 0 then
    update public.submissions sub
    set score_correct = coalesce((
      select count(*)::int
      from public.submission_answers sa
      where sa.submission_id = sub.id
        and sa.is_correct = true
    ), 0)
    where sub.id = any(v_affected_sub_ids);
    get diagnostics v_updated_submissions = row_count;
  end if;

  -- 4) Xóa các bản ghi error_bank bị đẩy oan (HS chọn đúng v_new_opt và không khoanh đại)
  delete from public.error_bank eb
  where exists (
    select 1
    from public.students s
    where s.id = eb.student_id
      and s.teacher_id = v_owner_uid
  )
  and (
    eb.question_id = any(v_target_q_ids)
    or (
      v_norm_code is not null
      and (
        public.normalize_question_code(eb.source_label) = v_norm_code
        or public.normalize_question_code(eb.question_text) = v_norm_code
      )
    )
  )
  and upper(trim(coalesce(eb.last_selected_option, eb.selected_option, ''))) = v_new_opt
  and coalesce(eb.last_is_lucky_guess, false) = false;
  get diagnostics v_deleted_false_errors = row_count;

  -- 5) Cập nhật lại correct_option cho các câu sai thực sự còn lại trong error_bank
  update public.error_bank eb
  set
    correct_option = v_new_opt,
    updated_at = now()
  where exists (
    select 1
    from public.students s
    where s.id = eb.student_id
      and s.teacher_id = v_owner_uid
  )
  and (
    eb.question_id = any(v_target_q_ids)
    or (
      v_norm_code is not null
      and (
        public.normalize_question_code(eb.source_label) = v_norm_code
        or public.normalize_question_code(eb.question_text) = v_norm_code
      )
    )
  );
  get diagnostics v_updated_error_bank = row_count;

  return jsonb_build_object(
    'question_id', p_question_id,
    'new_correct_option', v_new_opt,
    'canonical_code', v_norm_code,
    'updated_question_ids', to_jsonb(v_target_q_ids),
    'updated_questions', v_updated_questions,
    'regraded_answers', v_regraded_answers,
    'updated_submissions', v_updated_submissions,
    'deleted_false_errors', v_deleted_false_errors,
    'updated_error_bank', v_updated_error_bank
  );
end;
$$;

grant execute on function public.update_question_key_and_regrade(uuid, text, boolean)
  to authenticated, service_role;

notify pgrst, 'reload schema';
