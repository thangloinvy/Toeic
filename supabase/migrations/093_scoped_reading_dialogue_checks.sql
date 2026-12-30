-- Resolve the PIN/session and book assignment once for either RPC. The helper
-- runs with its caller's privileges and is private to the delivery schema.
create or replace function delivery_internal.authorized_reading_book(
  p_pin text, p_book_id uuid, out learner_id uuid, out accessible_book public.reading_books
)
language plpgsql volatile set search_path = pg_catalog, public, extensions
as $$
declare
  v_student record;
begin
  if p_book_id is null then
    raise exception 'Thiếu book_id.';
  end if;

  learner_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select id, teacher_id, is_test_student into v_student
  from public.students
  where id = learner_id
  limit 1;

  if not found then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into accessible_book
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

  if not found then
    raise exception 'Không tìm thấy cuốn sách hoặc sách chưa được mở cho bạn.';
  end if;
end;
$$;
revoke all on function delivery_internal.authorized_reading_book(text,uuid) from public, anon, authenticated;

-- For a single check, restrict the window to the target section. Apply the ID
-- filter only after lead() so the next activity must still be its actual neighbour.
create or replace function delivery_internal.reading_dialogue_pairs(book uuid, target_ordering uuid)
returns table (ordering_id uuid, speakers_id uuid)
language sql stable set search_path = pg_catalog as $$
  with numbered as (
    select a.id, a.activity_type, a.grading_mode, a.payload,
      case when jsonb_typeof(a.payload->'items')='array' then a.payload->'items' else '[]'::jsonb end as items,
      concat_ws(' ',a.title,a.instruction) as prompt,
      substring(lower(a.title) from '(?:activity|exercise|bài)\s*([0-9]+)') as number,
      lead(a.id) over (partition by a.section_id order by a.sort_order,a.id) as following
    from public.reading_activities a
    join public.reading_sections s on s.id=a.section_id
    join public.reading_books b on b.id=s.book_id
    where b.id=book and b.content_kind is distinct from 'worksheet' and b.worksheet_class_id is null
      and (target_ordering is null or s.id = (
        select target.section_id from public.reading_activities target where target.id = target_ordering
      ))
  )
  select a.id, b.id from numbered a join numbered b on b.id=a.following and a.number=b.number
  where (target_ordering is null or a.id = target_ordering)
    and a.activity_type='ordering' and b.activity_type='multiple_choice'
    and a.grading_mode='auto' and b.grading_mode='auto'
    and a.prompt ~* '(\m(conversations?|dialogues?|dialogs?)\M|hội thoại|lời thoại|đoạn thoại|đối thoại)'
    and b.prompt ~* '(\mspeakers?\M|\mwho\s+(says?|said|speaks?|is (speaking|talking))\M|người nói|ai\s+(đã |đang )?nói|lời (thoại )?của ai)'
    -- Preserve separate exercises with illustrations, passages, or additional roles.
    and concat(a.payload->>'top_label',a.payload->>'bottom_label',b.payload->>'passage',
        b.payload->>'audio_url',b.payload->>'example_text')=''
    and jsonb_array_length(a.items)>=2 and jsonb_array_length(a.items)=jsonb_array_length(b.items)
    and not exists (select from jsonb_array_elements(a.items) line
      where coalesce(line->>'image_url','')<>'' or coalesce(btrim(line->>'text'),'')='')
    and not exists (select from jsonb_array_elements(b.items) q
      where q#>>'{options,1,text}' is null or q#>'{options,2}' is not null
        or concat(q#>>'{options,0,image_url}',q#>>'{options,1,image_url}')<>''
        or not (array[q#>>'{options,0,text}',q#>>'{options,1,text}'] @>
          array[b.items#>>'{0,options,0,text}',b.items#>>'{0,options,1,text}']));
$$;
revoke all on function delivery_internal.reading_dialogue_pairs(uuid,uuid) from public, anon, authenticated;

create or replace function delivery_internal.reading_dialogues(book uuid)
returns table (ordering_id uuid, speakers_id uuid)
language sql stable set search_path = pg_catalog as $$
  select * from delivery_internal.reading_dialogue_pairs(book, null);
$$;
revoke all on function delivery_internal.reading_dialogues(uuid) from public, anon, authenticated;

-- Keep the student projection from 092, including all worksheet and answer masks.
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
  v_access record;
  v_book public.reading_books%rowtype;
  v_sections jsonb;
  v_activities jsonb;
  v_submissions jsonb;
begin
  select * into v_access from delivery_internal.authorized_reading_book(p_pin, p_book_id);
  v_book := v_access.accessible_book;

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
      'dialogue_solved', case when d.ordering_id=a.id and coalesce(v_book.show_answers_after_submit,true)
        then (select coalesce(sub.answers->a.id::text=a.answer_key and sub.answers->other.id::text=other.answer_key,false)
          from public.reading_submissions sub join public.reading_activities other on other.id=d.speakers_id
          where sub.student_id=v_access.learner_id and sub.section_id=a.section_id and sub.status in ('submitted','reviewed')
            and a.answer_key is not null and other.answer_key is not null) end,
      'payload', case
        when d.ordering_id is not null then delivery_internal.dialogue_prompt(a.payload,
          case when a.id=d.ordering_id then 'text' else 'prompt' end)
        when (v_book.worksheet_class_id is not null or v_book.content_kind = 'worksheet')
          and a.activity_type = 'short_answer'
          and jsonb_typeof(a.payload -> 'questions') = 'array'
          and not (
            coalesce(v_book.show_answers_after_submit, true)
            and exists (
              select 1 from public.reading_submissions rsub
              where rsub.student_id = v_access.learner_id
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
              where rsub.student_id = v_access.learner_id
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
        when d.ordering_id is not null then null
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_access.learner_id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then a.answer_key
        else null
      end,
      'item_explanations', case
        when d.ordering_id is not null then '{}'::jsonb
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_access.learner_id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then coalesce(a.item_explanations, '{}'::jsonb)
        else '{}'::jsonb
      end,
      'possible_answers', case
        when d.ordering_id is not null then null
        when exists (
          select 1 from public.reading_submissions rsub
          where rsub.student_id = v_access.learner_id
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
        when d.ordering_id is not null then null
        when exists (
          select 1 from public.reading_submissions rsub
          where rsub.student_id = v_access.learner_id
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
  left join delivery_internal.reading_dialogues(v_book.id) d on a.id in (d.ordering_id,d.speakers_id)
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
  where sub.book_id = v_book.id and sub.student_id = v_access.learner_id;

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
      'assigned_student_ids', jsonb_build_array(v_access.learner_id),
      'created_at', v_book.created_at
    ),
    'sections', v_sections,
    'activities', v_activities,
    'submissions', v_submissions
  );
end;
$$;

revoke all on function public.get_reading_book_detail(text,uuid) from public;
grant execute on function public.get_reading_book_detail(text,uuid) to anon, authenticated, service_role;

-- Unlimited read-only attempts. The server resolves the companion activity itself.
-- Comparing the complete JSON documents returns only one verdict for the pair.
create or replace function public.check_reading_dialogue(
  p_book_id uuid, p_activity_id uuid, p_order jsonb, p_names jsonb, p_pin text default null
) returns boolean language plpgsql volatile security definer set search_path=pg_catalog,public,extensions as $$
declare
  matched boolean;
begin
  perform delivery_internal.authorized_reading_book(p_pin, p_book_id);
  if p_activity_id is null then raise exception 'Không thể kiểm tra hội thoại này.'; end if;

  select a.answer_key=p_order and b.answer_key=p_names into matched
  from delivery_internal.reading_dialogue_pairs(p_book_id, p_activity_id) d
  join public.reading_activities a on a.id=d.ordering_id
  join public.reading_activities b on b.id=d.speakers_id
  join public.reading_sections s on a.section_id=s.id
  where d.ordering_id=p_activity_id and coalesce(s.is_unlocked,true)
    and delivery_internal.reading_template_key_kind('ordering',a.payload,a.answer_key)='permutation'
    and jsonb_typeof(b.answer_key)='object' and b.answer_key<>'{}';
  if matched is null then raise exception 'Không thể kiểm tra hội thoại này.'; end if;
  return matched;
end;
$$;
revoke all on function public.check_reading_dialogue(uuid,uuid,jsonb,jsonb,text) from public;
grant execute on function public.check_reading_dialogue(uuid,uuid,jsonb,jsonb,text) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
