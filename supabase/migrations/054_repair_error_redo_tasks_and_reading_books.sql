-- ============================================================================
-- Migration 054: Repair public.error_redo_tasks schema/RLS/RPCs & fix
-- public.get_student_reading_books (rs.created_at -> rs.id)
-- Safe, 100% idempotent, zero manual production SQL required.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Repair public.error_redo_tasks Table, Columns, Backfill, Indexes & RLS
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

create table if not exists public.error_redo_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid default auth.uid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  track text not null default 'toeic',
  teacher_note text null,
  due_at timestamptz null,
  shuffle_options boolean not null default true,
  require_evidence boolean not null default false,
  listening_mask_mode text default 'exam_standard',
  allow_student_toggle_mask boolean default true,
  items jsonb not null default '[]'::jsonb,
  student_answers jsonb not null default '{}'::jsonb,
  score_correct int not null default 0,
  score_total int not null default 0,
  workflow_status text not null default 'assigned'
    check (workflow_status in ('assigned', 'in_progress', 'completed')),
  completed_at timestamptz null,
  teacher_reviewed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.error_redo_tasks
  add column if not exists teacher_id uuid default auth.uid();
alter table public.error_redo_tasks
  add column if not exists track text not null default 'toeic';
alter table public.error_redo_tasks
  add column if not exists teacher_note text null;
alter table public.error_redo_tasks
  add column if not exists due_at timestamptz null;
alter table public.error_redo_tasks
  add column if not exists shuffle_options boolean not null default true;
alter table public.error_redo_tasks
  add column if not exists require_evidence boolean not null default false;
alter table public.error_redo_tasks
  add column if not exists listening_mask_mode text default 'exam_standard';
alter table public.error_redo_tasks
  add column if not exists allow_student_toggle_mask boolean default true;
alter table public.error_redo_tasks
  add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.error_redo_tasks
  add column if not exists student_answers jsonb not null default '{}'::jsonb;
alter table public.error_redo_tasks
  add column if not exists score_correct int not null default 0;
alter table public.error_redo_tasks
  add column if not exists score_total int not null default 0;
alter table public.error_redo_tasks
  add column if not exists workflow_status text not null default 'assigned';
alter table public.error_redo_tasks
  add column if not exists completed_at timestamptz null;
alter table public.error_redo_tasks
  add column if not exists teacher_reviewed_at timestamptz null;
alter table public.error_redo_tasks
  add column if not exists created_at timestamptz not null default now();
alter table public.error_redo_tasks
  add column if not exists updated_at timestamptz not null default now();

alter table public.error_redo_tasks alter column teacher_id set default auth.uid();
alter table public.error_redo_tasks alter column track set default 'toeic';
alter table public.error_redo_tasks alter column shuffle_options set default true;
alter table public.error_redo_tasks alter column require_evidence set default false;
alter table public.error_redo_tasks alter column listening_mask_mode set default 'exam_standard';
alter table public.error_redo_tasks alter column allow_student_toggle_mask set default true;
alter table public.error_redo_tasks alter column items set default '[]'::jsonb;
alter table public.error_redo_tasks alter column student_answers set default '{}'::jsonb;
alter table public.error_redo_tasks alter column score_correct set default 0;
alter table public.error_redo_tasks alter column score_total set default 0;
alter table public.error_redo_tasks alter column workflow_status set default 'assigned';
alter table public.error_redo_tasks alter column created_at set default now();
alter table public.error_redo_tasks alter column updated_at set default now();

-- Backfill legacy pre-017 columns if present without failing on fresh DBs
do $$
declare
  v_has_correct_count boolean;
  v_has_total_count boolean;
  v_has_submitted_at boolean;
  v_con record;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'error_redo_tasks' and column_name = 'correct_count'
  ) into v_has_correct_count;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'error_redo_tasks' and column_name = 'total_count'
  ) into v_has_total_count;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'error_redo_tasks' and column_name = 'submitted_at'
  ) into v_has_submitted_at;

  if v_has_correct_count then
    execute 'update public.error_redo_tasks set score_correct = greatest(0, coalesce(correct_count, 0)) where coalesce(score_correct, 0) = 0 and correct_count is not null';
  end if;

  if v_has_total_count then
    execute 'update public.error_redo_tasks set score_total = greatest(0, coalesce(total_count, 0)) where coalesce(score_total, 0) = 0 and total_count is not null';
  end if;

  if v_has_submitted_at then
    execute 'update public.error_redo_tasks set completed_at = coalesce(completed_at, submitted_at), updated_at = coalesce(updated_at, submitted_at, created_at, now()) where submitted_at is not null';
  end if;

  update public.error_redo_tasks
  set workflow_status = 'assigned'
  where workflow_status is null
     or workflow_status not in ('assigned', 'in_progress', 'completed');

  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.error_redo_tasks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%workflow_status%'
  loop
    execute format('alter table public.error_redo_tasks drop constraint if exists %I', v_con.conname);
  end loop;

  alter table public.error_redo_tasks
    add constraint error_redo_tasks_workflow_status_check
    check (workflow_status in ('assigned', 'in_progress', 'completed'));
end $$;

create index if not exists idx_ert_teacher_created
  on public.error_redo_tasks (teacher_id, created_at desc);

create index if not exists idx_ert_student_status_created
  on public.error_redo_tasks (student_id, workflow_status, created_at desc);

alter table public.error_redo_tasks enable row level security;

drop policy if exists "error_redo_teacher_select" on public.error_redo_tasks;
drop policy if exists "error_redo_teacher_insert" on public.error_redo_tasks;
drop policy if exists "error_redo_teacher_update" on public.error_redo_tasks;
drop policy if exists "error_redo_teacher_delete" on public.error_redo_tasks;
drop policy if exists "Teacher manages error redo tasks of own students" on public.error_redo_tasks;
drop policy if exists student_token_select_error_redo_tasks on public.error_redo_tasks;

revoke all on table public.error_redo_tasks from public, anon;
grant select on table public.error_redo_tasks to anon;
grant select, insert, update, delete on table public.error_redo_tasks to authenticated, service_role;

create policy "Teacher manages error redo tasks of own students"
  on public.error_redo_tasks for all to authenticated
  using (
    teacher_id = auth.uid()
    or exists (
      select 1 from public.students st
      where st.id = error_redo_tasks.student_id
        and st.teacher_id = auth.uid()
    )
  )
  with check (
    teacher_id = auth.uid()
    or exists (
      select 1 from public.students st
      where st.id = error_redo_tasks.student_id
        and st.teacher_id = auth.uid()
    )
  );

create policy student_token_select_error_redo_tasks
  on public.error_redo_tasks for select
  to anon
  using (
    student_id = (select public.current_student_id())
    and workflow_status = 'completed'
  );

-- ----------------------------------------------------------------------------
-- 2. Drop Old Overloads & Recreate Canonical 024 Error Redo RPCs
-- ----------------------------------------------------------------------------
do $$
declare
  v_fn record;
begin
  for v_fn in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('get_student_error_redo_tasks', 'submit_student_error_redo_task')
  loop
    execute format('drop function if exists public.%I(%s)', v_fn.proname, v_fn.args);
  end loop;
end $$;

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

  select coalesce(jsonb_agg(
    (
      to_jsonb(t) || jsonb_build_object(
        'items', case
          when t.workflow_status = 'completed' then coalesce(t.items, '[]'::jsonb)
          else coalesce((
            select jsonb_agg(
              (
                item
                - 'correct_option'
                - 'accepted_answers'
                - 'explanation'
                - 'evidence_sentence'
                - 'audio_script'
              ) || case
                when jsonb_typeof(item->'non_target_blanks') = 'array' then
                  jsonb_build_object(
                    'non_target_blanks',
                    coalesce((
                      select jsonb_agg(nb - 'correct_option' order by nb_ord)
                      from jsonb_array_elements(item->'non_target_blanks') with ordinality as nb_t(nb, nb_ord)
                    ), '[]'::jsonb)
                  )
                else '{}'::jsonb
              end
              order by ord
            )
            from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as it_t(item, ord)
          ), '[]'::jsonb)
        end
      )
    )
    order by t.created_at desc
  ), '[]'::jsonb)
  into v_tasks
  from public.error_redo_tasks t
  where t.student_id = v_auth_student_id;

  return v_tasks;
end;
$$;

revoke all on function public.get_student_error_redo_tasks(uuid) from public;
grant execute on function public.get_student_error_redo_tasks(uuid) to anon, authenticated, service_role;

create or replace function public.submit_student_error_redo_task(
  p_task_id uuid,
  p_student_id uuid,
  p_answers jsonb,
  p_score_correct int default 0,
  p_score_total int default 0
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
  v_item jsonb;
  v_idx int := 0;
  v_item_key text;
  v_ans jsonb;
  v_map jsonb;
  v_map_total int;
  v_map_distinct int;
  v_disp text;
  v_selected_orig text;
  v_text_ans text;
  v_q_format text;
  v_is_ok boolean;
  v_real_correct int := 0;
  v_real_total int := 0;
  v_verified_answers jsonb := '{}'::jsonb;
  v_eb_id uuid;
  v_eb_row public.error_bank;
  v_cur_consec int;
  v_cur_status text;
  v_next_consec int;
  v_next_status text;
  v_mastered_ids text[] := '{}';
  v_upgraded_count int := 0;
  v_tag text;
  v_touched_tags text[] := '{}';
begin
  if p_student_id is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
  end if;
  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
  if v_auth_student_id is null or v_auth_student_id <> p_student_id then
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

  -- Chấm Server-Side từng item dựa trên v_task.items (BỎ QUA p_score_correct, p_score_total & is_correct từ client)
  if jsonb_typeof(coalesce(v_task.items, '[]'::jsonb)) = 'array' then
    for v_item in
      select value from jsonb_array_elements(coalesce(v_task.items, '[]'::jsonb))
    loop
      v_real_total := v_real_total + 1;
      v_item_key := coalesce(
        nullif(trim(v_item->>'error_bank_id'), ''),
        nullif(trim(v_item->>'question_id'), ''),
        'item-' || v_idx::text
      );

      v_ans := coalesce(
        p_answers->v_item_key,
        case when nullif(trim(v_item->>'error_bank_id'), '') is not null then p_answers->(v_item->>'error_bank_id') else null end,
        case when nullif(trim(v_item->>'question_id'), '') is not null then p_answers->(v_item->>'question_id') else null end,
        '{}'::jsonb
      );

      v_disp := upper(trim(coalesce(v_ans->>'selected_display_letter', '')));
      v_map := coalesce(v_ans->'option_mapping', v_ans->'display_to_original');
      v_selected_orig := '';

      if v_map is not null and jsonb_typeof(v_map) = 'object' and v_disp <> '' and (v_map ? v_disp) then
        -- Kiểm tra option_mapping là song ánh 1-1 hợp lệ (chống giả mạo nhiều chữ cái trỏ vào 1 đáp án đúng)
        select count(*)::int, count(distinct upper(trim(value)))::int
        into v_map_total, v_map_distinct
        from jsonb_each_text(v_map);

        if v_map_total > 0 and v_map_total = v_map_distinct then
          v_selected_orig := upper(trim(coalesce(v_map->>v_disp, '')));
        end if;
      else
        v_selected_orig := upper(trim(coalesce(
          nullif(v_ans->>'selected_display_letter', ''),
          nullif(v_ans->>'selected_original_key', ''),
          nullif(v_ans->>'selected_option', ''),
          ''
        )));
      end if;

      v_text_ans := nullif(trim(coalesce(v_ans->>'text_answer', '')), '');
      v_q_format := coalesce(v_item->>'question_format', 'mcq_single');

      if v_q_format in ('gap_fill', 'short_answer') then
        v_is_ok := public.grade_text_answer(
          coalesce(v_text_ans, v_selected_orig),
          coalesce(v_item->'accepted_answers', '[]'::jsonb),
          v_item->>'correct_option'
        );
      else
        v_is_ok := (
          v_selected_orig <> ''
          and upper(trim(coalesce(v_item->>'correct_option', ''))) <> ''
          and v_selected_orig = upper(trim(coalesce(v_item->>'correct_option', '')))
        );
      end if;

      if v_is_ok then
        v_real_correct := v_real_correct + 1;
      end if;

      v_verified_answers := v_verified_answers || jsonb_build_object(
        v_item_key,
        jsonb_strip_nulls(jsonb_build_object(
          'error_bank_id', v_item->'error_bank_id',
          'question_id', v_item->'question_id',
          'selected_display_letter', nullif(v_disp, ''),
          'selected_original_key', nullif(v_selected_orig, ''),
          'text_answer', v_text_ans,
          'evidence_quote', nullif(trim(coalesce(v_ans->>'evidence_quote', '')), ''),
          'display_to_original', coalesce(v_ans->'display_to_original', v_ans->'option_mapping'),
          'option_mapping', coalesce(v_ans->'option_mapping', v_ans->'display_to_original'),
          'shuffled_entries', v_ans->'shuffled_entries',
          'is_correct', v_is_ok
        ))
      );

      begin
        v_eb_id := nullif(trim(coalesce(v_item->>'error_bank_id', '')), '')::uuid;
      exception when others then
        v_eb_id := null;
      end;

      if v_eb_id is not null then
        select *
        into v_eb_row
        from public.error_bank
        where id = v_eb_id
          and student_id = v_auth_student_id;

        if found then
          v_cur_consec := coalesce(v_eb_row.consecutive_correct_count, 0);
          v_cur_status := coalesce(v_eb_row.status, 'new');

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

          if v_eb_row.primary_tag is not null and not (v_eb_row.primary_tag = any(v_touched_tags)) then
            v_touched_tags := array_append(v_touched_tags, v_eb_row.primary_tag);
          end if;
          if v_eb_row.error_tags is not null then
            foreach v_tag in array v_eb_row.error_tags
            loop
              if v_tag not like 'beh_%' and not (v_tag = any(v_touched_tags)) then
                v_touched_tags := array_append(v_touched_tags, v_tag);
              end if;
            end loop;
          end if;
        end if;
      end if;

      v_idx := v_idx + 1;
    end loop;
  end if;

  update public.error_redo_tasks
  set
    student_answers = v_verified_answers,
    score_correct = v_real_correct,
    score_total = v_real_total,
    workflow_status = 'completed',
    completed_at = coalesce(completed_at, v_now),
    updated_at = v_now
  where id = p_task_id
    and student_id = v_auth_student_id
  returning * into v_task;

  foreach v_tag in array v_touched_tags
  loop
    perform public.recompute_student_tag_mastery(v_auth_student_id, v_tag);
  end loop;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'items', coalesce(v_task.items, '[]'::jsonb),
    'upgraded_count', v_upgraded_count,
    'mastered_error_bank_ids', to_jsonb(v_mastered_ids)
  );
end;
$$;

revoke all on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int) from public;
grant execute on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Fix public.get_student_reading_books (rs.created_at -> rs.id)
-- ----------------------------------------------------------------------------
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
          'level', b.level,
          'description', b.description,
          'cover_url', b.cover_url,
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

notify pgrst, 'reload schema';
