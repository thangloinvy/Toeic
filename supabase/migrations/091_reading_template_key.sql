-- The student needs the input format before submission, never the solution itself.
-- Keep this projection in sync with src/utils/readingTemplateKey.ts.
create or replace function delivery_internal.reading_bank_word(value text)
returns text language sql immutable strict set search_path = pg_catalog as $$
  select btrim(regexp_replace(btrim(regexp_replace(lower(translate(value,
    '’‘' || chr(96), repeat(chr(39), 3))), '\s+', ' ', 'g')), '[.!]+$', ''));
$$;

create or replace function delivery_internal.reading_template_key_kind(
  kind text, body jsonb, solution jsonb
) returns text language plpgsql immutable set search_path = pg_catalog as $$
declare
  ids text[];
  targets text[];
  provided text[];
  picks text[];
  result text;
begin
  if kind not in ('matching','ordering','fill_word_bank') or solution is null
    or solution in ('null','{}','[]') then return null; end if;

  if kind = 'ordering' then
    if jsonb_typeof(solution) <> 'array' or jsonb_typeof(body->'items') is distinct from 'array'
      then return 'incompatible'; end if;
    ids := array(select distinct item->>'id' from jsonb_array_elements(body->'items') item order by 1);
    provided := array(select value from jsonb_array_elements_text(solution) order by 1);
    return case when ids = provided and cardinality(ids) = jsonb_array_length(body->'items')
      then 'permutation' else 'incompatible' end;
  end if;

  if jsonb_typeof(solution) <> 'object' then return 'incompatible'; end if;
  if exists (select from jsonb_each(solution) where jsonb_typeof(value) <> 'string' or btrim(value #>> '{}') = '')
    then return 'incompatible'; end if;

  if kind = 'matching' then
    if jsonb_typeof(body->'left_items') is distinct from 'array'
      or jsonb_typeof(body->'right_items') is distinct from 'array' then return 'incompatible'; end if;
    ids := array(select distinct lower(btrim(item->>'id', ' .:()[]'))
      from jsonb_array_elements(body->'left_items') item order by 1);
    targets := array(select distinct lower(btrim(item->>'id', ' .:()[]'))
      from jsonb_array_elements(body->'right_items') item);
    provided := array(select lower(btrim(key, ' .:()[]')) from jsonb_each_text(solution) order by 1);
    picks := array(select distinct lower(btrim(value, ' .:()[]')) from jsonb_each_text(solution));
    if ids <> provided or '' = any(ids) or '' = any(targets) or cardinality(ids) <> jsonb_array_length(body->'left_items')
      or cardinality(targets) <> jsonb_array_length(body->'right_items') or not (picks <@ targets)
      then return 'incompatible'; end if;
    return case when cardinality(picks) = cardinality(ids) then 'one_to_one' else 'reusable' end;
  end if;

  if jsonb_typeof(body->'word_bank') is distinct from 'array' or body->'word_bank' = '[]'
    then return null; end if;
  if body->>'variant' = 'cloze_passage' and jsonb_typeof(body->'blank_ids') = 'array' then
    ids := array(select value from jsonb_array_elements_text(body->'blank_ids') order by 1);
  elsif jsonb_typeof(body->'items') = 'array' then
    ids := array(select item->>'id' from jsonb_array_elements(body->'items') item order by 1);
  else
    return 'incompatible';
  end if;
  provided := array(select key from jsonb_each(solution) order by 1);
  if ids <> provided then return 'incompatible'; end if;

  -- Count only unavoidable uses. An alternative in the bank is sufficient.
  with bank as (
    select delivery_internal.reading_bank_word(value) as word, count(*) as available
    from jsonb_array_elements_text(body->'word_bank') group by 1
  ), alternatives as (
    select entry.key, count(distinct bank.word) as options, min(bank.word) as choice
    from jsonb_each_text(solution) entry
    cross join lateral unnest(string_to_array(entry.value, '|')) candidate
    left join bank on bank.word <> '' and bank.word = delivery_internal.reading_bank_word(candidate)
    group by entry.key
  )
  select case
    when exists (select from alternatives where options = 0) then 'open_gap'
    when exists (select from alternatives join bank on choice = word where options = 1
      group by word, available having count(*) > available) then 'reusable'
    else 'bank' end into result;
  return result;
end;
$$;
revoke all on function delivery_internal.reading_bank_word(text),
  delivery_internal.reading_template_key_kind(text,jsonb,jsonb) from public, anon, authenticated;

-- Retain 088 authorization and masking, adding only template_key_kind to each activity.
create or replace function public.get_reading_book_detail(
  p_pin text default null,
  p_book_id uuid default null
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
  v_book record;
  v_sections jsonb;
  v_activities jsonb;
  v_submissions jsonb;
begin
  if p_book_id is null then
    raise exception 'Thiếu book_id.';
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

  select * into v_book
  from public.reading_books b
  where b.id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      public.is_student_assigned_via_distribution(b.teacher_id, b.id, v_student.id)
      or (not b.wave_only and (
        (b.worksheet_class_id is not null and
          worksheet_internal.assigned_to_student(b.worksheet_class_id,b.teacher_id,b.assigned_student_ids,v_student.id))
        or (b.worksheet_class_id is null and (
          coalesce(b.assigned_student_ids,'[]'::jsonb) ? v_student.id::text
          or (b.content_kind is distinct from 'worksheet' and (
            coalesce(v_student.is_test_student,false)
            or exists (select from public.reading_submissions prior where prior.book_id=b.id and prior.student_id=v_student.id)
            or coalesce(b.assigned_student_ids,'[]'::jsonb)='[]'::jsonb
          ))
        ))
      ))
    )
  limit 1;

  if v_book is null then
    raise exception 'Không tìm thấy cuốn sách hoặc sách chưa được mở cho bạn.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'book_id', s.book_id,
      'category', s.category,
      'title', s.title,
      'sort_order', s.sort_order,
      'is_unlocked', s.is_unlocked,
      'content_markdown', s.content_markdown,
      'word_count', coalesce(s.word_count, 0),
      'audio_url', s.audio_url,
      'audio_start_sec', s.audio_start_sec,
      'audio_end_sec', s.audio_end_sec
    ) order by s.sort_order asc
  ), '[]'::jsonb)
  into v_sections
  from public.reading_sections s
  where s.book_id = v_book.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'section_id', a.section_id,
      'sort_order', a.sort_order,
      'title', a.title,
      'instruction', a.instruction,
      'activity_type', a.activity_type,
      'grading_mode', a.grading_mode,
      'payload', case
        when (v_book.worksheet_class_id is not null or v_book.content_kind = 'worksheet')
          and a.activity_type = 'short_answer'
          and jsonb_typeof(a.payload -> 'questions') = 'array'
          and not (
            coalesce(v_book.show_answers_after_submit, true)
            and exists (
              select 1 from public.reading_submissions rsub
              where rsub.student_id = v_student.id
                and rsub.section_id = a.section_id
                and (
                  rsub.status = 'reviewed' or
                  (rsub.status = 'submitted' and rsub.grading_status = 'teacher_graded')
                )
            )
          )
        then jsonb_set(a.payload, '{questions}', (
          select coalesce(jsonb_agg(
            case when jsonb_typeof(q.item) = 'object' then q.item - 'sample_answer' else q.item end
            order by q.ord
          ), '[]'::jsonb)
          from jsonb_array_elements(a.payload -> 'questions') with ordinality as q(item, ord)
        ))
        when a.activity_type = 'multi_select'
          and jsonb_typeof(a.payload -> 'items') = 'array'
          and not (
            coalesce(v_book.show_answers_after_submit, true)
            and exists (
              select 1 from public.reading_submissions rsub
              where rsub.student_id = v_student.id
                and rsub.section_id = a.section_id
                and rsub.status in ('submitted', 'reviewed')
            )
          )
        then jsonb_set(
          coalesce(a.payload, '{}'::jsonb),
          '{items}',
          coalesce((
            select jsonb_agg(elem - 'correction' - 'evidence' - 'keywords')
            from jsonb_array_elements(a.payload -> 'items') as elem
          ), '[]'::jsonb)
        )
        else a.payload
      end,
      'allow_student_reference', coalesce(a.allow_student_reference, false),
      'template_key_kind', case when a.grading_mode = 'auto' then
        delivery_internal.reading_template_key_kind(a.activity_type, a.payload, a.answer_key) end,
      'has_answer_key', (a.answer_key is not null),
      'answer_key', case
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_student.id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then a.answer_key
        else null
      end,
      'item_explanations', case
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_student.id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then coalesce(a.item_explanations, '{}'::jsonb)
        else '{}'::jsonb
      end,
      'possible_answers', case
        when exists (
          select 1 from public.reading_submissions rsub
          where rsub.student_id = v_student.id
            and rsub.section_id = a.section_id
            and rsub.status in ('submitted', 'reviewed')
            and (
              a.grading_mode = 'auto'
              or coalesce(a.allow_student_reference, false) = true
              or rsub.status = 'reviewed'
              or coalesce(rsub.grading_status, 'auto_graded') = 'teacher_graded'
            )
        )
        then a.possible_answers
        else null
      end,
      'teacher_reference', case
        when exists (
          select 1 from public.reading_submissions rsub
          where rsub.student_id = v_student.id
            and rsub.section_id = a.section_id
            and rsub.status in ('submitted', 'reviewed')
            and (
              a.grading_mode = 'auto'
              or coalesce(a.allow_student_reference, false) = true
              or rsub.status = 'reviewed'
              or coalesce(rsub.grading_status, 'auto_graded') = 'teacher_graded'
            )
        )
        then a.teacher_reference
        else null
      end
    ) order by s.sort_order asc, a.sort_order asc
  ), '[]'::jsonb)
  into v_activities
  from public.reading_activities a
  join public.reading_sections s on s.id = a.section_id
  where s.book_id = v_book.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', sub.id,
      'student_id', sub.student_id,
      'book_id', sub.book_id,
      'section_id', sub.section_id,
      'answers', coalesce(sub.answers, '{}'::jsonb),
      'auto_score', coalesce(sub.auto_score, 0),
      'auto_total', coalesce(sub.auto_total, 0),
      'status', sub.status,
      'grading_status', coalesce(sub.grading_status, 'auto_graded'),
      'manual_evaluations', coalesce(sub.manual_evaluations, '{}'::jsonb),
      'time_spent_seconds', coalesce(sub.time_spent_seconds, 0),
      'reading_duration_seconds', coalesce(sub.reading_duration_seconds, 0),
      'reading_wpm', coalesce(sub.reading_wpm, 0),
      'teacher_feedback', sub.teacher_feedback,
      'teacher_item_notes', coalesce(sub.teacher_item_notes, '{}'::jsonb),
      'submitted_at', sub.submitted_at,
      'reviewed_at', sub.reviewed_at,
      'teacher_reviewed_at', sub.teacher_reviewed_at,
      'updated_at', sub.updated_at
    )
  ), '[]'::jsonb)
  into v_submissions
  from public.reading_submissions sub
  where sub.book_id = v_book.id and sub.student_id = v_student.id;

  return jsonb_build_object(
    'book', jsonb_build_object(
      'id', v_book.id,
      'title', v_book.title,
      'author', v_book.author,
      'level', v_book.level,
      'description', v_book.description,
      'cover_url', v_book.cover_url,
      'story_scene_url', v_book.story_scene_url,
      'story_scene_layers', v_book.story_scene_layers,
      'audio_url', v_book.audio_url,
      'status', v_book.status,
      'content_kind', v_book.content_kind,
      'show_answers_after_submit', coalesce(v_book.show_answers_after_submit, true),
      'worksheet_class_id', v_book.worksheet_class_id,
      'assigned_student_ids', jsonb_build_array(v_student.id),
      'created_at', v_book.created_at
    ),
    'sections', v_sections,
    'activities', v_activities,
    'submissions', v_submissions
  );
end;
$$;

notify pgrst, 'reload schema';
