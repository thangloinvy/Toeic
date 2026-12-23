-- 080: Video Worksheet Smart Grading (collocation/variant matching, 4-tier metadata,
-- inline corrected_answer & video_timestamp evidence, wider per-question note <= 1000 chars).
-- Preserves exact parameter lists and return types of all existing public RPCs.

create or replace function video_worksheet_internal.derive_prompt_collocation_variants(
  question_prompt text,
  correct_answer text
)
returns text[] language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  norm_key text;
  cleaned text;
  slash_pos integer;
  left_raw text;
  right_raw text;
  left_norm text;
  right_norm text;
  right_words text[];
  left_words text[];
  two_word_phrasals text[] := array[
    'go on', 'go through', 'fight against', 'give up', 'look for',
    'take part', 'put on', 'get over', 'set up', 'carry out', 'work out',
    'give away', 'find out', 'turn on', 'turn off', 'look after', 'run out'
  ];
  drop_count integer;
  suffix text;
  prefix text;
  idx integer;
  out_variants text[] := '{}'::text[];
begin
  norm_key := video_worksheet_internal.normalize_mcq_token(correct_answer);
  if norm_key = '' or question_prompt is null or btrim(question_prompt) = '' then
    return out_variants;
  end if;

  cleaned := regexp_replace(question_prompt, '\[\[answer(?::[0-9]+(?::image)?)?\]\]', '', 'g');
  cleaned := regexp_replace(cleaned, '[*_`]', '', 'g');
  cleaned := regexp_replace(cleaned, '^(?:(?:câu|q)\s*)?\d{1,2}\s*[.):\-]\s*', '', 'i');
  cleaned := btrim(regexp_replace(cleaned, '[[:space:]]+', ' ', 'g'));
  cleaned := btrim(regexp_replace(cleaned, '[\.\,\;\:\!\?…]+$', ''));

  slash_pos := strpos(cleaned, ' / ');
  if slash_pos <= 0 then
    return out_variants;
  end if;

  left_raw := btrim(substr(cleaned, 1, slash_pos - 1));
  right_raw := btrim(substr(cleaned, slash_pos + 3));
  left_norm := video_worksheet_internal.normalize_mcq_token(left_raw);
  right_norm := video_worksheet_internal.normalize_mcq_token(right_raw);

  if left_norm = '' or right_norm = '' then
    return out_variants;
  end if;

  -- Case 1: Key matches the start of the RIGHT side (e.g. "give / go through chemotherapy", key = "go through")
  if right_norm like (norm_key || ' %') then
    left_words := regexp_split_to_array(left_norm, '\s+');
    if coalesce(array_length(left_words, 1), 0) <= 3 then
      out_variants := array_append(out_variants, right_norm);
    end if;
  end if;

  -- Case 2: Key matches the LEFT side (or suffix of LEFT side) (e.g. "give / do your time", key = "give")
  if left_norm = norm_key or left_norm like ('% ' || norm_key) then
    right_words := regexp_split_to_array(right_norm, '\s+');
    if coalesce(array_length(right_words, 1), 0) >= 2 then
      drop_count := 1;
      if array_length(right_words, 1) >= 3
         and (right_words[1] || ' ' || right_words[2]) = any(two_word_phrasals) then
        drop_count := 2;
      end if;
      if array_length(right_words, 1) > drop_count then
        suffix := array_to_string(right_words[(drop_count + 1):array_length(right_words, 1)], ' ');
        prefix := '';
        if left_norm <> norm_key then
          idx := length(left_norm) - length(norm_key);
          if idx > 0 then
            prefix := btrim(substr(left_norm, 1, idx)) || ' ';
          end if;
        end if;
        out_variants := array_append(out_variants, btrim(prefix || norm_key || ' ' || suffix));
      end if;
    end if;
  end if;

  return out_variants;
end;
$$;

create or replace function video_worksheet_internal.match_mcq_answer_with_context(
  student_answer text,
  correct_answer text,
  question_prompt text default null,
  accepted_variants jsonb default null
)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  norm_stu text;
  variant_val text;
  derived text[];
  tok text;
begin
  if video_worksheet_internal.match_mcq_answer(student_answer, correct_answer) then
    return true;
  end if;

  norm_stu := video_worksheet_internal.normalize_mcq_token(student_answer);
  if norm_stu = '' then
    return false;
  end if;

  if accepted_variants is not null and jsonb_typeof(accepted_variants) = 'array' then
    for variant_val in select jsonb_array_elements_text(accepted_variants) loop
      if video_worksheet_internal.normalize_mcq_token(variant_val) = norm_stu then
        return true;
      end if;
    end loop;
  end if;

  if question_prompt is not null and btrim(question_prompt) <> '' then
    for tok in select unnest(regexp_split_to_array(coalesce(correct_answer, ''), '[|/]')) loop
      if btrim(tok) = '' then
        continue;
      end if;
      derived := video_worksheet_internal.derive_prompt_collocation_variants(question_prompt, tok);
      if norm_stu = any(derived) then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;

create or replace function public.video_worksheet_teacher_save_answer_keys(
  p_assignment_id uuid,
  p_keys jsonb
)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  teacher uuid := auth.uid();
  a public.video_response_assignments%rowtype;
  q_count integer;
  k text;
  v jsonb;
  idx integer;
  q_kind text;
  ans text;
  g_tier text;
  raw_variants jsonb;
  clean_variants jsonb;
  v_item text;
  entry_obj jsonb;
  clean_keys jsonb := '{}'::jsonb;
  saved video_worksheet_internal.answer_keys%rowtype;
begin
  if teacher is null then
    raise exception 'Cần đăng nhập giáo viên.' using errcode='42501';
  end if;
  select * into a from public.video_response_assignments
  where id = p_assignment_id and teacher_id = teacher for update;
  if not found then
    raise exception 'Không tìm thấy bài video của bạn.' using errcode='42501';
  end if;
  if p_keys is null or jsonb_typeof(p_keys) <> 'object' then
    raise exception 'Dữ liệu đáp án không hợp lệ.' using errcode='22023';
  end if;

  q_count := cardinality(a.questions);
  for k, v in select * from jsonb_each(p_keys) loop
    if k !~ '^(0|[1-9][0-9]*)$' then
      raise exception 'Chỉ mục câu hỏi trong đáp án không hợp lệ.' using errcode='22023';
    end if;
    idx := k::integer;
    if idx < 0 or idx >= q_count then
      raise exception 'Vị trí câu hỏi vượt quá số câu của bài.' using errcode='22023';
    end if;
    if jsonb_typeof(v) <> 'object' then
      raise exception 'Định dạng từng đáp án không hợp lệ.' using errcode='22023';
    end if;
    q_kind := v->>'kind';
    if q_kind is null or q_kind not in ('mcq', 'open') then
      raise exception 'Loại câu hỏi phải là trắc nghiệm (mcq) hoặc tự luận (open).' using errcode='22023';
    end if;
    if coalesce(jsonb_typeof(v->'correct_answer'), 'null') not in ('string', 'null') then
      raise exception 'Đáp án phải là chuỗi văn bản.' using errcode='22023';
    end if;
    ans := btrim(coalesce(v->>'correct_answer', ''), E' \t\r\n\f');
    if char_length(ans) > 2000 then
      raise exception 'Mỗi đáp án tối đa 2.000 ký tự.' using errcode='22023';
    end if;
    if q_kind = 'mcq' and ans = '' then
      raise exception 'Câu trắc nghiệm cần có đáp án đúng để chấm nhanh.' using errcode='22023';
    end if;

    entry_obj := jsonb_build_object('kind', q_kind, 'correct_answer', ans);

    g_tier := nullif(btrim(coalesce(v->>'grading_tier', '')), '');
    if g_tier is not null then
      if g_tier not in ('exact', 'variant', 'semantic', 'creative') then
        raise exception 'Chế độ chấm không hợp lệ.' using errcode='22023';
      end if;
      entry_obj := entry_obj || jsonb_build_object('grading_tier', g_tier);
    end if;

    raw_variants := v->'accepted_variants';
    if raw_variants is not null and jsonb_typeof(raw_variants) <> 'null' then
      if jsonb_typeof(raw_variants) <> 'array' then
        raise exception 'Danh sách biến thể phải là mảng chuỗi.' using errcode='22023';
      end if;
      if jsonb_array_length(raw_variants) > 20 then
        raise exception 'Mỗi câu tối đa 20 biến thể đáp án.' using errcode='22023';
      end if;
      clean_variants := '[]'::jsonb;
      for v_item in select jsonb_array_elements_text(raw_variants) loop
        v_item := btrim(coalesce(v_item, ''), E' \t\r\n\f');
        if v_item = '' then
          continue;
        end if;
        if char_length(v_item) > 300 then
          raise exception 'Mỗi biến thể đáp án tối đa 300 ký tự.' using errcode='22023';
        end if;
        clean_variants := clean_variants || jsonb_build_array(v_item);
      end loop;
      if jsonb_array_length(clean_variants) > 0 then
        entry_obj := entry_obj || jsonb_build_object('accepted_variants', clean_variants);
      end if;
    end if;

    clean_keys := clean_keys || jsonb_build_object(k, entry_obj);
  end loop;

  insert into video_worksheet_internal.answer_keys(assignment_id, keys, updated_at)
  values (a.id, clean_keys, now())
  on conflict (assignment_id) do update
    set keys = excluded.keys,
        updated_at = excluded.updated_at
  returning * into saved;

  return jsonb_build_object(
    'assignment_id', saved.assignment_id,
    'keys', saved.keys,
    'updated_at', saved.updated_at
  );
end;
$$;

create or replace function public.video_worksheet_teacher_save_grading(
  p_submission_id uuid,
  p_grades jsonb,
  p_confirm boolean default false,
  p_feedback text default null
)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  teacher uuid := auth.uid();
  v public.video_response_submissions%rowtype;
  a public.video_response_assignments%rowtype;
  ak_keys jsonb := '{}'::jsonb;
  q_count integer;
  k text;
  g jsonb;
  idx integer;
  g_status text;
  g_source text;
  g_note text;
  g_corrected text;
  g_ts numeric;
  q_kind text;
  g_obj jsonb;
  clean_grades jsonb := '{}'::jsonb;
  saved_sg video_worksheet_internal.submission_grades%rowtype;
  fb text;
begin
  if teacher is null then
    raise exception 'Cần đăng nhập giáo viên.' using errcode='42501';
  end if;

  select v0.* into v
  from public.video_response_submissions v0
  join public.video_response_assignments a0 on a0.id = v0.assignment_id and a0.teacher_id = teacher
  join public.students s0 on s0.id = v0.student_id and s0.teacher_id = a0.teacher_id
  where v0.id = p_submission_id
  for update of v0;
  if not found then
    raise exception 'Không tìm thấy bài nộp của bạn.' using errcode='42501';
  end if;

  select * into strict a from public.video_response_assignments where id = v.assignment_id;
  select coalesce(keys, '{}'::jsonb) into ak_keys
  from video_worksheet_internal.answer_keys where assignment_id = a.id;
  ak_keys := coalesce(ak_keys, '{}'::jsonb);

  if p_grades is null or jsonb_typeof(p_grades) <> 'object' then
    raise exception 'Dữ liệu chấm điểm không hợp lệ.' using errcode='22023';
  end if;

  q_count := cardinality(a.questions);
  for k, g in select * from jsonb_each(p_grades) loop
    if k !~ '^(0|[1-9][0-9]*)$' then
      raise exception 'Chỉ mục câu chấm không hợp lệ.' using errcode='22023';
    end if;
    idx := k::integer;
    if idx < 0 or idx >= q_count then
      raise exception 'Vị trí câu chấm vượt quá số câu của bài.' using errcode='22023';
    end if;
    if jsonb_typeof(g) <> 'object' then
      raise exception 'Định dạng kết quả chấm không hợp lệ.' using errcode='22023';
    end if;
    g_status := g->>'status';
    g_source := g->>'source';
    if g_status is null or g_status not in ('pending', 'correct', 'partial', 'incorrect') then
      raise exception 'Trạng thái chấm không hợp lệ.' using errcode='22023';
    end if;
    if g_source is null or g_source not in ('auto', 'teacher') then
      raise exception 'Nguồn chấm phải là auto hoặc teacher.' using errcode='22023';
    end if;
    if coalesce(jsonb_typeof(g->'note'), 'null') not in ('string', 'null') then
      raise exception 'Ghi chú câu trả lời phải là chuỗi văn bản.' using errcode='22023';
    end if;
    g_note := btrim(coalesce(g->>'note', ''), E' \t\r\n\f');
    if char_length(g_note) > 1000 then
      raise exception 'Ghi chú từng câu tối đa 1.000 ký tự.' using errcode='22023';
    end if;

    if coalesce(jsonb_typeof(g->'corrected_answer'), 'null') not in ('string', 'null') then
      raise exception 'Câu sửa trực tiếp phải là chuỗi văn bản.' using errcode='22023';
    end if;
    g_corrected := btrim(coalesce(g->>'corrected_answer', ''), E' \t\r\n\f');
    if char_length(g_corrected) > 2000 then
      raise exception 'Câu sửa trực tiếp tối đa 2.000 ký tự.' using errcode='22023';
    end if;

    g_ts := null;
    if g ? 'video_timestamp' and jsonb_typeof(g->'video_timestamp') <> 'null' then
      if jsonb_typeof(g->'video_timestamp') <> 'number' then
        raise exception 'Mốc thời gian video phải là số giây.' using errcode='22023';
      end if;
      g_ts := (g->>'video_timestamp')::numeric;
      if g_ts < 0 or g_ts > 86400 then
        raise exception 'Mốc thời gian video phải nằm trong khoảng 0–86.400 giây.' using errcode='22023';
      end if;
    end if;

    q_kind := coalesce(ak_keys -> k ->> 'kind', 'open');
    if q_kind <> 'mcq' and g_status <> 'pending' and g_source = 'auto' then
      raise exception 'Câu tự luận phải được giáo viên chấm và xác nhận, không được chấm tự động.' using errcode='22023';
    end if;

    g_obj := jsonb_build_object('status', g_status, 'source', g_source);
    if g_note <> '' then
      g_obj := g_obj || jsonb_build_object('note', g_note);
    end if;
    if g_corrected <> '' then
      g_obj := g_obj || jsonb_build_object('corrected_answer', g_corrected);
    end if;
    if g_ts is not null then
      g_obj := g_obj || jsonb_build_object('video_timestamp', floor(g_ts)::integer);
    end if;

    clean_grades := clean_grades || jsonb_build_object(k, g_obj);
  end loop;

  if coalesce(p_confirm, false) then
    for idx in 0 .. q_count - 1 loop
      if idx = any(coalesce(v.hidden_answer_indexes, '{}'::integer[])) then
        continue;
      end if;
      q_kind := coalesce(ak_keys -> (idx::text) ->> 'kind', 'open');
      if q_kind <> 'mcq' then
        g := clean_grades -> (idx::text);
        if g is null or coalesce(g->>'source', '') <> 'teacher'
           or coalesce(g->>'status', '') not in ('correct', 'partial', 'incorrect') then
          raise exception 'Vui lòng chấm và xác nhận tất cả các câu tự luận trước khi hoàn tất.' using errcode='22023';
        end if;
      end if;
    end loop;
  end if;

  insert into video_worksheet_internal.submission_grades(submission_id, grades, confirmed_at, updated_at)
  values (
    v.id,
    clean_grades,
    case when coalesce(p_confirm, false) then now() else null end,
    now()
  )
  on conflict (submission_id) do update
    set grades = excluded.grades,
        confirmed_at = excluded.confirmed_at,
        updated_at = excluded.updated_at
  returning * into saved_sg;

  if p_feedback is not null then
    fb := nullif(btrim(p_feedback, E' \t\r\n\f'), '');
    if fb is not null and char_length(fb) > 5000 then
      raise exception 'Nhận xét tối đa 5.000 ký tự.' using errcode='22023';
    end if;
    if fb is not null then
      update public.video_response_submissions
      set feedback = fb,
          reviewed_at = now()
      where id = v.id
      returning * into v;
    elsif coalesce(p_confirm, false) then
      update public.video_response_submissions
      set reviewed_at = coalesce(reviewed_at, now())
      where id = v.id
      returning * into v;
    end if;
  elsif coalesce(p_confirm, false) then
    update public.video_response_submissions
    set reviewed_at = coalesce(reviewed_at, now())
    where id = v.id
    returning * into v;
  end if;

  return jsonb_build_object(
    'submission_id', saved_sg.submission_id,
    'grades', saved_sg.grades,
    'confirmed_at', saved_sg.confirmed_at,
    'updated_at', saved_sg.updated_at,
    'feedback', v.feedback,
    'reviewed_at', v.reviewed_at
  );
end;
$$;

create or replace function public.video_worksheet_student_get_grading(
  p_assignment_id uuid,
  p_expected_student_id uuid
)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  student uuid := public.current_student_id();
  a public.video_response_assignments;
  v public.video_response_submissions%rowtype;
  ak_keys jsonb := '{}'::jsonb;
  sg video_worksheet_internal.submission_grades%rowtype;
  items jsonb := '{}'::jsonb;
  q_count integer;
  idx integer;
  idx_text text;
  key_entry jsonb;
  grade_entry jsonb;
  q_kind text;
  ans_key text;
  item_status text;
  item_source text;
  item_note text;
  item_corrected text;
  item_ts integer;
  item_obj jsonb;
begin
  if student is null or student is distinct from p_expected_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS' using errcode='42501';
  end if;

  a := video_worksheet_internal.eligible_student_assignment(p_assignment_id, p_expected_student_id);

  select * into v from public.video_response_submissions
  where assignment_id = a.id and student_id = p_expected_student_id;
  if not found then
    return null;
  end if;

  select coalesce(keys, '{}'::jsonb) into ak_keys
  from video_worksheet_internal.answer_keys where assignment_id = a.id;
  ak_keys := coalesce(ak_keys, '{}'::jsonb);

  select * into sg from video_worksheet_internal.submission_grades where submission_id = v.id;

  q_count := cardinality(a.questions);
  for idx in 0 .. q_count - 1 loop
    if idx = any(coalesce(v.hidden_answer_indexes, '{}'::integer[])) then
      continue;
    end if;
    idx_text := idx::text;
    key_entry := ak_keys -> idx_text;
    grade_entry := case when sg.submission_id is not null then sg.grades -> idx_text else null end;
    q_kind := coalesce(key_entry ->> 'kind', 'open');
    ans_key := nullif(btrim(coalesce(key_entry ->> 'correct_answer', ''), E' \t\r\n\f'), '');
    item_note := nullif(btrim(coalesce(grade_entry ->> 'note', ''), E' \t\r\n\f'), '');
    item_corrected := nullif(btrim(coalesce(grade_entry ->> 'corrected_answer', ''), E' \t\r\n\f'), '');
    item_ts := case
      when grade_entry is not null and jsonb_typeof(grade_entry -> 'video_timestamp') = 'number'
        then floor((grade_entry ->> 'video_timestamp')::numeric)::integer
      else null
    end;

    if q_kind = 'mcq' and ans_key is not null then
      if grade_entry is not null
         and coalesce(grade_entry ->> 'source', '') = 'teacher'
         and coalesce(grade_entry ->> 'status', '') in ('correct', 'partial', 'incorrect') then
        item_status := grade_entry ->> 'status';
        item_source := 'teacher';
      else
        item_status := case
          when video_worksheet_internal.match_mcq_answer_with_context(
            v.answers[idx + 1],
            ans_key,
            a.questions[idx + 1],
            key_entry -> 'accepted_variants'
          ) then 'correct'
          else 'incorrect'
        end;
        item_source := 'auto';
      end if;
      item_obj := jsonb_build_object(
        'kind', 'mcq',
        'status', item_status,
        'source', item_source,
        'correct_answer', ans_key
      );
    else
      if grade_entry is not null
         and coalesce(grade_entry ->> 'source', '') = 'teacher'
         and coalesce(grade_entry ->> 'status', '') in ('correct', 'partial', 'incorrect') then
        item_status := grade_entry ->> 'status';
      else
        item_status := 'pending';
      end if;
      item_obj := jsonb_build_object(
        'kind', 'open',
        'status', item_status,
        'source', 'teacher'
      );
      if sg.confirmed_at is not null and ans_key is not null then
        item_obj := item_obj || jsonb_build_object('reference_answer', ans_key);
      end if;
    end if;

    if item_note is not null then
      item_obj := item_obj || jsonb_build_object('note', item_note);
    end if;
    if item_corrected is not null then
      item_obj := item_obj || jsonb_build_object('corrected_answer', item_corrected);
    end if;
    if item_ts is not null then
      item_obj := item_obj || jsonb_build_object('video_timestamp', item_ts);
    end if;

    items := items || jsonb_build_object(idx_text, item_obj);
  end loop;

  return jsonb_build_object(
    'submission_id', v.id,
    'confirmed_at', sg.confirmed_at,
    'items', items
  );
end;
$$;

revoke all on function
  video_worksheet_internal.derive_prompt_collocation_variants(text, text),
  video_worksheet_internal.match_mcq_answer_with_context(text, text, text, jsonb),
  public.video_worksheet_teacher_save_answer_keys(uuid, jsonb),
  public.video_worksheet_teacher_save_grading(uuid, jsonb, boolean, text),
  public.video_worksheet_student_get_grading(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.video_worksheet_teacher_save_answer_keys(uuid, jsonb),
  public.video_worksheet_teacher_save_grading(uuid, jsonb, boolean, text)
to authenticated;

grant execute on function
  public.video_worksheet_student_get_grading(uuid, uuid)
to anon, authenticated;

notify pgrst, 'reload schema';
