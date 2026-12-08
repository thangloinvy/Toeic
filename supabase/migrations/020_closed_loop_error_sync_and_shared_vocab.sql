-- =============================================================================
-- Migration 020: Closed-Loop 2-Way Error Sync, Listening Mask Toggles & Shared Vocab
-- 100% NON-DESTRUCTIVE & IDEMPOTENT
-- =============================================================================

-- 1. Columns on assignments, error_redo_tasks, listening_redo_tasks for flexible Listening masking
do $$
begin
  if to_regclass('public.assignments') is not null then
    alter table public.assignments
      add column if not exists listening_mask_mode text not null default 'exam_standard';
    alter table public.assignments
      drop constraint if exists assignments_listening_mask_mode_check;
    alter table public.assignments
      add constraint assignments_listening_mask_mode_check
      check (listening_mask_mode in ('off', 'exam_standard', 'stem_only'));
    alter table public.assignments
      add column if not exists allow_student_toggle_mask boolean not null default true;
  end if;

  if to_regclass('public.error_redo_tasks') is not null then
    alter table public.error_redo_tasks
      add column if not exists listening_mask_mode text default 'exam_standard';
    alter table public.error_redo_tasks
      add column if not exists allow_student_toggle_mask boolean default true;
  end if;

  if to_regclass('public.listening_redo_tasks') is not null then
    alter table public.listening_redo_tasks
      add column if not exists listening_mask_mode text default 'exam_standard';
    alter table public.listening_redo_tasks
      add column if not exists allow_student_toggle_mask boolean default true;
  end if;
end $$;

-- 2. Mastery tracking columns on error_bank
do $$
begin
  if to_regclass('public.error_bank') is not null then
    alter table public.error_bank
      add column if not exists mastery_threshold integer not null default 2;
    alter table public.error_bank
      add column if not exists mastered_at timestamptz;
  end if;
end $$;

-- 3. Shared vocabulary contributor columns on vocab_library & vocab_cards
do $$
begin
  if to_regclass('public.vocab_library') is not null then
    alter table public.vocab_library
      add column if not exists is_shared boolean not null default true;
    alter table public.vocab_library
      add column if not exists created_by_student_id uuid references public.students(id) on delete set null;
    alter table public.vocab_library
      add column if not exists contributor_name text;
  end if;

  if to_regclass('public.vocab_cards') is not null then
    alter table public.vocab_cards
      add column if not exists is_shared boolean not null default true;
    alter table public.vocab_cards
      add column if not exists created_by_student_id uuid references public.students(id) on delete set null;
    alter table public.vocab_cards
      add column if not exists contributor_name text;
  end if;
end $$;

-- 4. RPC: public.sync_student_question_outcomes(p_student_id uuid, p_outcomes jsonb, p_mastery_threshold integer default 2)
-- Đồng bộ khép kín 2 chiều mọi kết quả đúng / sai / khoanh đại vào error_bank
-- + tự động đánh dấu status='mastered', mastered_at=now() khi đủ số lần đúng liên tiếp
create or replace function public.sync_student_question_outcomes(
  p_student_id uuid,
  p_outcomes jsonb,
  p_mastery_threshold integer default 2
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_student record;
  v_q record;
  v_existing record;
  v_q_id uuid;
  v_eb_id uuid;
  v_assignment_id uuid;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_selected text;
  v_part integer;
  v_threshold integer;
  v_new_consec integer;
  v_new_status text;
  v_now timestamptz := now();
  v_synced_count integer := 0;
  v_newly_mastered_ids uuid[] := '{}';
  v_reopened_ids uuid[] := '{}';
  v_err_tags text[];
  v_auto_tags text[];
begin
  select id, teacher_id, name into v_student
  from public.students
  where id = p_student_id
  limit 1;

  if not found then
    return jsonb_build_object(
      'synced_count', 0,
      'newly_mastered_ids', '[]'::jsonb,
      'reopened_ids', '[]'::jsonb
    );
  end if;

  v_threshold := greatest(1, least(5, coalesce(p_mastery_threshold, 2)));

  for v_item in
    select value from jsonb_array_elements(coalesce(p_outcomes, '[]'::jsonb))
  loop
    v_q_id := nullif(trim(coalesce(v_item->>'question_id', '')), '')::uuid;
    v_eb_id := nullif(trim(coalesce(v_item->>'error_bank_id', '')), '')::uuid;
    v_assignment_id := nullif(trim(coalesce(v_item->>'assignment_id', '')), '')::uuid;
    v_is_correct := coalesce((v_item->>'is_correct')::boolean, false);
    v_is_lucky := coalesce((v_item->>'is_lucky_guess')::boolean, false);
    v_selected := nullif(trim(coalesce(v_item->>'selected_option', '')), '');

    select * into v_existing
    from public.error_bank eb
    where eb.student_id = p_student_id
      and (
        (v_eb_id is not null and eb.id = v_eb_id)
        or (v_q_id is not null and eb.question_id = v_q_id)
      )
    order by eb.created_at desc
    limit 1;

    if (not v_is_correct) or v_is_lucky then
      select * into v_q
      from public.questions q
      where q.id = v_q_id
      limit 1;

      v_part := coalesce(nullif(v_item->>'part', '')::integer, v_q.part, v_existing.part, 5);

      select coalesce(array_agg(elem::text), '{}'::text[]) into v_err_tags
      from jsonb_array_elements_text(coalesce(v_item->'error_tags', '[]'::jsonb)) as elem;

      select coalesce(array_agg(elem::text), v_err_tags) into v_auto_tags
      from jsonb_array_elements_text(coalesce(v_item->'auto_tags', v_item->'error_tags', '[]'::jsonb)) as elem;

      if v_existing.id is null then
        insert into public.error_bank (
          teacher_id,
          student_id,
          question_id,
          assignment_id,
          source_label,
          part,
          question_text,
          passage_text,
          audio_script,
          audio_url,
          group_id,
          options,
          correct_option,
          selected_option,
          last_selected_option,
          last_is_lucky_guess,
          explanation,
          evidence_sentence,
          error_tags,
          primary_tag,
          auto_tags,
          tag_source,
          tag_verified,
          auto_confidence,
          auto_tag_reason,
          diagnostic_evidence,
          sub_skill,
          wrong_count,
          self_practice_correct_count,
          consecutive_correct_count,
          mastery_threshold,
          mastered_at,
          teacher_note,
          status,
          updated_at
        )
        values (
          v_student.teacher_id,
          p_student_id,
          v_q_id,
          coalesce(v_assignment_id, v_q.assignment_id),
          coalesce(nullif(v_item->>'source_label', ''), v_q.source_label, 'Bài tập'),
          v_part,
          coalesce(nullif(v_item->>'question_text', ''), v_q.question_text, ''),
          coalesce(v_item->>'passage_text', v_q.passage_text),
          coalesce(v_item->>'audio_script', v_q.audio_script),
          coalesce(v_item->>'audio_url', v_q.audio_url),
          coalesce(nullif(v_item->>'group_id', '')::uuid, v_q.group_id),
          coalesce(v_item->'options', v_q.options, '{}'::jsonb),
          coalesce(nullif(v_item->>'correct_option', ''), v_q.correct_option, 'A'),
          v_selected,
          v_selected,
          v_is_lucky,
          coalesce(v_item->>'explanation', v_q.explanation, ''),
          coalesce(v_item->>'evidence_sentence', v_q.evidence_sentence),
          v_err_tags,
          nullif(v_item->>'primary_tag', ''),
          v_auto_tags,
          'auto',
          false,
          nullif(v_item->>'auto_confidence', '')::numeric,
          v_item->>'auto_tag_reason',
          v_item->'diagnostic_evidence',
          v_item->>'sub_skill',
          1,
          0,
          0,
          v_threshold,
          null,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự động đưa vào Kho câu yếu.' else '' end,
          'new',
          v_now
        );
      else
        if v_existing.status = 'mastered' then
          v_reopened_ids := array_append(v_reopened_ids, v_existing.id);
        end if;

        update public.error_bank
        set
          assignment_id = coalesce(v_assignment_id, assignment_id),
          selected_option = coalesce(v_selected, selected_option),
          last_selected_option = coalesce(v_selected, last_selected_option),
          last_is_lucky_guess = v_is_lucky,
          wrong_count = coalesce(wrong_count, 0) + 1,
          consecutive_correct_count = 0,
          mastered_at = null,
          status = case when v_existing.status = 'mastered' then 'reviewing' else coalesce(v_existing.status, 'new') end,
          error_tags = case when coalesce(v_existing.tag_verified, false) then error_tags else (case when array_length(v_err_tags, 1) > 0 then v_err_tags else error_tags end) end,
          primary_tag = case when coalesce(v_existing.tag_verified, false) then primary_tag else coalesce(nullif(v_item->>'primary_tag', ''), primary_tag) end,
          auto_tags = case when array_length(v_auto_tags, 1) > 0 then v_auto_tags else auto_tags end,
          auto_confidence = coalesce(nullif(v_item->>'auto_confidence', '')::numeric, auto_confidence),
          auto_tag_reason = coalesce(v_item->>'auto_tag_reason', auto_tag_reason),
          diagnostic_evidence = coalesce(v_item->'diagnostic_evidence', diagnostic_evidence),
          sub_skill = coalesce(v_item->>'sub_skill', sub_skill),
          updated_at = v_now
        where id = v_existing.id;
      end if;

      v_synced_count := v_synced_count + 1;
    else
      -- Câu làm đúng chắc chắn (is_correct && !is_lucky_guess): cộng tiến độ xóa lỗi nếu đang nằm trong error_bank
      if v_existing.id is not null and v_existing.status <> 'mastered' then
        v_new_consec := coalesce(v_existing.consecutive_correct_count, 0) + 1;
        if v_new_consec >= greatest(1, least(5, coalesce(p_mastery_threshold, v_existing.mastery_threshold, 2))) then
          v_new_status := 'mastered';
          v_newly_mastered_ids := array_append(v_newly_mastered_ids, v_existing.id);
        else
          v_new_status := 'reviewing';
        end if;

        update public.error_bank
        set
          consecutive_correct_count = v_new_consec,
          self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
          mastery_threshold = greatest(1, least(5, coalesce(p_mastery_threshold, mastery_threshold, 2))),
          status = v_new_status,
          mastered_at = case when v_new_status = 'mastered' then v_now else mastered_at end,
          last_selected_option = coalesce(v_selected, last_selected_option),
          last_is_lucky_guess = false,
          updated_at = v_now
        where id = v_existing.id;

        v_synced_count := v_synced_count + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'synced_count', v_synced_count,
    'newly_mastered_ids', to_jsonb(v_newly_mastered_ids),
    'reopened_ids', to_jsonb(v_reopened_ids)
  );
end;
$$;

grant execute on function public.sync_student_question_outcomes(uuid, jsonb, integer) to anon, authenticated, service_role;

-- 5. Trigger tự động đồng bộ submission_answers -> error_bank khi có bản ghi làm bài mới
create or replace function public.fn_trg_sync_submission_answer_to_error_bank()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid;
  v_assignment_id uuid;
  v_outcome jsonb;
begin
  select s.student_id, s.assignment_id
  into v_student_id, v_assignment_id
  from public.submissions s
  where s.id = new.submission_id
  limit 1;

  if v_student_id is null then
    return new;
  end if;

  if (not coalesce(new.is_correct, false)) or coalesce(new.is_lucky_guess, false) then
    v_outcome := jsonb_build_array(
      jsonb_build_object(
        'question_id', new.question_id,
        'assignment_id', v_assignment_id,
        'selected_option', new.selected_option,
        'is_correct', coalesce(new.is_correct, false),
        'is_lucky_guess', coalesce(new.is_lucky_guess, false)
      )
    );
    perform public.sync_student_question_outcomes(v_student_id, v_outcome, 2);
  end if;

  return new;
end;
$$;

do $$
begin
  if to_regclass('public.submission_answers') is not null then
    drop trigger if exists trg_sync_submission_answers_to_error_bank on public.submission_answers;
    create trigger trg_sync_submission_answers_to_error_bank
      after insert or update of selected_option, is_correct, is_lucky_guess
      on public.submission_answers
      for each row
      execute function public.fn_trg_sync_submission_answer_to_error_bank();
  end if;
end $$;

-- 6. Bật Realtime cho error_bank (idempotent) & mở quyền RLS trực tiếp cho vocab_library / vocab_cards
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and to_regclass('public.error_bank') is not null then
    begin
      alter publication supabase_realtime add table public.error_bank;
    exception when duplicate_object then
      null;
    end;
  end if;
end $$;

do $$
declare
  v_table text;
  v_shared_tables text[] := array['vocab_library', 'vocab_cards'];
begin
  foreach v_table in array v_shared_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format(
        'grant select, insert, update on table public.%I to anon, authenticated, service_role',
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'shared_vocab_select_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for select to anon, authenticated using (true)',
        'shared_vocab_select_' || v_table,
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'shared_vocab_insert_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for insert to anon, authenticated with check (true)',
        'shared_vocab_insert_' || v_table,
        v_table
      );
      execute format('drop policy if exists %I on public.%I', 'shared_vocab_update_' || v_table, v_table);
      execute format(
        'create policy %I on public.%I for update to anon, authenticated using (true) with check (true)',
        'shared_vocab_update_' || v_table,
        v_table
      );
    end if;
  end loop;
end $$;
