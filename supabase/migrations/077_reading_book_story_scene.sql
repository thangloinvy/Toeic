-- Migration 077: Reading book author, dynamic StoryScene URL & Motion v4.3 layered assets
-- Supports Design System v4.1–v4.3 per-student dynamic Explore StoryScene (TeacherScene -> FallbackCover -> FallbackTitle)
-- 100% idempotent & preserves existing RPC signatures and grants.

alter table public.reading_books
  add column if not exists author text,
  add column if not exists story_scene_url text,
  add column if not exists story_scene_layers jsonb;

-- 1. Update public.get_student_reading_books to include author, story_scene_url, story_scene_layers
create or replace function public.get_student_reading_books(
  p_pin text default null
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
  v_result jsonb;
begin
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

  select coalesce(jsonb_agg(book_item order by created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.created_at,
      jsonb_build_object(
        'book', jsonb_build_object(
          'id', b.id,
          'title', b.title,
          'author', b.author,
          'level', b.level,
          'description', b.description,
          'cover_url', b.cover_url,
          'story_scene_url', b.story_scene_url,
          'story_scene_layers', b.story_scene_layers,
          'status', b.status,
          'show_answers_after_submit', coalesce(b.show_answers_after_submit, true),
          'worksheet_class_id', b.worksheet_class_id,
          'assigned_student_ids', case when b.worksheet_class_id is not null then jsonb_build_array(v_student.id)
            else coalesce(b.assigned_student_ids, '[]'::jsonb) end,
          'created_at', b.created_at
        ),
        'total_sections', (
          select count(*)::int from public.reading_sections rs where rs.book_id = b.id
        ),
        'completed_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status in ('submitted', 'reviewed')
        ),
        'reviewed_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status = 'reviewed'
        ),
        'in_progress_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status = 'in_progress'
        ),
        'redo_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and jsonb_typeof(rsub.teacher_item_notes) = 'object'
            and coalesce(rsub.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
        ),
        'redo_sections_count', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and jsonb_typeof(rsub.teacher_item_notes) = 'object'
            and coalesce(rsub.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
        ),
        'redo_section_titles', coalesce((
          select jsonb_agg(rs.title order by rs.sort_order asc, rs.id asc)
          from public.reading_submissions rsub
          join public.reading_sections rs on rs.id = rsub.section_id
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and jsonb_typeof(rsub.teacher_item_notes) = 'object'
            and coalesce(rsub.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
        ), '[]'::jsonb),
        'next_section_title', (
          select rs.title
          from public.reading_sections rs
          left join public.reading_submissions rsub
            on rsub.section_id = rs.id and rsub.student_id = v_student.id
          where rs.book_id = b.id
            and (
              rsub.id is null
              or rsub.status = 'in_progress'
              or (
                jsonb_typeof(rsub.teacher_item_notes) = 'object'
                and coalesce(rsub.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
              )
            )
          order by
            case
              when jsonb_typeof(rsub.teacher_item_notes) = 'object'
                and coalesce(rsub.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
                then 0
              when rsub.status = 'in_progress' then 1
              else 2
            end,
            rs.sort_order asc,
            rs.id asc
          limit 1
        ),
        'latest_teacher_note', (
          select nullif(trim(coalesce(rsub.teacher_feedback, '')), '')
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and nullif(trim(coalesce(rsub.teacher_feedback, '')), '') is not null
          order by coalesce(rsub.reviewed_at, rsub.updated_at) desc
          limit 1
        ),
        'section_progress', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'section_id', rsub.section_id,
              'status', rsub.status,
              'auto_score', coalesce(rsub.auto_score, 0),
              'auto_total', coalesce(rsub.auto_total, 0),
              'time_spent_seconds', coalesce(rsub.time_spent_seconds, 0),
              'submitted_at', rsub.submitted_at,
              'reviewed_at', rsub.reviewed_at
            )
          )
          from public.reading_submissions rsub
          where rsub.book_id = b.id and rsub.student_id = v_student.id
        ), '[]'::jsonb)
      ) as book_item
    from public.reading_books b
    where b.status = 'published'
      and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
      and case when b.worksheet_class_id is not null then
        worksheet_internal.assigned_to_student(b.worksheet_class_id, b.teacher_id, b.assigned_student_ids, v_student.id)
      else (
        coalesce(v_student.is_test_student, false) = true
        or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
        or exists (
          select 1 from public.reading_submissions rsub
          where rsub.book_id = b.id and rsub.student_id = v_student.id
        )
      ) end
  ) sub_books;

  return v_result;
end;
$$;

revoke all on function public.get_student_reading_books(text) from public;
grant execute on function public.get_student_reading_books(text) to anon, authenticated, service_role;

-- 2. Update public.get_reading_book_detail to include author, story_scene_url, story_scene_layers
create or replace function public.get_reading_book_detail(
  p_pin text default null,
  p_book_id uuid default null
)
returns jsonb
language plpgsql
stable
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
    and case when b.worksheet_class_id is not null then
      worksheet_internal.assigned_to_student(b.worksheet_class_id, b.teacher_id, b.assigned_student_ids, v_student.id)
    else (
      coalesce(v_student.is_test_student, false) = true
      or jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
      or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      or exists (
        select 1 from public.reading_submissions rsub
        where rsub.book_id = b.id and rsub.student_id = v_student.id
      )
    ) end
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
        when v_book.worksheet_class_id is not null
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
      'show_answers_after_submit', coalesce(v_book.show_answers_after_submit, true),
      'worksheet_class_id', v_book.worksheet_class_id,
      'assigned_student_ids', case when v_book.worksheet_class_id is not null then jsonb_build_array(v_student.id)
        else coalesce(v_book.assigned_student_ids, '[]'::jsonb) end,
      'created_at', v_book.created_at
    ),
    'sections', v_sections,
    'activities', v_activities,
    'submissions', v_submissions
  );
end;
$$;

revoke all on function public.get_reading_book_detail(text, uuid) from public;
grant execute on function public.get_reading_book_detail(text, uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
