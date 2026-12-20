-- ============================================================================
-- Migration 073: Khôi phục RPC submit_speed_reading_attempt bản chấm server-side (024)
--   Nguyên nhân thực tế trên production:
--     Sau baseline repair (000..032), hàm public.submit_speed_reading_attempt trên
--     Supabase vẫn giữ chữ ký cũ 11 tham số từ migration 002 (không có p_student_id,
--     p_quiz_answers, p_scan_answers) -> mọi lượt nộp bài Đọc nhanh đều bị HTTP 404
--     (PGRST202), khiến không có WPM nào được lưu vào public.speed_reading_attempts.
--   Giải pháp (idempotent 100%):
--     1) Xóa toàn bộ overload cũ của public.submit_speed_reading_attempt qua pg_proc.
--     2) Tạo lại duy nhất chữ ký chuẩn 12 tham số (chấm server-side 100% theo 024,
--        xác thực qua public.resolve_authorized_student_id).
--     3) Thu hồi quyền từ PUBLIC, cấp EXECUTE cho anon/authenticated/service_role.
--     4) Gọi NOTIFY pgrst, 'reload schema'.
-- ============================================================================

do $$
declare
  v_sig text;
begin
  for v_sig in
    select pg_catalog.format(
      '%I.%I(%s)',
      n.nspname,
      p.proname,
      pg_catalog.pg_get_function_identity_arguments(p.oid)
    )
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'submit_speed_reading_attempt'
  loop
    execute 'drop function if exists ' || v_sig;
  end loop;
end $$;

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

notify pgrst, 'reload schema';
