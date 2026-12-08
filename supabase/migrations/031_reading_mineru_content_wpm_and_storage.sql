-- ============================================================================
-- Migration 031: Nội dung Markdown từng chương (MinerU), Word Count,
-- Timed Reading WPM & Storage Bucket "reading-media" (ảnh minh họa WebP)
-- Idempotent 100% — Có thể chạy lại an toàn nhiều lần trên Supabase SQL Editor.
-- ============================================================================

-- 1) DDL-first: Thêm các cột lưu nội dung chương & WPM
alter table public.reading_sections
  add column if not exists content_markdown text;

alter table public.reading_sections
  add column if not exists word_count int not null default 0;

alter table public.reading_submissions
  add column if not exists reading_duration_seconds int not null default 0;

alter table public.reading_submissions
  add column if not exists reading_wpm int not null default 0;

-- 2) Khởi tạo Supabase Storage Bucket `reading-media` (Public đọc ảnh, Authenticated tải lên/xóa)
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'reading-media',
      'reading-media',
      true,
      5242880,
      array['image/webp', 'image/png', 'image/jpeg', 'image/gif']
    )
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists "Public read reading-media" on storage.objects;
    create policy "Public read reading-media"
      on storage.objects for select
      using (bucket_id = 'reading-media');

    drop policy if exists "Authenticated upload reading-media" on storage.objects;
    create policy "Authenticated upload reading-media"
      on storage.objects for insert
      to authenticated
      with check (bucket_id = 'reading-media');

    drop policy if exists "Authenticated update reading-media" on storage.objects;
    create policy "Authenticated update reading-media"
      on storage.objects for update
      to authenticated
      using (bucket_id = 'reading-media')
      with check (bucket_id = 'reading-media');

    drop policy if exists "Authenticated delete reading-media" on storage.objects;
    create policy "Authenticated delete reading-media"
      on storage.objects for delete
      to authenticated
      using (bucket_id = 'reading-media');
  end if;
exception
  when others then
    raise notice 'Bỏ qua tạo Storage policy tự động (không đủ quyền trên storage.objects): %', sqlerrm;
end $$;

-- 3) Cập nhật get_reading_book_detail (bảo toàn 100% logic ẩn đáp án từ 029 & 030)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_reading_book_detail'
  loop
    execute format('drop function if exists public.get_reading_book_detail(%s) cascade;', v_proc.args);
  end loop;
end $$;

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
    and (
      coalesce(v_student.is_test_student, false) = true
      or jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
      or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      or exists (
        select 1 from public.reading_submissions rsub
        where rsub.book_id = b.id and rsub.student_id = v_student.id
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
      'word_count', coalesce(s.word_count, 0)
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
      'level', v_book.level,
      'description', v_book.description,
      'cover_url', v_book.cover_url,
      'status', v_book.status,
      'show_answers_after_submit', coalesce(v_book.show_answers_after_submit, true),
      'assigned_student_ids', coalesce(v_book.assigned_student_ids, '[]'::jsonb),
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
