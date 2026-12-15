-- Quick answer-key grading for video worksheet MCQs + teacher-confirmed grading for open-ended questions.
-- Answer keys live strictly in video_worksheet_internal so unsubmitted students never see keys.

create table if not exists video_worksheet_internal.answer_keys (
  assignment_id uuid primary key references public.video_response_assignments(id) on delete cascade,
  keys jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists video_worksheet_internal.submission_grades (
  submission_id uuid primary key references public.video_response_submissions(id) on delete cascade,
  grades jsonb not null default '{}'::jsonb,
  confirmed_at timestamptz,
  updated_at timestamptz not null default now()
);

revoke all on table video_worksheet_internal.answer_keys, video_worksheet_internal.submission_grades from public, anon, authenticated;

create or replace function video_worksheet_internal.normalize_mcq_token(raw text)
returns text language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v text;
begin
  v := lower(btrim(regexp_replace(coalesce(raw, ''), '[[:space:]]+', ' ', 'g')));
  if v = '' then
    return '';
  end if;
  v := btrim(regexp_replace(v, '[\.\,\;\:\!\?]+$', ''));
  case v
    when 't' then return 'true';
    when 'f' then return 'false';
    when 'y' then return 'yes';
    when 'n' then return 'no';
    when 'ng' then return 'not given';
    when 'not-given' then return 'not given';
    when 'not_given' then return 'not given';
    else return v;
  end case;
end;
$$;

create or replace function video_worksheet_internal.extract_mcq_choice_letter(raw text)
returns text language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v text;
  m text[];
begin
  v := lower(btrim(regexp_replace(coalesce(raw, ''), '[[:space:]]+', ' ', 'g')));
  if v = '' then
    return null;
  end if;
  m := regexp_match(v, '^(?:\(([a-f])\)(?:[[:space:]]|$)|\[([a-f])\](?:[[:space:]]|$)|([a-f])(?:\.|[)\:]|[[:space:]]*[-–—])(?:[[:space:]]|$))');
  if m is not null then
    return coalesce(m[1], m[2], m[3]);
  end if;
  if v ~ '^[a-f]$' then
    return v;
  end if;
  return null;
end;
$$;

create or replace function video_worksheet_internal.match_mcq_answer(student_answer text, correct_answer text)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  norm_stu text;
  stu_letter text;
  token text;
  norm_key text;
  key_letter text;
begin
  if btrim(coalesce(student_answer, ''), E' \t\r\n\f') = ''
     or btrim(coalesce(correct_answer, ''), E' \t\r\n\f') = '' then
    return false;
  end if;

  norm_stu := video_worksheet_internal.normalize_mcq_token(student_answer);
  stu_letter := video_worksheet_internal.extract_mcq_choice_letter(student_answer);

  for token in select unnest(regexp_split_to_array(correct_answer, '\|')) loop
    norm_key := video_worksheet_internal.normalize_mcq_token(token);
    if norm_key = '' then
      continue;
    end if;
    if norm_stu = norm_key then
      return true;
    end if;
    if norm_key ~ '^[a-f]$' and stu_letter = norm_key then
      return true;
    end if;
    key_letter := video_worksheet_internal.extract_mcq_choice_letter(token);
    if key_letter is not null and norm_stu ~ '^[a-f]$' and key_letter = norm_stu then
      return true;
    end if;
  end loop;

  return false;
end;
$$;

create or replace function public.video_worksheet_teacher_get_answer_keys(p_assignment_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  teacher uuid := auth.uid();
  a public.video_response_assignments%rowtype;
  ak video_worksheet_internal.answer_keys%rowtype;
begin
  if teacher is null then
    raise exception 'Cần đăng nhập giáo viên.' using errcode='42501';
  end if;
  select * into a from public.video_response_assignments
  where id = p_assignment_id and teacher_id = teacher;
  if not found then
    raise exception 'Không tìm thấy bài video của bạn.' using errcode='42501';
  end if;
  select * into ak from video_worksheet_internal.answer_keys where assignment_id = a.id;
  return jsonb_build_object(
    'assignment_id', a.id,
    'keys', coalesce(ak.keys, '{}'::jsonb),
    'updated_at', ak.updated_at
  );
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
    clean_keys := clean_keys || jsonb_build_object(
      k, jsonb_build_object('kind', q_kind, 'correct_answer', ans)
    );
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

create or replace function public.video_worksheet_teacher_get_submission_grades(p_assignment_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  teacher uuid := auth.uid();
  a public.video_response_assignments%rowtype;
  ak video_worksheet_internal.answer_keys%rowtype;
  grade_map jsonb;
begin
  if teacher is null then
    raise exception 'Cần đăng nhập giáo viên.' using errcode='42501';
  end if;
  select * into a from public.video_response_assignments
  where id = p_assignment_id and teacher_id = teacher;
  if not found then
    raise exception 'Không tìm thấy bài video của bạn.' using errcode='42501';
  end if;

  select * into ak from video_worksheet_internal.answer_keys where assignment_id = a.id;
  select coalesce(
    jsonb_object_agg(
      v.id::text,
      jsonb_build_object(
        'grades', sg.grades,
        'confirmed_at', sg.confirmed_at,
        'updated_at', sg.updated_at
      )
    ),
    '{}'::jsonb
  )
  into grade_map
  from public.video_response_submissions v
  join video_worksheet_internal.submission_grades sg on sg.submission_id = v.id
  where v.assignment_id = a.id;

  return jsonb_build_object(
    'assignment_id', a.id,
    'answer_keys', coalesce(ak.keys, '{}'::jsonb),
    'submission_grades', coalesce(grade_map, '{}'::jsonb)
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
  q_kind text;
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
    if char_length(g_note) > 500 then
      raise exception 'Ghi chú từng câu tối đa 500 ký tự.' using errcode='22023';
    end if;

    q_kind := coalesce(ak_keys -> k ->> 'kind', 'open');
    if q_kind <> 'mcq' and g_status <> 'pending' and g_source = 'auto' then
      raise exception 'Câu tự luận phải được giáo viên chấm và xác nhận, không được chấm tự động.' using errcode='22023';
    end if;

    clean_grades := clean_grades || jsonb_build_object(
      k,
      case when g_note <> '' then
        jsonb_build_object('status', g_status, 'source', g_source, 'note', g_note)
      else
        jsonb_build_object('status', g_status, 'source', g_source)
      end
    );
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

    if q_kind = 'mcq' and ans_key is not null then
      if grade_entry is not null
         and coalesce(grade_entry ->> 'source', '') = 'teacher'
         and coalesce(grade_entry ->> 'status', '') in ('correct', 'partial', 'incorrect') then
        item_status := grade_entry ->> 'status';
        item_source := 'teacher';
      else
        item_status := case
          when video_worksheet_internal.match_mcq_answer(v.answers[idx + 1], ans_key) then 'correct'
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
      if item_note is not null then
        item_obj := item_obj || jsonb_build_object('note', item_note);
      end if;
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
      if item_note is not null then
        item_obj := item_obj || jsonb_build_object('note', item_note);
      end if;
      if sg.confirmed_at is not null and ans_key is not null then
        item_obj := item_obj || jsonb_build_object('reference_answer', ans_key);
      end if;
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
  public.video_worksheet_teacher_get_answer_keys(uuid),
  public.video_worksheet_teacher_save_answer_keys(uuid, jsonb),
  public.video_worksheet_teacher_get_submission_grades(uuid),
  public.video_worksheet_teacher_save_grading(uuid, jsonb, boolean, text),
  public.video_worksheet_student_get_grading(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.video_worksheet_teacher_get_answer_keys(uuid),
  public.video_worksheet_teacher_save_answer_keys(uuid, jsonb),
  public.video_worksheet_teacher_get_submission_grades(uuid),
  public.video_worksheet_teacher_save_grading(uuid, jsonb, boolean, text)
to authenticated;

grant execute on function
  public.video_worksheet_student_get_grading(uuid, uuid)
to anon, authenticated;

NOTIFY pgrst, 'reload schema';
