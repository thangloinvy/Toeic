-- =============================================================================
-- Migration 023: RLS Phase 2 — Lock Student/Catalog Tables (26 Tables),
-- Harden 11 Student RPCs, Revoke Teacher/Internal RPCs from PUBLIC/anon &
-- Migrate Vocab Media Optimization to RPC
-- 100% IDEMPOTENT & NON-DESTRUCTIVE
--
-- RANH GIỚI GIAI ĐOẠN 2:
--   KHÔNG chạm vào RLS/quyền của 6 bảng Giai đoạn 3 (Migration 024):
--   questions, assignments, reading_activities, speed_reading_tasks,
--   submissions, submission_answers.
-- =============================================================================

-- 1. Bảo đảm schema extensions & pgcrypto khả dụng
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- 1B. Siết public.resolve_authorized_student_id thuần x-student-token
--     (Cắt bỏ hoàn toàn nhánh bypass JWT Giáo viên / ?mode=preview)
-- -----------------------------------------------------------------------------
create or replace function public.resolve_authorized_student_id(
  p_student_id uuid default null,
  p_pin text default null
)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_tok_student_id uuid;
  v_clean_pin text;
  v_pin_student_id uuid;
begin
  -- 1. Phiên học sinh xác thực bắt buộc qua header x-student-token
  v_tok_student_id := public.current_student_id();
  if v_tok_student_id is not null then
    if p_student_id is not null and p_student_id <> v_tok_student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: student_id không khớp với phiên x-student-token hiện tại.';
    end if;
    return v_tok_student_id;
  end if;

  -- 2. Cho phép nâng cấp phiên bằng PIN hợp lệ chỉ khi RPC truyền tường minh p_pin
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  if v_clean_pin is not null then
    select st.id
    into v_pin_student_id
    from public.students st
    where trim(upper(st.pin_code)) = trim(upper(v_clean_pin))
      and (p_student_id is null or st.id = p_student_id)
    order by st.created_at asc
    limit 1;

    if v_pin_student_id is not null then
      return v_pin_student_id;
    end if;
  end if;

  raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
end;
$$;

revoke all on function public.resolve_authorized_student_id(uuid, text) from public;
grant execute on function public.resolve_authorized_student_id(uuid, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Vá bảo mật 2 RPC Giáo viên (upsert_student_feedback_notification,
--    seed_default_writing_error_tags) & Thu hồi quyền PUBLIC/anon trên toàn bộ
--    hàm Giáo viên, Preview cũ & Helper nội bộ
-- -----------------------------------------------------------------------------
create or replace function public.upsert_student_feedback_notification(
  p_student_id uuid,
  p_module_type text,
  p_source_id text,
  p_title text,
  p_summary_preview text default '',
  p_container_id text default null,
  p_section_key text default null,
  p_requires_redo boolean default false
)
returns public.student_feedback_notifications
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.student_feedback_notifications;
begin
  if p_student_id is null or coalesce(trim(p_module_type), '') = '' or coalesce(trim(p_source_id), '') = '' then
    raise exception 'Missing required notification keys';
  end if;

  if auth.uid() is null or not exists (
    select 1
    from public.students st
    where st.id = p_student_id
      and st.teacher_id = auth.uid()
  ) then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Chỉ giáo viên quản lý học sinh mới được gửi thông báo nhận xét.';
  end if;

  insert into public.student_feedback_notifications (
    teacher_id,
    student_id,
    module_type,
    source_id,
    container_id,
    section_key,
    title,
    summary_preview,
    requires_redo,
    sent_at,
    seen_at,
    acknowledged_at,
    student_reaction,
    student_followup_note,
    teacher_seen_followup_at,
    updated_at
  )
  values (
    auth.uid(),
    p_student_id,
    trim(p_module_type),
    trim(p_source_id),
    nullif(trim(coalesce(p_container_id, '')), ''),
    nullif(trim(coalesce(p_section_key, '')), ''),
    coalesce(nullif(trim(p_title), ''), 'Nhận xét bài tập'),
    coalesce(trim(p_summary_preview), ''),
    coalesce(p_requires_redo, false),
    now(),
    null,
    null,
    null,
    null,
    null,
    now()
  )
  on conflict (student_id, module_type, source_id)
  do update set
    teacher_id = coalesce(auth.uid(), public.student_feedback_notifications.teacher_id),
    container_id = coalesce(nullif(trim(coalesce(excluded.container_id, '')), ''), public.student_feedback_notifications.container_id),
    section_key = coalesce(nullif(trim(coalesce(excluded.section_key, '')), ''), public.student_feedback_notifications.section_key),
    title = excluded.title,
    summary_preview = excluded.summary_preview,
    requires_redo = excluded.requires_redo,
    sent_at = now(),
    seen_at = null,
    acknowledged_at = null,
    student_reaction = null,
    student_followup_note = null,
    teacher_seen_followup_at = null,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.seed_default_writing_error_tags(p_teacher_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_teacher_id is null then
    return;
  end if;

  if auth.uid() is null or auth.uid() <> p_teacher_id then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Chỉ giáo viên chính chủ mới được khởi tạo thẻ lỗi Writing.';
  end if;

  insert into public.writing_error_tags (teacher_id, code, label, description, color_hex, sort_order, is_active)
  values
    (p_teacher_id, 'TR',  'Đáp ứng đề',     'Task Response / Achievement: trả lời đủ vế, đúng trọng tâm, phát triển ý rõ.', '#2563EB', 1, true),
    (p_teacher_id, 'COH', 'Mạch lạc / Từ nối', 'Coherence & Cohesion: liên kết câu, chia đoạn logic, sử dụng từ nối tự nhiên.', '#7C3AED', 2, true),
    (p_teacher_id, 'VOC', 'Từ vựng',        'Lexical Resource: chọn từ chính xác ngữ cảnh, tránh lặp từ, nâng cấp học thuật.', '#EA580C', 3, true),
    (p_teacher_id, 'COL', 'Kết hợp từ',     'Collocation: dùng đúng cặp từ tự nhiên (VD: make a decision, pose a threat).', '#D97706', 4, true),
    (p_teacher_id, 'GRM', 'Ngữ pháp',       'Grammar: thì động từ, hòa hợp chủ vị, mạo từ, giới từ, câu bị động.', '#DC2626', 5, true),
    (p_teacher_id, 'SEN', 'Cấu trúc câu',   'Sentence Structure: lỗi run-on, fragment, đảo ngữ, mệnh đề quan hệ phức.', '#DB2777', 6, true),
    (p_teacher_id, 'SP',  'Chính tả',       'Spelling & Punctuation: lỗi đánh máy chính tả và dấu câu.', '#475569', 7, true)
  on conflict (teacher_id, code) do nothing;
end;
$$;

-- Quét động pg_proc để chặn bẫy pseudo-role PUBLIC trên toàn bộ RPC Giáo viên, Preview & Internal
do $$
declare
  v_proc record;
  v_internal_only_funcs text[] := array[
    'issue_or_refresh_student_session',
    'recompute_student_tag_mastery',
    'fn_trg_revoke_student_sessions_on_pin_change',
    'fn_trg_sync_submission_answer_to_error_bank'
  ];
  v_teacher_and_preview_funcs text[] := array[
    'reset_assignment_data',
    'delete_single_submission',
    'save_and_sync_question_audio_script',
    'update_question_key_and_regrade',
    'bulk_sync_audio_scripts_by_code',
    'verify_or_edit_error_tags',
    'unlock_error_review_early',
    'upsert_student_feedback_notification',
    'mark_submission_teacher_reviewed',
    'reset_demo_student_history',
    'seed_default_writing_error_tags',
    'seed_toeic_demo',
    'start_teacher_preview',
    'get_teacher_student_hub_preview',
    'get_teacher_vocab_preview',
    'get_teacher_writing_hub_preview',
    'get_teacher_speaking_hub_preview',
    'get_teacher_speed_reading_preview',
    'get_teacher_structure_clinics_preview',
    'compute_ielts_band',
    'expand_ielts_variants',
    'grade_text_answer',
    'normalize_question_code'
  ];
begin
  -- Khóa tuyệt đối helper nội bộ (chỉ service_role / trigger owner được gọi)
  for v_proc in
    select p.oid::regprocedure::text as fn_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any(v_internal_only_funcs)
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_proc.fn_sig);
    execute format('grant execute on function %s to service_role', v_proc.fn_sig);
  end loop;

  -- Khóa toàn bộ hàm Giáo viên & Preview cũ khỏi PUBLIC và anon
  for v_proc in
    select p.oid::regprocedure::text as fn_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (
        p.proname = any(v_teacher_and_preview_funcs)
        or p.proname like 'get_teacher\_%\_preview' escape '\'
      )
  loop
    execute format('revoke all on function %s from public, anon', v_proc.fn_sig);
    execute format('grant execute on function %s to authenticated, service_role', v_proc.fn_sig);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 3. RPC Mới: persist_optimized_vocab_media (thay thế .from('vocab_cards').update)
-- -----------------------------------------------------------------------------
create or replace function public.persist_optimized_vocab_media(
  p_card_id uuid,
  p_media_url text,
  p_media_type text default 'image'
)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_clean_url text;
  v_clean_type text;
  v_card record;
  v_auth_student_id uuid;
  v_is_teacher boolean := false;
begin
  if p_card_id is null then
    return false;
  end if;

  v_clean_url := nullif(trim(coalesce(p_media_url, '')), '');
  if v_clean_url is null or v_clean_url !~* '^https?://' then
    return false;
  end if;

  v_clean_type := case
    when p_media_type in ('image', 'gif', 'video') then p_media_type
    else 'image'
  end;

  select vc.id, vc.student_id, vc.teacher_id
  into v_card
  from public.vocab_cards vc
  where vc.id = p_card_id
  limit 1;

  if v_card.id is null then
    return false;
  end if;

  if auth.uid() is not null and v_card.teacher_id = auth.uid() then
    v_is_teacher := true;
  end if;

  if not v_is_teacher then
    v_auth_student_id := public.resolve_authorized_student_id(v_card.student_id, null);
    if v_auth_student_id is null or v_auth_student_id <> v_card.student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không có quyền cập nhật media cho thẻ từ vựng này.';
    end if;
  end if;

  update public.vocab_cards
  set
    media_url = v_clean_url,
    media_type = v_clean_type
  where id = v_card.id;

  return true;
end;
$$;

revoke all on function public.persist_optimized_vocab_media(uuid, text, text) from public;
grant execute on function public.persist_optimized_vocab_media(uuid, text, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Gia cố (Harden) trọn bộ 11 Student RPCs nhận p_student_id thô
-- -----------------------------------------------------------------------------

-- 4.1 get_student_listening_redos
create or replace function public.get_student_listening_redos(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_result jsonb := '[]'::jsonb;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'task', to_jsonb(t),
        'submission', case when s.id is not null then to_jsonb(s) else null end
      )
      order by
        case when t.workflow_status = 'completed' then 1 else 0 end asc,
        t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from public.listening_redo_tasks t
  left join public.listening_redo_submissions s
    on s.redo_task_id = t.id
  where t.student_id = v_auth_student_id;

  return v_result;
end;
$$;

revoke all on function public.get_student_listening_redos(uuid) from public;
grant execute on function public.get_student_listening_redos(uuid) to anon, authenticated, service_role;

-- 4.2 get_student_listening_redo_detail
create or replace function public.get_student_listening_redo_detail(
  p_redo_task_id uuid,
  p_student_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_task public.listening_redo_tasks;
  v_sub public.listening_redo_submissions;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  if p_redo_task_id is null then
    return null;
  end if;

  select *
  into v_task
  from public.listening_redo_tasks t
  where t.id = p_redo_task_id
    and t.student_id = v_auth_student_id
  limit 1;

  if v_task.id is null then
    return null;
  end if;

  select *
  into v_sub
  from public.listening_redo_submissions s
  where s.redo_task_id = v_task.id
  limit 1;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'submission', case when v_sub.id is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

revoke all on function public.get_student_listening_redo_detail(uuid, uuid) from public;
grant execute on function public.get_student_listening_redo_detail(uuid, uuid) to anon, authenticated, service_role;

-- 4.3 save_student_listening_redo_item (khớp chuẩn Tier 1 Transfer Mastery 021: tối đa lên 'resolved')
create or replace function public.save_student_listening_redo_item(
  p_redo_task_id uuid,
  p_student_id uuid,
  p_question_id text,
  p_item_progress jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_task public.listening_redo_tasks;
  v_sub public.listening_redo_submissions;
  v_existing_progress jsonb := '{}'::jsonb;
  v_merged_progress jsonb := '{}'::jsonb;
  v_was_step2_passed boolean := false;
  v_is_now_complete boolean := false;
  v_total_count int := 0;
  v_completed_count int := 0;
  v_next_status text := 'in_progress';
  v_question_uuid uuid := null;
  v_now timestamptz := now();
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  if p_redo_task_id is null or coalesce(trim(p_question_id), '') = '' then
    raise exception 'Thiếu thông tin redo_task_id hoặc question_id.';
  end if;

  select *
  into v_task
  from public.listening_redo_tasks t
  where t.id = p_redo_task_id
    and t.student_id = v_auth_student_id
  limit 1;

  if v_task.id is null then
    raise exception 'Không tìm thấy phiếu Làm lại Listening phù hợp cho học sinh này.';
  end if;

  select *
  into v_sub
  from public.listening_redo_submissions s
  where s.redo_task_id = v_task.id
  limit 1;

  if v_sub.id is not null then
    v_existing_progress := coalesce(v_sub.item_progress, '{}'::jsonb);
    v_was_step2_passed := coalesce((v_existing_progress -> p_question_id ->> 'step2_passed')::boolean, false);
  end if;

  v_merged_progress := v_existing_progress || jsonb_build_object(p_question_id, coalesce(p_item_progress, '{}'::jsonb));

  v_total_count := case
    when jsonb_typeof(v_task.items) = 'array' then jsonb_array_length(v_task.items)
    else 0
  end;

  select count(*)::int
  into v_completed_count
  from jsonb_array_elements(coalesce(v_task.items, '[]'::jsonb)) as item
  where coalesce((v_merged_progress -> (item ->> 'question_id') ->> 'step1_passed')::boolean, false) is true
    and coalesce((v_merged_progress -> (item ->> 'question_id') ->> 'step2_passed')::boolean, false) is true;

  if v_total_count > 0 and v_completed_count >= v_total_count then
    v_next_status := 'completed';
  else
    v_next_status := 'in_progress';
  end if;

  insert into public.listening_redo_submissions (
    redo_task_id,
    student_id,
    item_progress,
    completed_count,
    total_count,
    updated_at,
    submitted_at
  )
  values (
    v_task.id,
    v_auth_student_id,
    v_merged_progress,
    v_completed_count,
    v_total_count,
    v_now,
    case when v_next_status = 'completed' then v_now else null end
  )
  on conflict (redo_task_id) do update
    set item_progress = excluded.item_progress,
        completed_count = excluded.completed_count,
        total_count = excluded.total_count,
        updated_at = v_now,
        submitted_at = coalesce(public.listening_redo_submissions.submitted_at, excluded.submitted_at)
  returning * into v_sub;

  update public.listening_redo_tasks
  set workflow_status = v_next_status,
      completed_at = case
        when v_next_status = 'completed' then coalesce(completed_at, v_now)
        else null
      end
  where id = v_task.id
  returning * into v_task;

  v_is_now_complete :=
    coalesce((p_item_progress ->> 'step1_passed')::boolean, false) is true
    and coalesce((p_item_progress ->> 'step2_passed')::boolean, false) is true;

  if v_is_now_complete and not v_was_step2_passed then
    if p_question_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_question_uuid := p_question_id::uuid;
      update public.error_bank
      set self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
          consecutive_correct_count = coalesce(consecutive_correct_count, 0) + 1,
          review_pass_count = coalesce(review_pass_count, 0) + 1,
          last_review_verified_reason = true,
          resolved_at = case
            when status = 'mastered' or coalesce(consecutive_correct_count, 0) + 1 >= 2
              then coalesce(resolved_at, v_now)
            else resolved_at
          end,
          status = case
            when status = 'mastered' then 'mastered'
            when coalesce(consecutive_correct_count, 0) + 1 >= 2 then 'resolved'
            else 'reviewing'
          end,
          updated_at = v_now
      where student_id = v_auth_student_id
        and question_id = v_question_uuid;
    end if;
  end if;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'submission', to_jsonb(v_sub)
  );
end;
$$;

revoke all on function public.save_student_listening_redo_item(uuid, uuid, text, jsonb) from public;
grant execute on function public.save_student_listening_redo_item(uuid, uuid, text, jsonb) to anon, authenticated, service_role;

-- 4.4 get_student_error_redo_tasks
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

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
  into v_tasks
  from public.error_redo_tasks t
  where t.student_id = v_auth_student_id;

  return v_tasks;
end;
$$;

revoke all on function public.get_student_error_redo_tasks(uuid) from public;
grant execute on function public.get_student_error_redo_tasks(uuid) to anon, authenticated, service_role;

-- 4.5 submit_student_error_redo_task (khớp chuẩn Tier 1 Transfer Mastery 021: tối đa lên 'resolved')
create or replace function public.submit_student_error_redo_task(
  p_task_id uuid,
  p_student_id uuid,
  p_answers jsonb,
  p_score_correct int,
  p_score_total int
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
  v_ans_rec record;
  v_eb_id uuid;
  v_is_ok boolean;
  v_cur_consec int;
  v_cur_status text;
  v_next_consec int;
  v_next_status text;
  v_mastered_ids text[] := '{}';
  v_upgraded_count int := 0;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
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

  update public.error_redo_tasks
  set
    student_answers = coalesce(p_answers, '{}'::jsonb),
    score_correct = greatest(0, coalesce(p_score_correct, 0)),
    score_total = greatest(0, coalesce(p_score_total, 0)),
    workflow_status = 'completed',
    completed_at = coalesce(completed_at, v_now),
    updated_at = v_now
  where id = p_task_id
  returning * into v_task;

  for v_ans_rec in
    select key as item_key, value as ans_val
    from jsonb_each(coalesce(p_answers, '{}'::jsonb))
  loop
    v_is_ok := coalesce((v_ans_rec.ans_val->>'is_correct')::boolean, false);
    begin
      v_eb_id := nullif(trim(coalesce(v_ans_rec.ans_val->>'error_bank_id', v_ans_rec.item_key)), '')::uuid;
    exception when others then
      v_eb_id := null;
    end;

    if v_eb_id is null then
      continue;
    end if;

    select coalesce(consecutive_correct_count, 0), coalesce(status, 'new')
      into v_cur_consec, v_cur_status
    from public.error_bank
    where id = v_eb_id
      and student_id = v_auth_student_id;

    if not found then
      continue;
    end if;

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
  end loop;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'upgraded_count', v_upgraded_count,
    'mastered_error_bank_ids', to_jsonb(v_mastered_ids)
  );
end;
$$;

revoke all on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int) from public;
grant execute on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int) to anon, authenticated, service_role;

-- 4.6 get_student_feedback_notifications
create or replace function public.get_student_feedback_notifications(
  p_student_id uuid
)
returns setof public.student_feedback_notifications
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  return query
  select *
  from public.student_feedback_notifications
  where student_id = v_auth_student_id
  order by sent_at desc;
end;
$$;

revoke all on function public.get_student_feedback_notifications(uuid) from public;
grant execute on function public.get_student_feedback_notifications(uuid) to anon, authenticated, service_role;

-- 4.7 mark_student_feedback_seen
create or replace function public.mark_student_feedback_seen(
  p_student_id uuid,
  p_module_type text,
  p_source_id text
)
returns public.student_feedback_notifications
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_row public.student_feedback_notifications;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  update public.student_feedback_notifications
  set
    seen_at = coalesce(seen_at, now()),
    updated_at = now()
  where student_id = v_auth_student_id
    and module_type = trim(p_module_type)
    and source_id = trim(p_source_id)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.mark_student_feedback_seen(uuid, text, text) from public;
grant execute on function public.mark_student_feedback_seen(uuid, text, text) to anon, authenticated, service_role;

-- 4.8 acknowledge_student_feedback
create or replace function public.acknowledge_student_feedback(
  p_student_id uuid,
  p_module_type text,
  p_source_id text,
  p_reaction text,
  p_followup_note text default null
)
returns public.student_feedback_notifications
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_row public.student_feedback_notifications;
  v_clean_reaction text;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  v_clean_reaction := case
    when lower(trim(coalesce(p_reaction, ''))) = 'has_question' then 'has_question'
    else 'understood'
  end;

  update public.student_feedback_notifications
  set
    seen_at = coalesce(seen_at, now()),
    acknowledged_at = now(),
    student_reaction = v_clean_reaction,
    student_followup_note = case
      when v_clean_reaction = 'has_question' then nullif(trim(coalesce(p_followup_note, '')), '')
      else student_followup_note
    end,
    teacher_seen_followup_at = case
      when v_clean_reaction = 'has_question' then null
      else teacher_seen_followup_at
    end,
    updated_at = now()
  where student_id = v_auth_student_id
    and module_type = trim(p_module_type)
    and source_id = trim(p_source_id)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.acknowledge_student_feedback(uuid, text, text, text, text) from public;
grant execute on function public.acknowledge_student_feedback(uuid, text, text, text, text) to anon, authenticated, service_role;

-- 4.9 submit_question_issue_report (chống giả mạo student_id & chống spam ẩn danh)
create or replace function public.submit_question_issue_report(
  p_student_id uuid default null,
  p_student_name text default null,
  p_module_type text default 'exam',
  p_container_id text default null,
  p_container_title text default '',
  p_item_id text default null,
  p_item_label text default '',
  p_issue_category text default 'unclear_or_feedback',
  p_message text default '',
  p_context_snapshot jsonb default '{}'::jsonb
)
returns public.question_issue_reports
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_effective_student_id uuid := null;
  v_teacher_id uuid := auth.uid();
  v_student_name text := coalesce(nullif(trim(p_student_name), ''), 'Học sinh');
  v_container_uuid uuid := null;
  v_inserted public.question_issue_reports;
begin
  if p_student_id is not null then
    v_effective_student_id := public.resolve_authorized_student_id(p_student_id, null);
    if v_effective_student_id is null or v_effective_student_id <> p_student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không có quyền gửi báo lỗi dưới danh nghĩa học sinh này.';
    end if;
  else
    v_effective_student_id := public.current_student_id();
    if v_effective_student_id is null and auth.uid() is null then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Vui lòng đăng nhập mã PIN học sinh hoặc tài khoản Giáo viên trước khi gửi báo lỗi.';
    end if;
  end if;

  if v_effective_student_id is not null then
    select
      coalesce(v_teacher_id, s.teacher_id),
      coalesce(nullif(trim(p_student_name), ''), s.name, 'Học sinh')
    into v_teacher_id, v_student_name
    from public.students s
    where s.id = v_effective_student_id
    limit 1;
  end if;

  if v_teacher_id is null and nullif(trim(p_container_id), '') is not null then
    begin
      v_container_uuid := trim(p_container_id)::uuid;
    exception when others then
      v_container_uuid := null;
    end;

    if v_container_uuid is not null then
      if p_module_type in ('exam', 'weakness_drill') then
        select a.teacher_id into v_teacher_id
        from public.assignments a where a.id = v_container_uuid limit 1;
      elsif p_module_type = 'structure_clinic' then
        select sc.teacher_id into v_teacher_id
        from public.structure_clinics sc where sc.id = v_container_uuid limit 1;
      elsif p_module_type = 'extensive_reading' then
        select rb.teacher_id into v_teacher_id
        from public.reading_books rb where rb.id = v_container_uuid limit 1;
      elsif p_module_type = 'speed_reading' then
        select sr.teacher_id into v_teacher_id
        from public.speed_reading_tasks sr where sr.id = v_container_uuid limit 1;
      elsif p_module_type = 'writing' then
        select wt.teacher_id into v_teacher_id
        from public.writing_tasks wt where wt.id = v_container_uuid limit 1;
      elsif p_module_type = 'speaking' then
        select sp.teacher_id into v_teacher_id
        from public.speaking_tasks sp where sp.id = v_container_uuid limit 1;
      elsif p_module_type = 'vocab_srs' then
        select vc.teacher_id into v_teacher_id
        from public.vocab_cards vc where vc.id = v_container_uuid limit 1;
      end if;
    end if;
  end if;

  insert into public.question_issue_reports (
    teacher_id,
    student_id,
    student_name,
    module_type,
    container_id,
    container_title,
    item_id,
    item_label,
    issue_category,
    message,
    context_snapshot,
    status
  )
  values (
    v_teacher_id,
    v_effective_student_id,
    v_student_name,
    coalesce(nullif(trim(p_module_type), ''), 'exam'),
    nullif(trim(p_container_id), ''),
    coalesce(p_container_title, ''),
    nullif(trim(p_item_id), ''),
    coalesce(p_item_label, ''),
    coalesce(nullif(trim(p_issue_category), ''), 'unclear_or_feedback'),
    coalesce(trim(p_message), ''),
    coalesce(p_context_snapshot, '{}'::jsonb),
    'open'
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

revoke all on function public.submit_question_issue_report(uuid, text, text, text, text, text, text, text, text, jsonb) from public;
grant execute on function public.submit_question_issue_report(uuid, text, text, text, text, text, text, text, text, jsonb) to anon, authenticated, service_role;

-- 4.10 get_student_question_issue_reports
create or replace function public.get_student_question_issue_reports(
  p_student_id uuid
)
returns setof public.question_issue_reports
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
begin
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;

  return query
  select r.*
  from public.question_issue_reports r
  where r.student_id = v_auth_student_id
  order by r.created_at desc
  limit 50;
end;
$$;

revoke all on function public.get_student_question_issue_reports(uuid) from public;
grant execute on function public.get_student_question_issue_reports(uuid) to anon, authenticated, service_role;

-- 4.11 sync_student_question_outcomes (cho phép trigger nội bộ pg_trigger_depth() > 0; khóa mọi RPC call ngoài)
create or replace function public.sync_student_question_outcomes(
  p_student_id uuid,
  p_outcomes jsonb,
  p_mastery_threshold integer default 2
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_item jsonb;
  v_student record;
  v_q record;
  v_existing record;
  v_q_id uuid;
  v_eb_id uuid;
  v_assignment_id uuid;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_selected text;
  v_part integer;
  v_threshold integer;
  v_now timestamptz := now();
  v_synced_count integer := 0;
  v_reopened_ids uuid[] := '{}';
  v_err_tags text[];
  v_auto_tags text[];
begin
  if pg_trigger_depth() = 0 then
    v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
    if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không có quyền đồng bộ kết quả câu hỏi của học sinh khác.';
    end if;
  end if;

  select id, teacher_id, name into v_student
  from public.students
  where id = p_student_id
  limit 1;

  if not found then
    return jsonb_build_object(
      'synced_count', 0,
      'newly_mastered_ids', '[]'::jsonb,
      'reopened_ids', '[]'::jsonb
    );
  end if;

  v_threshold := greatest(1, least(5, coalesce(p_mastery_threshold, 2)));

  for v_item in
    select value from jsonb_array_elements(coalesce(p_outcomes, '[]'::jsonb))
  loop
    v_q_id := nullif(trim(coalesce(v_item->>'question_id', '')), '')::uuid;
    v_eb_id := nullif(trim(coalesce(v_item->>'error_bank_id', '')), '')::uuid;
    v_assignment_id := nullif(trim(coalesce(v_item->>'assignment_id', '')), '')::uuid;
    v_is_correct := coalesce((v_item->>'is_correct')::boolean, false);
    v_is_lucky := coalesce((v_item->>'is_lucky_guess')::boolean, false);
    v_selected := nullif(trim(coalesce(v_item->>'selected_option', '')), '');

    select * into v_existing
    from public.error_bank eb
    where eb.student_id = p_student_id
      and (
        (v_eb_id is not null and eb.id = v_eb_id)
        or (v_q_id is not null and eb.question_id = v_q_id)
      )
    order by eb.created_at desc
    limit 1;

    if (not v_is_correct) or v_is_lucky then
      select * into v_q from public.questions q where q.id = v_q_id limit 1;
      v_part := coalesce(nullif(v_item->>'part', '')::integer, v_q.part, v_existing.part, 5);

      select coalesce(array_agg(elem::text), '{}'::text[]) into v_err_tags
      from jsonb_array_elements_text(coalesce(v_item->'error_tags', '[]'::jsonb)) as elem;

      select coalesce(array_agg(elem::text), v_err_tags) into v_auto_tags
      from jsonb_array_elements_text(coalesce(v_item->'auto_tags', v_item->'error_tags', '[]'::jsonb)) as elem;

      if v_existing.id is null then
        insert into public.error_bank (
          teacher_id, student_id, question_id, assignment_id, source_label, part,
          question_text, passage_text, audio_script, audio_url, group_id,
          options, correct_option, selected_option, last_selected_option, last_is_lucky_guess,
          explanation, evidence_sentence, error_tags, primary_tag, auto_tags,
          tag_source, tag_verified, auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          wrong_count, self_practice_correct_count, consecutive_correct_count,
          mastery_threshold, unlock_review_at, mastered_at, teacher_note, status, updated_at
        )
        values (
          v_student.teacher_id, p_student_id, v_q_id, coalesce(v_assignment_id, v_q.assignment_id),
          coalesce(nullif(v_item->>'source_label', ''), v_q.source_label, 'Bài tập'),
          v_part, coalesce(nullif(v_item->>'question_text', ''), v_q.question_text, ''),
          coalesce(v_item->>'passage_text', v_q.passage_text),
          coalesce(v_item->>'audio_script', v_q.audio_script),
          coalesce(v_item->>'audio_url', v_q.audio_url),
          coalesce(nullif(v_item->>'group_id', '')::text, v_q.group_id),
          coalesce(v_item->'options', v_q.options, '{}'::jsonb),
          coalesce(nullif(v_item->>'correct_option', ''), v_q.correct_option, 'A'),
          v_selected, v_selected, v_is_lucky,
          coalesce(v_item->>'explanation', v_q.explanation, ''),
          coalesce(v_item->>'evidence_sentence', v_q.evidence_sentence),
          v_err_tags, nullif(v_item->>'primary_tag', ''), v_auto_tags,
          'auto', false, nullif(v_item->>'auto_confidence', '')::numeric,
          v_item->>'auto_tag_reason', v_item->'diagnostic_evidence', v_item->>'sub_skill',
          1, 0, 0, v_threshold, v_now + interval '24 hours', null,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự động đưa vào Kho câu yếu.' else '' end,
          'new', v_now
        );
      else
        if v_existing.status = 'mastered' then
          v_reopened_ids := array_append(v_reopened_ids, v_existing.id);
        end if;

        update public.error_bank
        set
          assignment_id = coalesce(v_assignment_id, assignment_id),
          selected_option = coalesce(v_selected, selected_option),
          last_selected_option = coalesce(v_selected, last_selected_option),
          last_is_lucky_guess = v_is_lucky,
          wrong_count = coalesce(wrong_count, 0) + 1,
          consecutive_correct_count = 0,
          unlock_review_at = v_now + interval '24 hours',
          last_review_verified_reason = false,
          mastered_at = null,
          status = case when v_existing.status in ('mastered', 'resolved') then 'relapsed' else coalesce(v_existing.status, 'new') end,
          error_tags = case when coalesce(v_existing.tag_verified, false) then error_tags else (case when array_length(v_err_tags, 1) > 0 then v_err_tags else error_tags end) end,
          primary_tag = case when coalesce(v_existing.tag_verified, false) then primary_tag else coalesce(nullif(v_item->>'primary_tag', ''), primary_tag) end,
          auto_tags = case when array_length(v_auto_tags, 1) > 0 then v_auto_tags else auto_tags end,
          updated_at = v_now
        where id = v_existing.id;
      end if;
      v_synced_count := v_synced_count + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'synced_count', v_synced_count,
    'newly_mastered_ids', '[]'::jsonb,
    'reopened_ids', to_jsonb(v_reopened_ids)
  );
end;
$$;

revoke all on function public.sync_student_question_outcomes(uuid, jsonb, integer) from public;
grant execute on function public.sync_student_question_outcomes(uuid, jsonb, integer) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Khẳng định Policy Giáo viên (TO authenticated) & Khóa hoàn toàn 26 Bảng Phase 2
--    (Tuyệt đối KHÔNG đụng tới 6 bảng Phase 3: questions, assignments,
--     reading_activities, speed_reading_tasks, submissions, submission_answers)
-- -----------------------------------------------------------------------------

-- 5.A Đảm bảo toàn bộ 26 bảng đều có policy TO authenticated hợp lệ cho Giáo viên
-- trước khi dọn các policy legacy dính anon/public
do $$
begin
  if to_regclass('public.error_bank') is not null then
    alter table public.error_bank enable row level security;
    drop policy if exists "Teacher manages own error_bank" on public.error_bank;
    create policy "Teacher manages own error_bank" on public.error_bank
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.vocab_cards') is not null then
    alter table public.vocab_cards enable row level security;
    drop policy if exists "Teacher manages own vocab_cards" on public.vocab_cards;
    create policy "Teacher manages own vocab_cards" on public.vocab_cards
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.vocab_game_sessions') is not null then
    alter table public.vocab_game_sessions enable row level security;
    drop policy if exists "Teacher views and manages vocab game sessions of own students" on public.vocab_game_sessions;
    create policy "Teacher views and manages vocab game sessions of own students" on public.vocab_game_sessions
      for all to authenticated
      using (
        exists (
          select 1 from public.students s
          where s.id = vocab_game_sessions.student_id and s.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = vocab_game_sessions.student_id and s.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.reading_submissions') is not null then
    alter table public.reading_submissions enable row level security;
    drop policy if exists "Teacher manages reading submissions of own students" on public.reading_submissions;
    create policy "Teacher manages reading submissions of own students" on public.reading_submissions
      for all to authenticated
      using (
        exists (
          select 1 from public.students st
          where st.id = reading_submissions.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students st
          where st.id = reading_submissions.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.writing_submissions') is not null then
    alter table public.writing_submissions enable row level security;
    drop policy if exists writing_submissions_teacher_all on public.writing_submissions;
    create policy writing_submissions_teacher_all on public.writing_submissions
      for all to authenticated
      using (
        exists (
          select 1 from public.students s
          where s.id = writing_submissions.student_id and s.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = writing_submissions.student_id and s.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.speaking_submissions') is not null then
    alter table public.speaking_submissions enable row level security;
    drop policy if exists speaking_submissions_teacher_all on public.speaking_submissions;
    drop policy if exists "Teacher manages own speaking_submissions" on public.speaking_submissions;
    create policy speaking_submissions_teacher_all on public.speaking_submissions
      for all to authenticated
      using (
        exists (
          select 1 from public.speaking_tasks t
          where t.id = speaking_submissions.task_id and t.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.speaking_tasks t
          where t.id = speaking_submissions.task_id and t.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.speed_reading_attempts') is not null then
    alter table public.speed_reading_attempts enable row level security;
    drop policy if exists speed_reading_attempts_teacher_all on public.speed_reading_attempts;
    drop policy if exists "Teacher updates own speed_reading_attempts" on public.speed_reading_attempts;
    create policy speed_reading_attempts_teacher_all on public.speed_reading_attempts
      for all to authenticated
      using (
        exists (
          select 1 from public.students s
          where s.id = speed_reading_attempts.student_id and s.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = speed_reading_attempts.student_id and s.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.structure_clinic_submissions') is not null then
    alter table public.structure_clinic_submissions enable row level security;
    drop policy if exists structure_clinic_subs_teacher_all on public.structure_clinic_submissions;
    create policy structure_clinic_subs_teacher_all on public.structure_clinic_submissions
      for all to authenticated
      using (
        exists (
          select 1 from public.students s
          where s.id = structure_clinic_submissions.student_id and s.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = structure_clinic_submissions.student_id and s.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.listening_redo_tasks') is not null then
    alter table public.listening_redo_tasks enable row level security;
    drop policy if exists lrt_teacher_all on public.listening_redo_tasks;
    create policy lrt_teacher_all on public.listening_redo_tasks
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.listening_redo_submissions') is not null then
    alter table public.listening_redo_submissions enable row level security;
    drop policy if exists lrs_teacher_all on public.listening_redo_submissions;
    create policy lrs_teacher_all on public.listening_redo_submissions
      for all to authenticated
      using (
        exists (
          select 1 from public.listening_redo_tasks t
          where t.id = listening_redo_submissions.redo_task_id and t.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.listening_redo_tasks t
          where t.id = listening_redo_submissions.redo_task_id and t.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.error_redo_tasks') is not null then
    alter table public.error_redo_tasks enable row level security;
    drop policy if exists "Teacher manages error redo tasks of own students" on public.error_redo_tasks;
    create policy "Teacher manages error redo tasks of own students" on public.error_redo_tasks
      for all to authenticated
      using (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = error_redo_tasks.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = error_redo_tasks.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.student_feedback_notifications') is not null then
    alter table public.student_feedback_notifications enable row level security;
    drop policy if exists sfn_teacher_all on public.student_feedback_notifications;
    create policy sfn_teacher_all on public.student_feedback_notifications
      for all to authenticated
      using (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = student_feedback_notifications.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = student_feedback_notifications.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  -- Bổ sung policy Giáo viên bị thiếu ở 021 cho 2 bảng Transfer Mastery
  if to_regclass('public.student_tag_attempts') is not null then
    alter table public.student_tag_attempts enable row level security;
    drop policy if exists teacher_manage_student_tag_attempts on public.student_tag_attempts;
    create policy teacher_manage_student_tag_attempts on public.student_tag_attempts
      for all to authenticated
      using (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = student_tag_attempts.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = student_tag_attempts.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.student_tag_mastery') is not null then
    alter table public.student_tag_mastery enable row level security;
    drop policy if exists teacher_manage_student_tag_mastery on public.student_tag_mastery;
    create policy teacher_manage_student_tag_mastery on public.student_tag_mastery
      for all to authenticated
      using (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = student_tag_mastery.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        teacher_id = auth.uid()
        or exists (
          select 1 from public.students st
          where st.id = student_tag_mastery.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.question_issue_reports') is not null then
    alter table public.question_issue_reports enable row level security;
    drop policy if exists qir_teacher_all on public.question_issue_reports;
    create policy qir_teacher_all on public.question_issue_reports
      for all to authenticated
      using (
        teacher_id = auth.uid()
        or teacher_id is null
        or exists (
          select 1 from public.students st
          where st.id = question_issue_reports.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        teacher_id = auth.uid()
        or teacher_id is null
        or exists (
          select 1 from public.students st
          where st.id = question_issue_reports.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  -- 11 bảng Danh mục / Giáo viên
  if to_regclass('public.classes') is not null then
    alter table public.classes enable row level security;
    drop policy if exists classes_teacher_all on public.classes;
    create policy classes_teacher_all on public.classes
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.class_members') is not null then
    alter table public.class_members enable row level security;
    drop policy if exists class_members_teacher_all on public.class_members;
    create policy class_members_teacher_all on public.class_members
      for all to authenticated
      using (
        exists (
          select 1 from public.classes c
          where c.id = class_members.class_id and c.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.classes c
          where c.id = class_members.class_id and c.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.score_checkpoints') is not null then
    alter table public.score_checkpoints enable row level security;
    drop policy if exists "Teacher manages own checkpoints" on public.score_checkpoints;
    create policy "Teacher manages own checkpoints" on public.score_checkpoints
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.student_score_checkpoints') is not null then
    alter table public.student_score_checkpoints enable row level security;
    drop policy if exists "Teacher manages score checkpoints of own students" on public.student_score_checkpoints;
    create policy "Teacher manages score checkpoints of own students" on public.student_score_checkpoints
      for all to authenticated
      using (
        exists (
          select 1 from public.students st
          where st.id = student_score_checkpoints.student_id and st.teacher_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students st
          where st.id = student_score_checkpoints.student_id and st.teacher_id = auth.uid()
        )
      );
  end if;

  if to_regclass('public.reading_books') is not null then
    alter table public.reading_books enable row level security;
    drop policy if exists "Teacher manages own reading books" on public.reading_books;
    create policy "Teacher manages own reading books" on public.reading_books
      for all to authenticated
      using (teacher_id is null or teacher_id = auth.uid())
      with check (teacher_id is null or teacher_id = auth.uid());
  end if;

  if to_regclass('public.reading_sections') is not null then
    alter table public.reading_sections enable row level security;
    drop policy if exists "Teacher manages sections of own reading books" on public.reading_sections;
    create policy "Teacher manages sections of own reading books" on public.reading_sections
      for all to authenticated
      using (
        exists (
          select 1 from public.reading_books b
          where b.id = reading_sections.book_id
            and (b.teacher_id is null or b.teacher_id = auth.uid())
        )
      )
      with check (
        exists (
          select 1 from public.reading_books b
          where b.id = reading_sections.book_id
            and (b.teacher_id is null or b.teacher_id = auth.uid())
        )
      );
  end if;

  if to_regclass('public.writing_tasks') is not null then
    alter table public.writing_tasks enable row level security;
    drop policy if exists writing_tasks_teacher_all on public.writing_tasks;
    create policy writing_tasks_teacher_all on public.writing_tasks
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.writing_error_tags') is not null then
    alter table public.writing_error_tags enable row level security;
    drop policy if exists writing_error_tags_teacher_all on public.writing_error_tags;
    create policy writing_error_tags_teacher_all on public.writing_error_tags
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.speaking_tasks') is not null then
    alter table public.speaking_tasks enable row level security;
    drop policy if exists speaking_tasks_teacher_all on public.speaking_tasks;
    drop policy if exists "Teacher manages own speaking_tasks" on public.speaking_tasks;
    create policy speaking_tasks_teacher_all on public.speaking_tasks
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.structure_clinics') is not null then
    alter table public.structure_clinics enable row level security;
    drop policy if exists structure_clinics_teacher_all on public.structure_clinics;
    create policy structure_clinics_teacher_all on public.structure_clinics
      for all to authenticated
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;

  if to_regclass('public.vocab_library') is not null then
    alter table public.vocab_library enable row level security;
    drop policy if exists "Authenticated teachers manage shared vocab library" on public.vocab_library;
    create policy "Authenticated teachers manage shared vocab library" on public.vocab_library
      for all to authenticated
      using (true)
      with check (true);
  end if;
end $$;

-- 5.B Xóa sạch toàn bộ policy dính anon/public & khóa 15 bảng Học sinh + 11 bảng Danh mục
do $$
declare
  v_table text;
  v_pol record;
  v_student_tables text[] := array[
    'error_bank',
    'vocab_cards',
    'vocab_game_sessions',
    'reading_submissions',
    'writing_submissions',
    'speaking_submissions',
    'speed_reading_attempts',
    'structure_clinic_submissions',
    'listening_redo_tasks',
    'listening_redo_submissions',
    'error_redo_tasks',
    'student_feedback_notifications',
    'student_tag_attempts',
    'student_tag_mastery',
    'question_issue_reports'
  ];
  v_catalog_tables text[] := array[
    'classes',
    'class_members',
    'score_checkpoints',
    'student_score_checkpoints',
    'reading_books',
    'reading_sections',
    'writing_tasks',
    'writing_error_tags',
    'speaking_tasks',
    'structure_clinics',
    'vocab_library'
  ];
begin
  -- Khóa 15 bảng Dữ liệu Học sinh: chỉ cho anon SELECT dòng có student_id = (SELECT public.current_student_id())
  foreach v_table in array v_student_tables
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
      execute format('grant select on table public.%I to anon', v_table);
      execute format('grant select, insert, update, delete on table public.%I to authenticated, service_role', v_table);

      execute format('drop policy if exists %I on public.%I', 'student_token_select_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for select to anon using (student_id = (select public.current_student_id()))',
        'student_token_select_' || v_table,
        v_table
      );
    end if;
  end loop;

  -- Khóa 11 bảng Danh mục / Giáo viên: thu hồi 100% quyền của PUBLIC & anon
  foreach v_table in array v_catalog_tables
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
end $$;

notify pgrst, 'reload schema';
