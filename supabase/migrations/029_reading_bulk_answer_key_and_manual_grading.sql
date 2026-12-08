-- ============================================================================
-- MIGRATION 029: Extensive Reading Bulk Answer Key & Dual Auto + Manual Grading
-- ============================================================================
-- Idempotent 100%, strict RLS / SECURITY DEFINER compliance:
-- 1. Mở rộng reading_activities (item_explanations, possible_answers,
--    teacher_reference, allow_student_reference, grading_mode hỗ trợ 'manual').
-- 2. Mở rộng reading_submissions (grading_status: 'auto_graded' | 'pending_review' |
--    'teacher_graded', manual_evaluations, teacher_reviewed_at).
-- 3. Cập nhật save_student_reading_section & get_reading_book_detail:
--    - Auto chấm 100% server-side; manual -> 'pending_review' (không chấm 0/Sai, không vào error_bank).
--    - Ẩn hoàn toàn answer_key + possible_answers + teacher_reference trước khi nộp.
--    - Sau khi nộp, chỉ lộ possible_answers/teacher_reference câu manual khi GV đã chấm xong
--      hoặc khi GV bật allow_student_reference = true.
-- 4. RPC teacher_bulk_apply_reading_answer_key (atomic update + auto-scaffold + regrade auto-only).
-- 5. RPC teacher_grade_reading_submission (lưu đánh giá từng câu manual + nhận xét).
-- ============================================================================

-- ============================================================================
-- 1) MỞ RỘNG CỘT & RÀNG BUỘC TRÊN CÁC BẢNG READING (ĐƯA LÊN ĐẦU FILE)
-- ============================================================================

alter table if exists public.reading_activities
  add column if not exists item_explanations jsonb not null default '{}'::jsonb,
  add column if not exists possible_answers jsonb,
  add column if not exists teacher_reference text,
  add column if not exists allow_student_reference boolean not null default false;

do $$
declare
  v_con record;
begin
  if to_regclass('public.reading_activities') is not null then
    for v_con in
      select c.conname
      from pg_constraint c
      where c.conrelid = 'public.reading_activities'::regclass
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%grading_mode%'
    loop
      execute format('alter table public.reading_activities drop constraint if exists %I', v_con.conname);
    end loop;

    alter table public.reading_activities
      add constraint reading_activities_grading_mode_check
      check (grading_mode in ('auto', 'manual', 'teacher_review', 'opinion_only'));
  end if;
end $$;

alter table if exists public.reading_submissions
  add column if not exists grading_status text not null default 'auto_graded',
  add column if not exists manual_evaluations jsonb not null default '{}'::jsonb,
  add column if not exists teacher_reviewed_at timestamptz;

do $$
declare
  v_con record;
begin
  if to_regclass('public.reading_submissions') is not null then
    for v_con in
      select c.conname
      from pg_constraint c
      where c.conrelid = 'public.reading_submissions'::regclass
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%grading_status%'
    loop
      execute format('alter table public.reading_submissions drop constraint if exists %I', v_con.conname);
    end loop;

    alter table public.reading_submissions
      add constraint reading_submissions_grading_status_check
      check (grading_status in ('auto_graded', 'pending_review', 'teacher_graded'));
  end if;
end $$;

-- Backfill grading_status cho các bài nộp cũ
update public.reading_submissions rsub
set grading_status = case
  when rsub.status = 'reviewed' then 'teacher_graded'
  when rsub.status = 'submitted' and exists (
    select 1
    from public.reading_activities a
    where a.section_id = rsub.section_id
      and a.grading_mode in ('manual', 'teacher_review')
  ) then 'pending_review'
  else 'auto_graded'
end
where rsub.grading_status = 'auto_graded'
  and (
    rsub.status = 'reviewed'
    or (
      rsub.status = 'submitted'
      and exists (
        select 1
        from public.reading_activities a
        where a.section_id = rsub.section_id
          and a.grading_mode in ('manual', 'teacher_review')
      )
    )
  );

-- ============================================================================
-- 2) DROP CÁC OVERLOAD CŨ ĐỂ CHỐNG PGRST203
-- ============================================================================

do $$
declare
  v_fn record;
begin
  for v_fn in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        '_compute_reading_section_evaluation',
        'get_reading_book_detail',
        'save_student_reading_section',
        'teacher_bulk_apply_reading_answer_key',
        'teacher_grade_reading_submission'
      )
  loop
    execute format('drop function if exists %s', v_fn.sig);
  end loop;
end $$;

-- ============================================================================
-- 3) HELPER INTERNAL CHẤM ĐIỂM TỰ ĐỘNG CHO 1 SECTION (KHÔNG CHẠM MANUAL)
-- ============================================================================

create or replace function public._compute_reading_section_evaluation(
  p_section_id uuid,
  p_answers jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_act record;
  v_student_ans jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_has_manual boolean := false;
  v_hits int;
  v_misses int;
  v_idx int;
  v_len int;
  v_kv record;
  v_norm_actual text;
  v_norm_expected text;
begin
  for v_act in
    select id, activity_type, grading_mode, answer_key
    from public.reading_activities
    where section_id = p_section_id
  loop
    if v_act.grading_mode in ('manual', 'teacher_review') then
      v_has_manual := true;
      continue;
    end if;

    if v_act.grading_mode <> 'auto' or v_act.answer_key is null then
      continue;
    end if;

    v_student_ans := coalesce(p_answers -> (v_act.id::text), 'null'::jsonb);

    if v_act.activity_type in ('multi_select', 'text_highlight')
       and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        select count(*)::int into v_hits
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        select count(*)::int into v_misses
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where not exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        v_auto_score := v_auto_score + greatest(0, v_hits - v_misses);
      end if;

    elsif v_act.activity_type = 'ordering'
          and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        for v_idx in 0 .. (v_len - 1) loop
          if lower(trim(coalesce(v_student_ans ->> v_idx, ''))) = lower(trim(coalesce(v_act.answer_key ->> v_idx, '__none__'))) then
            v_auto_score := v_auto_score + 1;
          end if;
        end loop;
      end if;

    elsif v_act.activity_type = 'true_false'
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' and (v_student_ans -> v_kv.key) = v_kv.value then
          v_auto_score := v_auto_score + 1;
        end if;
      end loop;

    elsif v_act.activity_type in ('fill_word_bank', 'matching', 'inline_choice')
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each_text(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' then
          v_norm_actual := regexp_replace(lower(trim(coalesce(v_student_ans ->> v_kv.key, ''))), '\s+', ' ', 'g');
          v_norm_expected := regexp_replace(lower(trim(coalesce(v_kv.value, '__none__'))), '\s+', ' ', 'g');
          if v_norm_actual <> '' and v_norm_actual = v_norm_expected then
            v_auto_score := v_auto_score + 1;
          end if;
        end if;
      end loop;
    end if;
  end loop;

  return jsonb_build_object(
    'auto_score', v_auto_score,
    'auto_total', v_auto_total,
    'has_manual', v_has_manual
  );
end;
$$;

revoke all on function public._compute_reading_section_evaluation(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._compute_reading_section_evaluation(uuid, jsonb) to service_role;

-- ============================================================================
-- 4) CẬP NHẬT get_reading_book_detail (ẨN ANSWER_KEY + POSSIBLE_ANSWERS KHI CHƯA NỘP / CHƯA CHẤM)
-- ============================================================================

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
      'is_unlocked', s.is_unlocked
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
      'payload', a.payload,
      'allow_student_reference', coalesce(a.allow_student_reference, false),
      'has_answer_key', (a.answer_key is not null),
      -- Chỉ mở answer_key & item_explanations sau khi HS đã nộp section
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
      -- Với câu manual/teacher_review: chỉ mở possible_answers & teacher_reference
      -- khi GV đã chấm xong HOẶC GV bật allow_student_reference = true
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

-- ============================================================================
-- 5) CẬP NHẬT save_student_reading_section (CHẤM KÉP: AUTO + MANUAL -> pending_review)
-- ============================================================================

create or replace function public.save_student_reading_section(
  p_pin text default null,
  p_book_id uuid default null,
  p_section_id uuid default null,
  p_answers jsonb default '{}'::jsonb,
  p_status text default 'in_progress',
  p_time_spent_seconds int default 0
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
  limit 1;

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

revoke all on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int) from public;
grant execute on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int) to anon, authenticated, service_role;

-- ============================================================================
-- 6) RPC GIÁO VIÊN: teacher_bulk_apply_reading_answer_key (ATOMIC BULK APPLY)
-- ============================================================================

create or replace function public.teacher_bulk_apply_reading_answer_key(
  p_book_id uuid,
  p_items jsonb default '[]'::jsonb,
  p_regrade_auto boolean default true
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_book record;
  v_item jsonb;
  v_action text;
  v_target_section_id uuid;
  v_target_activity_id uuid;
  v_grading_mode text;
  v_activity_type text;
  v_new_section_title text;
  v_new_section_category text;
  v_next_sec_sort int;
  v_next_act_sort int;
  v_touched_sections uuid[] := array[]::uuid[];
  v_updated_count int := 0;
  v_created_sections_count int := 0;
  v_created_activities_count int := 0;
  v_regraded_submissions_count int := 0;
  v_sec_id uuid;
  v_sub record;
  v_eval jsonb;
  v_new_score int;
  v_new_total int;
  v_has_manual boolean;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED: Chỉ giáo viên đã đăng nhập mới có quyền cài đáp án.';
  end if;

  if p_book_id is null then
    raise exception 'Thiếu book_id.';
  end if;

  select * into v_book
  from public.reading_books b
  where b.id = p_book_id
    and (b.teacher_id is null or b.teacher_id = v_uid)
  limit 1;

  if v_book is null then
    raise exception 'FORBIDDEN: Không tìm thấy sách hoặc bạn không có quyền chỉnh sửa cuốn sách này.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Danh sách p_items phải là mảng JSON.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_action := coalesce(v_item ->> 'action', 'update_existing');
    if v_action = 'skip' then
      continue;
    end if;

    v_grading_mode := coalesce(v_item ->> 'grading_mode', 'auto');
    if v_grading_mode not in ('auto', 'manual', 'teacher_review', 'opinion_only') then
      v_grading_mode := 'auto';
    end if;

    v_activity_type := coalesce(v_item ->> 'activity_type', 'short_answer');
    if v_activity_type not in (
      'multi_select',
      'true_false',
      'fill_word_bank',
      'ordering',
      'matching',
      'inline_choice',
      'text_highlight',
      'short_answer',
      'writing_project'
    ) then
      v_activity_type := 'short_answer';
    end if;

    v_target_section_id := null;
    if nullif(trim(coalesce(v_item ->> 'target_section_id', '')), '') is not null then
      v_target_section_id := (v_item ->> 'target_section_id')::uuid;
      -- Bảo đảm section thực sự thuộc p_book_id
      perform 1 from public.reading_sections s
      where s.id = v_target_section_id and s.book_id = p_book_id;
      if not found then
        v_target_section_id := null;
      end if;
    end if;

    v_target_activity_id := null;
    if v_action = 'update_existing'
       and nullif(trim(coalesce(v_item ->> 'target_activity_id', '')), '') is not null then
      v_target_activity_id := (v_item ->> 'target_activity_id')::uuid;
    end if;

    if v_target_activity_id is not null then
      update public.reading_activities a
      set
        grading_mode = v_grading_mode,
        answer_key = case
          when v_item ? 'answer_key' then v_item -> 'answer_key'
          else a.answer_key
        end,
        item_explanations = case
          when v_item ? 'item_explanations' then coalesce(v_item -> 'item_explanations', '{}'::jsonb)
          else a.item_explanations
        end,
        possible_answers = case
          when v_item ? 'possible_answers' then v_item -> 'possible_answers'
          else a.possible_answers
        end,
        teacher_reference = case
          when v_item ? 'teacher_reference' then nullif(v_item ->> 'teacher_reference', '')
          else a.teacher_reference
        end,
        allow_student_reference = case
          when v_item ? 'allow_student_reference' then coalesce((v_item ->> 'allow_student_reference')::boolean, false)
          else a.allow_student_reference
        end
      from public.reading_sections s
      where a.id = v_target_activity_id
        and s.id = a.section_id
        and s.book_id = p_book_id
      returning a.section_id into v_sec_id;

      if v_sec_id is not null then
        v_updated_count := v_updated_count + 1;
        if not (v_sec_id = any(v_touched_sections)) then
          v_touched_sections := array_append(v_touched_sections, v_sec_id);
        end if;
      end if;

    elsif v_action = 'scaffold_new' then
      if v_target_section_id is null then
        v_new_section_title := coalesce(nullif(trim(coalesce(v_item ->> 'new_section_title', '')), ''), 'Chapter Check');
        -- Kiểm tra xem đã tạo section trùng tiêu đề trong cùng cuốn sách chưa
        select s.id into v_target_section_id
        from public.reading_sections s
        where s.book_id = p_book_id
          and lower(trim(s.title)) = lower(trim(v_new_section_title))
        limit 1;

        if v_target_section_id is null then
          v_new_section_category := coalesce(nullif(trim(coalesce(v_item ->> 'new_section_category', '')), ''), 'chapter_check');
          if v_new_section_category not in ('pre_reading', 'chapter_check', 'vocabulary', 'language', 'discussion', 'project') then
            v_new_section_category := 'chapter_check';
          end if;

          select coalesce(max(sort_order), 0) + 1 into v_next_sec_sort
          from public.reading_sections
          where book_id = p_book_id;

          insert into public.reading_sections (
            book_id,
            category,
            title,
            sort_order,
            is_unlocked
          )
          values (
            p_book_id,
            v_new_section_category,
            v_new_section_title,
            v_next_sec_sort,
            true
          )
          returning id into v_target_section_id;

          v_created_sections_count := v_created_sections_count + 1;
        end if;
      end if;

      select coalesce(max(sort_order), 0) + 1 into v_next_act_sort
      from public.reading_activities
      where section_id = v_target_section_id;

      insert into public.reading_activities (
        section_id,
        sort_order,
        title,
        instruction,
        activity_type,
        grading_mode,
        payload,
        answer_key,
        item_explanations,
        possible_answers,
        teacher_reference,
        allow_student_reference
      )
      values (
        v_target_section_id,
        v_next_act_sort,
        nullif(trim(coalesce(v_item ->> 'title', '')), ''),
        coalesce(nullif(trim(coalesce(v_item ->> 'instruction', '')), ''), 'Answer the questions below.'),
        v_activity_type,
        v_grading_mode,
        coalesce(v_item -> 'payload', '{}'::jsonb),
        v_item -> 'answer_key',
        coalesce(v_item -> 'item_explanations', '{}'::jsonb),
        v_item -> 'possible_answers',
        nullif(v_item ->> 'teacher_reference', ''),
        coalesce((v_item ->> 'allow_student_reference')::boolean, false)
      );

      v_created_activities_count := v_created_activities_count + 1;
      if not (v_target_section_id = any(v_touched_sections)) then
        v_touched_sections := array_append(v_touched_sections, v_target_section_id);
      end if;
    end if;
  end loop;

  if coalesce(p_regrade_auto, true) and coalesce(array_length(v_touched_sections, 1), 0) > 0 then
    for v_sub in
      select *
      from public.reading_submissions rsub
      where rsub.book_id = p_book_id
        and rsub.section_id = any(v_touched_sections)
        and rsub.status in ('submitted', 'reviewed')
    loop
      v_eval := public._compute_reading_section_evaluation(
        v_sub.section_id,
        coalesce(v_sub.answers, '{}'::jsonb)
      );
      v_new_score := coalesce((v_eval ->> 'auto_score')::int, 0);
      v_new_total := coalesce((v_eval ->> 'auto_total')::int, 0);
      v_has_manual := coalesce((v_eval ->> 'has_manual')::boolean, false);

      -- Bảo toàn 100% manual_evaluations, teacher_feedback & grading_status='teacher_graded' đã chấm tay!
      update public.reading_submissions
      set
        auto_score = v_new_score,
        auto_total = v_new_total,
        grading_status = case
          when coalesce(grading_status, 'auto_graded') = 'teacher_graded' then 'teacher_graded'
          when v_has_manual then 'pending_review'
          else 'auto_graded'
        end
      where id = v_sub.id;

      v_regraded_submissions_count := v_regraded_submissions_count + 1;
    end loop;
  end if;

  return jsonb_build_object(
    'book_id', p_book_id,
    'updated_count', v_updated_count,
    'created_sections_count', v_created_sections_count,
    'created_activities_count', v_created_activities_count,
    'regraded_submissions_count', v_regraded_submissions_count
  );
end;
$$;

revoke all on function public.teacher_bulk_apply_reading_answer_key(uuid, jsonb, boolean) from public, anon;
grant execute on function public.teacher_bulk_apply_reading_answer_key(uuid, jsonb, boolean) to authenticated, service_role;

-- ============================================================================
-- 7) RPC GIÁO VIÊN: teacher_grade_reading_submission (CHẤM TỰ LUẬN & ĐÁNH GIÁ MANUAL)
-- ============================================================================

create or replace function public.teacher_grade_reading_submission(
  p_submission_id uuid,
  p_teacher_feedback text default null,
  p_teacher_item_notes jsonb default '{}'::jsonb,
  p_manual_evaluations jsonb default '{}'::jsonb,
  p_grading_status text default 'teacher_graded',
  p_redo_required boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_saved public.reading_submissions;
  v_safe_grading_status text;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED: Chỉ giáo viên mới có quyền chấm bài Đọc mở rộng.';
  end if;

  if p_submission_id is null then
    raise exception 'Thiếu submission_id.';
  end if;

  select rsub.*, b.teacher_id as book_teacher_id
  into v_sub
  from public.reading_submissions rsub
  join public.reading_books b on b.id = rsub.book_id
  where rsub.id = p_submission_id
    and (b.teacher_id is null or b.teacher_id = v_uid)
  limit 1;

  if v_sub is null then
    raise exception 'FORBIDDEN: Không tìm thấy bài nộp hoặc bạn không có quyền chấm bài này.';
  end if;

  v_safe_grading_status := case
    when p_grading_status in ('auto_graded', 'pending_review', 'teacher_graded')
      then p_grading_status
    else 'teacher_graded'
  end;

  update public.reading_submissions
  set
    status = 'reviewed',
    grading_status = v_safe_grading_status,
    teacher_feedback = nullif(trim(coalesce(p_teacher_feedback, '')), ''),
    teacher_item_notes = coalesce(p_teacher_item_notes, '{}'::jsonb),
    manual_evaluations = coalesce(p_manual_evaluations, '{}'::jsonb),
    reviewed_at = now(),
    teacher_reviewed_at = now(),
    updated_at = now()
  where id = p_submission_id
  returning * into v_saved;

  return jsonb_build_object(
    'id', v_saved.id,
    'student_id', v_saved.student_id,
    'book_id', v_saved.book_id,
    'section_id', v_saved.section_id,
    'answers', coalesce(v_saved.answers, '{}'::jsonb),
    'auto_score', coalesce(v_saved.auto_score, 0),
    'auto_total', coalesce(v_saved.auto_total, 0),
    'status', v_saved.status,
    'grading_status', v_saved.grading_status,
    'manual_evaluations', coalesce(v_saved.manual_evaluations, '{}'::jsonb),
    'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
    'teacher_feedback', v_saved.teacher_feedback,
    'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
    'submitted_at', v_saved.submitted_at,
    'reviewed_at', v_saved.reviewed_at,
    'teacher_reviewed_at', v_saved.teacher_reviewed_at,
    'updated_at', v_saved.updated_at,
    'redo_required', coalesce(p_redo_required, false)
  );
end;
$$;

revoke all on function public.teacher_grade_reading_submission(uuid, text, jsonb, jsonb, text, boolean) from public, anon;
grant execute on function public.teacher_grade_reading_submission(uuid, text, jsonb, jsonb, text, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
