-- 083_wire_unified_distribution_access_rpcs.sql
-- Wires the unified single-source-of-truth access check
-- `worksheet_internal.can_access_reading_book(...)` into all 3 student RPCs
-- (`get_student_reading_books`, `get_reading_book_detail`, `save_student_reading_section`)
-- and exposes `content_kind` so library worksheets never leak into Extensive Reading.

-- 1. public.get_student_reading_books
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
          'content_kind', b.content_kind,
          'show_answers_after_submit', coalesce(b.show_answers_after_submit, true),
          'worksheet_class_id', b.worksheet_class_id,
          'assigned_student_ids', case
            when b.worksheet_class_id is not null or b.content_kind = 'worksheet'
              then jsonb_build_array(v_student.id)
            else coalesce(b.assigned_student_ids, '[]'::jsonb)
          end,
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
      and (
        public.is_student_assigned_via_distribution(b.teacher_id, b.id, v_student.id)
        or (
          b.worksheet_class_id is not null
          and worksheet_internal.assigned_to_student(b.worksheet_class_id, b.teacher_id, b.assigned_student_ids, v_student.id)
        )
        or (
          b.worksheet_class_id is null
          and (
            coalesce(v_student.is_test_student, false) = true
            or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
            or exists (
              select 1 from public.reading_submissions rsub
              where rsub.book_id = b.id and rsub.student_id = v_student.id
            )
          )
        )
      )
  ) sub_books;

  return v_result;
end;
$$;

revoke all on function public.get_student_reading_books(text) from public;
grant execute on function public.get_student_reading_books(text) to anon, authenticated, service_role;

-- 2. public.get_reading_book_detail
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
      or (
        b.worksheet_class_id is not null
        and worksheet_internal.assigned_to_student(b.worksheet_class_id, b.teacher_id, b.assigned_student_ids, v_student.id)
      )
      or (
        b.worksheet_class_id is null
        and (
          coalesce(v_student.is_test_student, false) = true
          or jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
          or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
          or exists (
            select 1 from public.reading_submissions rsub
            where rsub.book_id = b.id and rsub.student_id = v_student.id
          )
        )
      )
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
      'assigned_student_ids', case
        when v_book.worksheet_class_id is not null or v_book.content_kind = 'worksheet'
          then jsonb_build_array(v_student.id)
        else coalesce(v_book.assigned_student_ids, '[]'::jsonb)
      end,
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

-- 3. public.save_student_reading_section
create or replace function public.save_student_reading_section(
  p_pin text default null,
  p_book_id uuid default null,
  p_section_id uuid default null,
  p_answers jsonb default '{}'::jsonb,
  p_status text default 'in_progress',
  p_time_spent_seconds int default 0,
  p_reading_duration_seconds int default null,
  p_reading_wpm int default null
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
  v_section record;
  v_eval jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_has_manual boolean := false;
  v_next_grading_status text := 'auto_graded';
  v_reading_duration int := 0;
  v_reading_wpm int := 0;
  v_saved public.reading_submissions;
begin
  if p_book_id is null or p_section_id is null then
    raise exception 'Thiếu book_id hoặc section_id.';
  end if;

  if p_status not in ('in_progress', 'submitted') then
    raise exception 'Trạng thái lưu bài không hợp lệ.';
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

  select s.* into v_section
  from public.reading_sections s
  join public.reading_books b on b.id = s.book_id
  where s.id = p_section_id
    and s.book_id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      public.is_student_assigned_via_distribution(b.teacher_id, b.id, v_student.id)
      or b.worksheet_class_id is null
      or worksheet_internal.assigned_to_student(b.worksheet_class_id, b.teacher_id, b.assigned_student_ids, v_student.id)
    )
  limit 1 for share of b;

  if v_section is null then
    raise exception 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.';
  end if;

  if not coalesce(v_section.is_unlocked, true) then
    raise exception 'Mục bài tập này hiện đang khóa bởi giáo viên.';
  end if;

  v_eval := public._compute_reading_section_evaluation(
    p_section_id,
    coalesce(p_answers, '{}'::jsonb)
  );
  v_auto_score := coalesce((v_eval ->> 'auto_score')::int, 0);
  v_auto_total := coalesce((v_eval ->> 'auto_total')::int, 0);
  v_has_manual := coalesce((v_eval ->> 'has_manual')::boolean, false);

  v_next_grading_status := case
    when v_has_manual then 'pending_review'
    else 'auto_graded'
  end;

  v_reading_duration := greatest(0, coalesce(p_reading_duration_seconds, 0));
  if coalesce(v_section.word_count, 0) > 0 and v_reading_duration >= 5 then
    v_reading_wpm := least(
      1200,
      greatest(1, round((v_section.word_count::numeric / v_reading_duration::numeric) * 60)::int)
    );
  else
    v_reading_wpm := least(1200, greatest(0, coalesce(p_reading_wpm, 0)));
  end if;

  insert into public.reading_submissions (
    student_id,
    book_id,
    section_id,
    answers,
    auto_score,
    auto_total,
    status,
    grading_status,
    time_spent_seconds,
    reading_duration_seconds,
    reading_wpm,
    submitted_at,
    updated_at
  )
  values (
    v_student.id,
    p_book_id,
    p_section_id,
    coalesce(p_answers, '{}'::jsonb),
    v_auto_score,
    v_auto_total,
    p_status,
    v_next_grading_status,
    greatest(0, coalesce(p_time_spent_seconds, 0)),
    v_reading_duration,
    v_reading_wpm,
    case when p_status = 'submitted' then now() else null end,
    now()
  )
  on conflict (student_id, section_id)
  do update set
    answers = excluded.answers,
    auto_score = excluded.auto_score,
    auto_total = excluded.auto_total,
    status = case
      when public.reading_submissions.status = 'reviewed' and excluded.status = 'in_progress'
        then 'in_progress'
      else excluded.status
    end,
    grading_status = case
      when excluded.status = 'submitted' then excluded.grading_status
      else public.reading_submissions.grading_status
    end,
    time_spent_seconds = greatest(
      coalesce(public.reading_submissions.time_spent_seconds, 0),
      excluded.time_spent_seconds
    ),
    reading_duration_seconds = case
      when excluded.reading_duration_seconds > 0 then excluded.reading_duration_seconds
      else coalesce(public.reading_submissions.reading_duration_seconds, 0)
    end,
    reading_wpm = case
      when excluded.reading_duration_seconds > 0 and excluded.reading_wpm > 0 then excluded.reading_wpm
      when excluded.reading_wpm > 0 and coalesce(public.reading_submissions.reading_wpm, 0) = 0 then excluded.reading_wpm
      else coalesce(public.reading_submissions.reading_wpm, 0)
    end,
    submitted_at = case
      when excluded.status = 'submitted' then now()
      else public.reading_submissions.submitted_at
    end,
    updated_at = now()
  returning * into v_saved;

  return jsonb_build_object(
    'submission', jsonb_build_object(
      'id', v_saved.id,
      'student_id', v_saved.student_id,
      'book_id', v_saved.book_id,
      'section_id', v_saved.section_id,
      'answers', coalesce(v_saved.answers, '{}'::jsonb),
      'auto_score', coalesce(v_saved.auto_score, 0),
      'auto_total', coalesce(v_saved.auto_total, 0),
      'status', v_saved.status,
      'grading_status', coalesce(v_saved.grading_status, 'auto_graded'),
      'manual_evaluations', coalesce(v_saved.manual_evaluations, '{}'::jsonb),
      'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
      'reading_duration_seconds', coalesce(v_saved.reading_duration_seconds, 0),
      'reading_wpm', coalesce(v_saved.reading_wpm, 0),
      'teacher_feedback', v_saved.teacher_feedback,
      'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
      'submitted_at', v_saved.submitted_at,
      'reviewed_at', v_saved.reviewed_at,
      'teacher_reviewed_at', v_saved.teacher_reviewed_at,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

revoke all on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int, int, int) from public;
grant execute on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int, int, int) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
