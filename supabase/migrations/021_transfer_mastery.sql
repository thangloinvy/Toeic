-- =============================================================================
-- Migration 021: 3-Tier Transfer-Verified Mastery for Error Bank & Pillar 3
-- 100% IDEMPOTENT & BACKWARD-COMPATIBLE (Safe to re-run multiple times)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Mở rộng bảng questions: lưu target_tags cho mọi câu hỏi (cả đúng lẫn sai)
-- -----------------------------------------------------------------------------
alter table public.questions
  add column if not exists target_tags text[] not null default '{}';

-- -----------------------------------------------------------------------------
-- 2. Mở rộng bảng error_bank: hỗ trợ 5 trạng thái & khóa giãn cách 24h (Tầng 1)
-- -----------------------------------------------------------------------------
do $$
declare
  v_con record;
begin
  if to_regclass('public.error_bank') is not null then
    for v_con in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'error_bank'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%status%'
    loop
      execute format('alter table public.error_bank drop constraint if exists %I', v_con.conname);
    end loop;

    alter table public.error_bank
      add constraint error_bank_status_check
      check (status in ('new', 'reviewing', 'resolved', 'mastered', 'relapsed'));

    alter table public.error_bank
      add column if not exists unlock_review_at timestamptz,
      add column if not exists resolved_at timestamptz,
      add column if not exists review_pass_count integer not null default 0,
      add column if not exists last_review_verified_reason boolean not null default false,
      add column if not exists mastery_threshold integer not null default 2,
      add column if not exists mastered_at timestamptz;

    -- Tương thích ngược: giữ nguyên dữ liệu đã chốt mastered trước đây
    update public.error_bank
    set resolved_at = coalesce(mastered_at, updated_at, created_at),
        mastered_at = coalesce(mastered_at, updated_at, created_at)
    where status = 'mastered'
      and (resolved_at is null or mastered_at is null);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Bảng nhật ký lượt làm theo Nhãn kỹ năng (student_tag_attempts)
-- -----------------------------------------------------------------------------
create table if not exists public.student_tag_attempts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  tag_id text not null,
  question_id uuid references public.questions(id) on delete set null,
  assignment_id uuid references public.assignments(id) on delete set null,
  submission_id uuid references public.submissions(id) on delete cascade,
  part integer check (part is null or part between 1 and 7),
  is_correct boolean not null default false,
  is_unseen boolean not null default false,
  is_interleaved boolean not null default false,
  is_lucky_guess boolean not null default false,
  time_spent_seconds integer not null default 0,
  audio_replay_count integer not null default 0,
  meets_cbt_threshold boolean not null default false,
  attempt_date date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  attempted_at timestamptz not null default now()
);

create index if not exists idx_student_tag_attempts_lookup
  on public.student_tag_attempts (student_id, tag_id, attempted_at desc);

create index if not exists idx_student_tag_attempts_question
  on public.student_tag_attempts (student_id, question_id);

alter table public.student_tag_attempts
  add column if not exists question_id uuid references public.questions(id) on delete set null,
  add column if not exists assignment_id uuid references public.assignments(id) on delete set null,
  add column if not exists submission_id uuid references public.submissions(id) on delete cascade,
  add column if not exists part integer,
  add column if not exists is_correct boolean not null default false,
  add column if not exists is_unseen boolean not null default false,
  add column if not exists is_interleaved boolean not null default false,
  add column if not exists is_lucky_guess boolean not null default false,
  add column if not exists time_spent_seconds integer not null default 0,
  add column if not exists audio_replay_count integer not null default 0,
  add column if not exists meets_cbt_threshold boolean not null default false,
  add column if not exists attempt_date date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  add column if not exists attempted_at timestamptz not null default now();

-- -----------------------------------------------------------------------------
-- 4. Bảng tổng hợp Làm chủ Chuyển giao theo Nhãn (student_tag_mastery)
-- -----------------------------------------------------------------------------
create table if not exists public.student_tag_mastery (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  tag_id text not null,
  status text not null default 'weak'
    check (status in ('weak', 'resolved_only', 'in_transfer', 'mastered', 'relapsed')),
  total_old_errors integer not null default 0,
  resolved_old_errors integer not null default 0,
  transfer_valid_passes integer not null default 0,
  transfer_distinct_days integer not null default 0,
  recent_unseen_accuracy numeric(5,2),
  mastered_at timestamptz,
  relapsed_at timestamptz,
  relapse_count integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint uq_student_tag_mastery_student_tag unique (student_id, tag_id)
);

alter table public.student_tag_mastery
  add column if not exists status text not null default 'weak',
  add column if not exists total_old_errors integer not null default 0,
  add column if not exists resolved_old_errors integer not null default 0,
  add column if not exists transfer_valid_passes integer not null default 0,
  add column if not exists transfer_distinct_days integer not null default 0,
  add column if not exists recent_unseen_accuracy numeric(5,2),
  add column if not exists mastered_at timestamptz,
  add column if not exists relapsed_at timestamptz,
  add column if not exists relapse_count integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'student_tag_mastery'
      and c.conname = 'uq_student_tag_mastery_student_tag'
  ) then
    alter table public.student_tag_mastery
      add constraint uq_student_tag_mastery_student_tag unique (student_id, tag_id);
  end if;
end $$;

create index if not exists idx_student_tag_mastery_status
  on public.student_tag_mastery (student_id, status);

-- -----------------------------------------------------------------------------
-- 5. RLS, Grants & Realtime cho 2 bảng mới
-- -----------------------------------------------------------------------------
alter table public.student_tag_attempts enable row level security;
alter table public.student_tag_mastery enable row level security;

grant select, insert, update, delete on public.student_tag_attempts to anon, authenticated, service_role;
grant select, insert, update, delete on public.student_tag_mastery to anon, authenticated, service_role;

drop policy if exists "student_pin_select_student_tag_attempts" on public.student_tag_attempts;
create policy "student_pin_select_student_tag_attempts"
  on public.student_tag_attempts for select to anon, authenticated using (true);

drop policy if exists "student_pin_insert_student_tag_attempts" on public.student_tag_attempts;
create policy "student_pin_insert_student_tag_attempts"
  on public.student_tag_attempts for insert to anon, authenticated with check (true);

drop policy if exists "student_pin_select_student_tag_mastery" on public.student_tag_mastery;
create policy "student_pin_select_student_tag_mastery"
  on public.student_tag_mastery for select to anon, authenticated using (true);

drop policy if exists "student_pin_upsert_student_tag_mastery" on public.student_tag_mastery;
create policy "student_pin_upsert_student_tag_mastery"
  on public.student_tag_mastery for all to anon, authenticated using (true) with check (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.student_tag_attempts;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.student_tag_mastery;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Hàm recompute_student_tag_mastery: Thuật toán chuyển giao 3 tầng chuẩn SQL
-- -----------------------------------------------------------------------------
create or replace function public.recompute_student_tag_mastery(
  p_student_id uuid,
  p_tag_id text
)
returns public.student_tag_mastery
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_prev public.student_tag_mastery;
  v_total_old int := 0;
  v_resolved_old int := 0;
  v_valid_passes int := 0;
  v_distinct_days int := 0;
  v_has_interleaved boolean := false;
  v_recent_acc numeric(5,2) := null;
  v_last3_has_wrong boolean := false;
  v_relapse_triggered boolean := false;
  v_next_status text := 'weak';
  v_mastered_at timestamptz := null;
  v_relapsed_at timestamptz := null;
  v_relapse_count int := 0;
  v_since_ts timestamptz := null;
  v_post_mastered_same_sub_wrongs int := 0;
  v_last4_total int := 0;
  v_last4_after_mastered int := 0;
  v_result public.student_tag_mastery;
begin
  if p_student_id is null or nullif(trim(coalesce(p_tag_id, '')), '') is null then
    return null;
  end if;

  select id, teacher_id into v_student
  from public.students
  where id = p_student_id
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_prev
  from public.student_tag_mastery
  where student_id = p_student_id
    and tag_id = p_tag_id
  limit 1;

  -- Đếm câu cũ trên error_bank gắn nhãn này
  select
    count(*)::int,
    count(*) filter (where eb.status in ('resolved', 'mastered'))::int
  into v_total_old, v_resolved_old
  from public.error_bank eb
  where eb.student_id = p_student_id
    and (
      eb.primary_tag = p_tag_id
      or p_tag_id = any(coalesce(eb.error_tags, '{}'::text[]))
    );

  -- Độ chính xác 4 câu MỚI (unseen) gần nhất
  with last4 as (
    select a.is_correct, a.attempted_at
    from public.student_tag_attempts a
    where a.student_id = p_student_id
      and a.tag_id = p_tag_id
      and a.is_unseen = true
    order by a.attempted_at desc
    limit 4
  )
  select
    count(*)::int,
    case when count(*) > 0
      then round((count(*) filter (where is_correct) * 100.0 / count(*))::numeric, 2)
      else null
    end,
    count(*) filter (
      where v_prev.mastered_at is not null and attempted_at > v_prev.mastered_at
    )::int
  into v_last4_total, v_recent_acc, v_last4_after_mastered
  from last4;

  -- Kiểm tra 3 câu MỚI gần nhất có câu sai không
  with last3 as (
    select a.is_correct
    from public.student_tag_attempts a
    where a.student_id = p_student_id
      and a.tag_id = p_tag_id
      and a.is_unseen = true
    order by a.attempted_at desc
    limit 3
  )
  select exists(select 1 from last3 where is_correct = false)
  into v_last3_has_wrong;

  v_mastered_at := v_prev.mastered_at;
  v_relapsed_at := v_prev.relapsed_at;
  v_relapse_count := coalesce(v_prev.relapse_count, 0);

  -- Nếu đang trong trạng thái relapsed, chỉ tính lượt chuyển giao sau thời điểm relapsed_at
  if v_prev.status = 'relapsed' and v_prev.relapsed_at is not null then
    v_since_ts := v_prev.relapsed_at;
  end if;

  -- Chống cày Blocked Drill 1 ngày:
  -- + Mọi lượt interleaved đạt chuẩn CBT đều tính là lượt pass hợp lệ
  -- + Các lượt không interleaved (blocked drill) chỉ tính TỐI ĐA 1 lượt/ngày/nhãn
  with qualifying as (
    select a.*
    from public.student_tag_attempts a
    where a.student_id = p_student_id
      and a.tag_id = p_tag_id
      and a.is_unseen = true
      and a.is_correct = true
      and a.is_lucky_guess = false
      and a.meets_cbt_threshold = true
      and (v_since_ts is null or a.attempted_at > v_since_ts)
  ),
  interleaved_passes as (
    select count(*)::int as cnt
    from qualifying
    where is_interleaved = true
  ),
  blocked_capped_passes as (
    select count(distinct attempt_date)::int as cnt
    from qualifying
    where is_interleaved = false
  ),
  days_agg as (
    select
      count(distinct attempt_date)::int as distinct_days,
      bool_or(is_interleaved) as any_interleaved
    from qualifying
  )
  select
    coalesce((select cnt from interleaved_passes), 0) + coalesce((select cnt from blocked_capped_passes), 0),
    coalesce((select distinct_days from days_agg), 0),
    coalesce((select any_interleaved from days_agg), false)
  into v_valid_passes, v_distinct_days, v_has_interleaved;

  -- Kiểm tra luật Tái phát (Tầng 3) nếu từng đạt Mastered trước đó
  if v_prev.status = 'mastered' or (
    v_prev.mastered_at is not null
    and (v_prev.relapsed_at is null or v_prev.mastered_at >= v_prev.relapsed_at)
  ) then
    select coalesce(max(cnt), 0)::int
    into v_post_mastered_same_sub_wrongs
    from (
      select count(*)::int as cnt
      from public.student_tag_attempts a
      where a.student_id = p_student_id
        and a.tag_id = p_tag_id
        and a.is_unseen = true
        and a.is_correct = false
        and v_prev.mastered_at is not null
        and a.attempted_at > v_prev.mastered_at
        and a.submission_id is not null
      group by a.submission_id
    ) sub_wrongs;

    if v_post_mastered_same_sub_wrongs >= 2
       or (v_last4_total >= 4 and v_last4_after_mastered >= 1 and coalesce(v_recent_acc, 100) < 70) then
      v_relapse_triggered := true;
    end if;
  end if;

  if v_relapse_triggered then
    v_next_status := 'relapsed';
    v_relapsed_at := now();
    v_relapse_count := v_relapse_count + 1;
  elsif v_prev.status = 'relapsed' then
    -- Đang tái phát: cần đạt lại >= 2 lượt pass câu mới hợp lệ ở >= 2 ngày khác nhau sau lúc tái phát
    if v_valid_passes >= 2 and v_distinct_days >= 2 and not v_last3_has_wrong then
      v_next_status := 'mastered';
      v_mastered_at := now();
    else
      v_next_status := 'relapsed';
    end if;
  elsif (v_valid_passes >= 3 or (v_valid_passes >= 2 and v_has_interleaved))
        and v_distinct_days >= 2
        and not v_last3_has_wrong then
    v_next_status := 'mastered';
    v_mastered_at := coalesce(v_prev.mastered_at, now());
  elsif v_prev.status = 'mastered' and not v_relapse_triggered then
    -- Bảo toàn tương thích ngược nếu đã từng chốt mastered mà chưa tái phát
    v_next_status := 'mastered';
    v_mastered_at := coalesce(v_prev.mastered_at, now());
  elsif v_valid_passes > 0 then
    v_next_status := 'in_transfer';
  elsif v_total_old > 0 and v_resolved_old >= v_total_old then
    v_next_status := 'resolved_only';
  else
    v_next_status := 'weak';
  end if;

  insert into public.student_tag_mastery (
    teacher_id, student_id, tag_id, status,
    total_old_errors, resolved_old_errors,
    transfer_valid_passes, transfer_distinct_days,
    recent_unseen_accuracy, mastered_at, relapsed_at, relapse_count, updated_at
  ) values (
    v_student.teacher_id, p_student_id, p_tag_id, v_next_status,
    v_total_old, v_resolved_old,
    v_valid_passes, v_distinct_days,
    v_recent_acc, v_mastered_at, v_relapsed_at, v_relapse_count, now()
  )
  on conflict (student_id, tag_id) do update
  set
    teacher_id = excluded.teacher_id,
    status = excluded.status,
    total_old_errors = excluded.total_old_errors,
    resolved_old_errors = excluded.resolved_old_errors,
    transfer_valid_passes = excluded.transfer_valid_passes,
    transfer_distinct_days = excluded.transfer_distinct_days,
    recent_unseen_accuracy = excluded.recent_unseen_accuracy,
    mastered_at = excluded.mastered_at,
    relapsed_at = excluded.relapsed_at,
    relapse_count = excluded.relapse_count,
    updated_at = now()
  returning * into v_result;

  -- Đồng bộ trạng thái trên bảng error_bank cho các câu có primary_tag = p_tag_id
  if v_next_status = 'mastered' then
    update public.error_bank
    set status = 'mastered',
        mastered_at = coalesce(mastered_at, v_mastered_at, now()),
        updated_at = now()
    where student_id = p_student_id
      and primary_tag = p_tag_id
      and status in ('resolved', 'relapsed');
  elsif v_next_status = 'relapsed' then
    update public.error_bank
    set status = 'relapsed',
        mastered_at = null,
        updated_at = now()
    where student_id = p_student_id
      and primary_tag = p_tag_id
      and status = 'mastered';
  end if;

  return v_result;
end;
$$;

grant execute on function public.recompute_student_tag_mastery(uuid, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Cập nhật sync_student_question_outcomes (gắn khóa 24h khi sai/khoanh đại)
-- -----------------------------------------------------------------------------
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
  v_now timestamptz := now();
  v_synced_count integer := 0;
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
      select * into v_q from public.questions q where q.id = v_q_id limit 1;
      v_part := coalesce(nullif(v_item->>'part', '')::integer, v_q.part, v_existing.part, 5);

      select coalesce(array_agg(elem::text), '{}'::text[]) into v_err_tags
      from jsonb_array_elements_text(coalesce(v_item->'error_tags', '[]'::jsonb)) as elem;

      select coalesce(array_agg(elem::text), v_err_tags) into v_auto_tags
      from jsonb_array_elements_text(coalesce(v_item->'auto_tags', v_item->'error_tags', '[]'::jsonb)) as elem;

      if v_existing.id is null then
        insert into public.error_bank (
          teacher_id, student_id, question_id, assignment_id, source_label, part,
          question_text, passage_text, audio_script, audio_url, group_id,
          options, correct_option, selected_option, last_selected_option, last_is_lucky_guess,
          explanation, evidence_sentence, error_tags, primary_tag, auto_tags,
          tag_source, tag_verified, auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          wrong_count, self_practice_correct_count, consecutive_correct_count,
          mastery_threshold, unlock_review_at, mastered_at, teacher_note, status, updated_at
        )
        values (
          v_student.teacher_id, p_student_id, v_q_id, coalesce(v_assignment_id, v_q.assignment_id),
          coalesce(nullif(v_item->>'source_label', ''), v_q.source_label, 'Bài tập'),
          v_part, coalesce(nullif(v_item->>'question_text', ''), v_q.question_text, ''),
          coalesce(v_item->>'passage_text', v_q.passage_text),
          coalesce(v_item->>'audio_script', v_q.audio_script),
          coalesce(v_item->>'audio_url', v_q.audio_url),
          coalesce(nullif(v_item->>'group_id', '')::text, v_q.group_id),
          coalesce(v_item->'options', v_q.options, '{}'::jsonb),
          coalesce(nullif(v_item->>'correct_option', ''), v_q.correct_option, 'A'),
          v_selected, v_selected, v_is_lucky,
          coalesce(v_item->>'explanation', v_q.explanation, ''),
          coalesce(v_item->>'evidence_sentence', v_q.evidence_sentence),
          v_err_tags, nullif(v_item->>'primary_tag', ''), v_auto_tags,
          'auto', false, nullif(v_item->>'auto_confidence', '')::numeric,
          v_item->>'auto_tag_reason', v_item->'diagnostic_evidence', v_item->>'sub_skill',
          1, 0, 0, v_threshold, v_now + interval '24 hours', null,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự động đưa vào Kho câu yếu.' else '' end,
          'new', v_now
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
          unlock_review_at = v_now + interval '24 hours',
          last_review_verified_reason = false,
          mastered_at = null,
          status = case when v_existing.status in ('mastered', 'resolved') then 'relapsed' else coalesce(v_existing.status, 'new') end,
          error_tags = case when coalesce(v_existing.tag_verified, false) then error_tags else (case when array_length(v_err_tags, 1) > 0 then v_err_tags else error_tags end) end,
          primary_tag = case when coalesce(v_existing.tag_verified, false) then primary_tag else coalesce(nullif(v_item->>'primary_tag', ''), primary_tag) end,
          auto_tags = case when array_length(v_auto_tags, 1) > 0 then v_auto_tags else auto_tags end,
          updated_at = v_now
        where id = v_existing.id;
      end if;
      v_synced_count := v_synced_count + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'synced_count', v_synced_count,
    'newly_mastered_ids', '[]'::jsonb,
    'reopened_ids', to_jsonb(v_reopened_ids)
  );
end;
$$;

grant execute on function public.sync_student_question_outcomes(uuid, jsonb, integer) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 8. RPC Mới (Tầng 1): record_error_review_attempt — BẮT BUỘC kiểm tra khóa 24h tại server
-- -----------------------------------------------------------------------------
create or replace function public.record_error_review_attempt(
  p_pin text,
  p_error_bank_id uuid,
  p_is_correct boolean,
  p_verified_reason boolean default false,
  p_is_lucky_guess boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_err public.error_bank;
  v_updated public.error_bank;
  v_now timestamptz := now();
  v_tag text;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Vui lòng nhập mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không chính xác.';
  end if;

  select * into v_err
  from public.error_bank
  where id = p_error_bank_id
    and student_id = v_student.id
  limit 1;

  if v_err.id is null then
    raise exception 'Không tìm thấy câu yếu thuộc tài khoản của em.';
  end if;

  -- RÀO CHẮN SERVER: Nếu chưa qua khóa 24 giờ thì từ chối nâng trạng thái
  if v_err.unlock_review_at is not null and v_now < v_err.unlock_review_at then
    return jsonb_build_object(
      'id', v_err.id,
      'locked', true,
      'unlock_review_at', v_err.unlock_review_at,
      'status', v_err.status,
      'resolved_at', v_err.resolved_at,
      'review_pass_count', coalesce(v_err.review_pass_count, 0),
      'last_review_verified_reason', coalesce(v_err.last_review_verified_reason, false),
      'message', 'Câu này đang trong thời gian giãn cách 24 giờ để tránh học vẹt.'
    );
  end if;

  if coalesce(p_is_correct, false)
     and coalesce(p_verified_reason, false)
     and not coalesce(p_is_lucky_guess, false) then
    -- Tầng 1: CHỈ nâng lên resolved (TUYỆT ĐỐI không tự lên mastered từ câu cũ)
    update public.error_bank
    set
      status = case when status = 'mastered' then 'mastered' else 'resolved' end,
      resolved_at = coalesce(resolved_at, v_now),
      review_pass_count = coalesce(review_pass_count, 0) + 1,
      self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
      consecutive_correct_count = coalesce(consecutive_correct_count, 0) + 1,
      last_review_verified_reason = true,
      last_is_lucky_guess = false,
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  else
    -- Làm sai lại hoặc khoanh đại / chưa xác nhận lý do -> giữ reviewing và khóa lại 24h nếu sai
    update public.error_bank
    set
      status = case when coalesce(p_is_correct, false) then status else 'reviewing' end,
      wrong_count = case when coalesce(p_is_correct, false) then coalesce(wrong_count, 1) else coalesce(wrong_count, 1) + 1 end,
      consecutive_correct_count = case when coalesce(p_is_correct, false) then coalesce(consecutive_correct_count, 0) else 0 end,
      last_review_verified_reason = false,
      unlock_review_at = case when coalesce(p_is_correct, false) then unlock_review_at else v_now + interval '24 hours' end,
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  end if;

  -- Cập nhật thống kê nhãn kỹ năng liên quan
  if v_updated.primary_tag is not null then
    perform public.recompute_student_tag_mastery(v_student.id, v_updated.primary_tag);
  end if;
  if v_updated.error_tags is not null then
    foreach v_tag in array v_updated.error_tags
    loop
      if v_tag <> coalesce(v_updated.primary_tag, '') and v_tag not like 'beh_%' then
        perform public.recompute_student_tag_mastery(v_student.id, v_tag);
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'locked', false,
    'unlock_review_at', v_updated.unlock_review_at,
    'status', v_updated.status,
    'resolved_at', v_updated.resolved_at,
    'review_pass_count', coalesce(v_updated.review_pass_count, 0),
    'last_review_verified_reason', coalesce(v_updated.last_review_verified_reason, false),
    'consecutive_correct_count', coalesce(v_updated.consecutive_correct_count, 0),
    'updated_at', v_updated.updated_at
  );
end;
$$;

grant execute on function public.record_error_review_attempt(text, uuid, boolean, boolean, boolean) to anon, authenticated, service_role;

-- Nút "Mở khóa sớm (GV)" dành riêng cho giáo viên chữa bài trực tiếp trên lớp
create or replace function public.unlock_error_review_early(
  p_error_bank_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.error_bank;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  update public.error_bank
  set unlock_review_at = now(),
      updated_at = now()
  where id = p_error_bank_id
    and teacher_id = auth.uid()
  returning * into v_updated;

  if v_updated.id is null then
    raise exception 'Không tìm thấy câu yếu thuộc quyền quản lý của giáo viên.';
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'unlock_review_at', v_updated.unlock_review_at,
    'status', v_updated.status
  );
end;
$$;

grant execute on function public.unlock_error_review_early(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Cập nhật submit_student_exam: khóa 24h câu sai + lưu tag_attempts & Transfer Mastery
-- -----------------------------------------------------------------------------
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb
);
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb
);
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb
);

create or replace function public.submit_student_exam(
  p_code text,
  p_pin text,
  p_started_at timestamptz,
  p_total_seconds integer,
  p_tab_switch_count integer,
  p_time_log_by_part jsonb,
  p_answers jsonb,
  p_auto_analysis jsonb default '[]'::jsonb,
  p_tag_attempts jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_student record;
  v_submission_id uuid;
  v_q record;
  v_ans jsonb;
  v_ana jsonb;
  v_tag_item jsonb;
  v_selected text;
  v_initial text;
  v_text_answer text;
  v_multi_selected jsonb;
  v_q_format text;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_time_spent int;
  v_changes int;
  v_replays int;
  v_score_correct int := 0;
  v_score_total int := 0;
  v_existing_err record;
  v_review_items jsonb := '[]'::jsonb;
  v_auto_tags_json jsonb;
  v_auto_tags_arr text[];
  v_primary_tag text;
  v_sub_skill text;
  v_confidence numeric(3,2);
  v_reason text;
  v_diagnostic_evidence jsonb;
  v_merged_tags text[];
  v_beh_tag text;
  v_track text;
  v_scale_type text := 'toeic_raw';
  v_scaled_score numeric(4,2) := null;
  v_is_estimated_band boolean := false;
  v_primary_skill_section text := 'reading';
  v_listening_count int := 0;
  v_reading_count int := 0;
  v_breakdown jsonb := '{}'::jsonb;
  v_bk_cur jsonb;
  v_bk_correct int;
  v_bk_total int;
  v_stu_multi text[];
  v_exp_multi text[];
  v_latest_tags jsonb;
  v_latest_reason text;
  v_latest_primary text;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_seen_before boolean;
  v_q_tag_list text[];
  v_tag text;
  v_touched_tags text[] := '{}';
  v_is_interleaved boolean;
  v_meets_cbt boolean;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập.';
  end if;

  select s.* into v_student
  from public.students s
  where s.teacher_id = v_assign.teacher_id
    and trim(upper(s.pin_code)) = trim(upper(p_pin))
    and (
      v_assign.student_id = s.id
      or coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = s.id
          and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
      )
      or (
        v_assign.student_id is null
        and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
  order by s.created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN không hợp lệ hoặc bạn không có quyền nộp bài này.';
  end if;

  insert into public.submissions (
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status
  )
  values (
    v_assign.id, v_student.id, coalesce(p_started_at, v_now), v_now,
    greatest(0, p_total_seconds), 0, 0, greatest(0, p_tab_switch_count),
    coalesce(p_time_log_by_part, '{}'::jsonb), 'submitted'
  )
  returning id into v_submission_id;

  for v_q in
    select * from public.questions where assignment_id = v_assign.id order by order_index asc
  loop
    v_score_total := v_score_total + 1;
    v_q_format := coalesce(v_q.question_format, 'mcq_single');

    if v_q.skill_section = 'listening' then
      v_listening_count := v_listening_count + 1;
    else
      v_reading_count := v_reading_count + 1;
    end if;

    -- Kiểm tra xem câu hỏi này học sinh đã từng gặp TRƯỚC lần nộp này chưa
    select (
      exists (
        select 1 from public.submission_answers sa
        join public.submissions sub on sub.id = sa.submission_id
        where sub.student_id = v_student.id
          and sub.id <> v_submission_id
          and sa.question_id = v_q.id
      )
      or exists (
        select 1 from public.error_bank eb
        where eb.student_id = v_student.id
          and eb.question_id = v_q.id
      )
    ) into v_seen_before;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    v_selected := nullif(trim(coalesce(v_ans->>'selected_option', '')), '');
    v_initial := nullif(trim(coalesce(v_ans->>'initial_option', '')), '');
    v_text_answer := nullif(trim(coalesce(v_ans->>'text_answer', '')), '');
    v_multi_selected := case
      when v_ans ? 'multi_selected_options' and jsonb_typeof(v_ans->'multi_selected_options') = 'array'
        then v_ans->'multi_selected_options'
      else null
    end;

    v_is_lucky := coalesce((v_ans->>'is_lucky_guess')::boolean, false);
    v_time_spent := greatest(0, coalesce((v_ans->>'time_spent_seconds')::int, 0));
    v_changes := greatest(0, coalesce((v_ans->>'answer_change_count')::int, 0));
    v_replays := greatest(0, coalesce((v_ans->>'audio_replay_count')::int, 0));

    if v_q_format in ('gap_fill', 'short_answer') then
      v_is_correct := public.grade_text_answer(
        coalesce(v_text_answer, v_selected),
        v_q.accepted_answers,
        v_q.correct_option
      );
      if v_selected is null and v_text_answer is not null then
        v_selected := left(v_text_answer, 200);
      end if;
    elsif v_q_format = 'mcq_multi' then
      select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
      into v_stu_multi
      from jsonb_array_elements_text(coalesce(v_multi_selected, '[]'::jsonb)) x
      where trim(x) <> '';

      if jsonb_typeof(coalesce(v_q.accepted_answers, '[]'::jsonb)) = 'array'
         and jsonb_array_length(coalesce(v_q.accepted_answers, '[]'::jsonb)) > 0 then
        select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
        into v_exp_multi
        from jsonb_array_elements_text(v_q.accepted_answers) x
        where trim(x) <> '';
      else
        select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
        into v_exp_multi
        from unnest(regexp_split_to_array(coalesce(v_q.correct_option, ''), '[,;\s]+')) x
        where trim(x) <> '';
      end if;

      v_is_correct := (coalesce(array_length(v_exp_multi, 1), 0) > 0 and v_stu_multi = v_exp_multi);
      if v_selected is null and coalesce(array_length(v_stu_multi, 1), 0) > 0 then
        v_selected := array_to_string(v_stu_multi, ',');
      end if;
    else
      v_is_correct := (
        v_selected is not null
        and lower(trim(v_selected)) = lower(trim(coalesce(v_q.correct_option, '')))
      );
    end if;

    if v_is_correct then
      v_score_correct := v_score_correct + 1;
    end if;

    v_bk_cur := coalesce(v_breakdown->v_q_format, '{"correct":0,"total":0}'::jsonb);
    v_bk_correct := coalesce((v_bk_cur->>'correct')::int, 0) + case when v_is_correct then 1 else 0 end;
    v_bk_total := coalesce((v_bk_cur->>'total')::int, 0) + 1;
    v_breakdown := jsonb_set(
      v_breakdown,
      array[v_q_format],
      jsonb_build_object('correct', v_bk_correct, 'total', v_bk_total)
    );

    insert into public.submission_answers (
      submission_id, question_id, selected_option, initial_option,
      text_answer, multi_selected_options,
      is_correct, is_lucky_guess, time_spent_seconds,
      answer_change_count, audio_replay_count
    ) values (
      v_submission_id, v_q.id, v_selected, v_initial,
      v_text_answer, v_multi_selected,
      v_is_correct, v_is_lucky, v_time_spent,
      v_changes, v_replays
    );

    -- Ghi Error Bank cho câu sai / bỏ trống / khoanh đại kèm khóa 24h
    v_primary_tag := null;
    v_reason := null;
    v_diagnostic_evidence := null;

    if (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then
      select elem into v_ana
      from jsonb_array_elements(coalesce(p_auto_analysis, '[]'::jsonb)) elem
      where (elem->>'question_id')::uuid = v_q.id
      limit 1;

      if v_ana is not null and jsonb_typeof(v_ana->'error_tags') = 'array' and jsonb_array_length(v_ana->'error_tags') > 0 then
        v_auto_tags_json := v_ana->'error_tags';
        v_primary_tag := nullif(trim(coalesce(v_ana->>'primary_tag', '')), '');
        v_sub_skill := nullif(trim(coalesce(v_ana->>'sub_skill', '')), '');
        v_confidence := greatest(0.00, least(1.00, coalesce((v_ana->>'auto_confidence')::numeric(3,2), 0.70)));
        v_reason := nullif(trim(coalesce(v_ana->>'auto_tag_reason', '')), '');
        v_diagnostic_evidence := case
          when v_ana ? 'diagnostic_evidence' and jsonb_typeof(v_ana->'diagnostic_evidence') = 'object'
            then v_ana->'diagnostic_evidence'
          else null
        end;
      else
        v_primary_tag := case
          when v_q.part = 1 then 'p1_passive_being_confusion'
          when v_q.part = 2 then 'p2_indirect_response'
          when v_q.part in (3, 4) then 'p34_missed_opening'
          when v_q.part = 7 then 'p7_scanning_miss'
          else 'p56_vocab_context'
        end;
        v_auto_tags_json := jsonb_build_array(v_primary_tag);
        if v_is_lucky and v_primary_tag <> 'beh_lucky_guess' then
          v_auto_tags_json := v_auto_tags_json || jsonb_build_array('beh_lucky_guess');
        end if;
        v_sub_skill := format('Kỹ năng Part %s', v_q.part);
        v_confidence := 0.65;
        v_reason := 'Gắn nhãn tự động mặc định theo dạng câu hỏi & hành vi làm bài (chờ GV kiểm tra)';
        v_diagnostic_evidence := null;
      end if;

      select coalesce(array_agg(distinct x), '{}'::text[]) into v_auto_tags_arr
      from jsonb_array_elements_text(v_auto_tags_json) x;

      if v_primary_tag is null and coalesce(array_length(v_auto_tags_arr, 1), 0) > 0 then
        v_primary_tag := v_auto_tags_arr[1];
      end if;

      select * into v_existing_err
      from public.error_bank
      where student_id = v_student.id
        and question_id = v_q.id
      order by created_at desc
      limit 1;

      if v_existing_err.id is not null then
        v_merged_tags := coalesce(v_existing_err.error_tags, '{}'::text[]);
        foreach v_beh_tag in array v_auto_tags_arr
        loop
          if v_beh_tag like 'beh_%' and not (v_beh_tag = any(v_merged_tags)) then
            v_merged_tags := array_append(v_merged_tags, v_beh_tag);
          end if;
        end loop;

        update public.error_bank
        set consecutive_correct_count = 0,
            wrong_count = coalesce(wrong_count, 1) + 1,
            audio_script = coalesce(v_q.audio_script, audio_script),
            selected_option = v_selected,
            last_selected_option = v_selected,
            last_time_spent_seconds = v_time_spent,
            last_is_lucky_guess = v_is_lucky,
            unlock_review_at = v_now + interval '24 hours',
            last_review_verified_reason = false,
            mastered_at = null,
            status = case when status in ('mastered', 'resolved') then 'relapsed' else coalesce(status, 'new') end,
            error_tags = case when coalesce(tag_verified, false) then v_merged_tags else v_auto_tags_arr end,
            primary_tag = case when coalesce(tag_verified, false) then primary_tag else v_primary_tag end,
            auto_tags = v_auto_tags_json,
            auto_tag_reason = v_reason,
            diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
            sub_skill = case when coalesce(tag_verified, false) then sub_skill else v_sub_skill end,
            updated_at = v_now
        where id = v_existing_err.id
          and student_id = v_student.id;
      else
        insert into public.error_bank (
          teacher_id, student_id, question_id, assignment_id, source_label, part,
          question_text, passage_text, audio_script, audio_url, group_id,
          options, correct_option, selected_option,
          explanation, evidence_sentence, error_tags,
          primary_tag, auto_tags, tag_source, tag_verified,
          auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          last_selected_option, last_time_spent_seconds, last_is_lucky_guess,
          wrong_count, self_practice_correct_count,
          unlock_review_at, review_pass_count, last_review_verified_reason,
          teacher_note, status, consecutive_correct_count, updated_at
        ) values (
          v_assign.teacher_id, v_student.id, v_q.id, v_assign.id, v_q.source_label, v_q.part,
          v_q.question_text, v_q.passage_text, v_q.audio_script, v_q.audio_url, v_q.group_id,
          v_q.options, coalesce(v_q.correct_option, ''), v_selected,
          v_q.explanation, v_q.evidence_sentence, v_auto_tags_arr,
          v_primary_tag, v_auto_tags_json, 'auto', false,
          v_confidence, v_reason, v_diagnostic_evidence, v_sub_skill,
          v_selected, v_time_spent, v_is_lucky,
          1, 0,
          v_now + interval '24 hours', 0, false,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự gắn nhãn.' else '' end,
          'new', 0, v_now
        );
      end if;
    end if;

    -- Lưu bằng chứng Chuyển giao theo Nhãn (cho MỌI câu hỏi: cả ĐÚNG lẫn SAI)
    v_meets_cbt := (
      v_is_correct
      and not v_is_lucky
      and (
        (v_q.part <= 4 and v_replays <= 1)
        or (v_q.part = 5 and (v_time_spent = 0 or v_time_spent <= 30))
        or (v_q.part = 6 and (v_time_spent = 0 or v_time_spent <= 35))
        or (v_q.part >= 7 and (v_time_spent = 0 or v_time_spent <= 85))
      )
    );

    -- Đọc target_tags từ payload p_tag_attempts trước, nếu không có thì fallback questions.target_tags
    select elem into v_tag_item
    from jsonb_array_elements(coalesce(p_tag_attempts, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    if v_tag_item is not null and jsonb_typeof(v_tag_item->'target_tags') = 'array' then
      select coalesce(array_agg(distinct t), '{}'::text[]) into v_q_tag_list
      from jsonb_array_elements_text(v_tag_item->'target_tags') t
      where trim(t) <> '' and t not like 'beh_%';
      v_is_interleaved := coalesce((v_tag_item->>'is_interleaved')::boolean, false);
    else
      select coalesce(array_agg(distinct t), '{}'::text[]) into v_q_tag_list
      from unnest(coalesce(v_q.target_tags, '{}'::text[])) t
      where trim(t) <> '' and t not like 'beh_%';
      v_is_interleaved := (v_assign.type in ('mini_test', 'full_test'));
    end if;

    foreach v_tag in array v_q_tag_list
    loop
      insert into public.student_tag_attempts (
        teacher_id, student_id, tag_id, question_id, assignment_id, submission_id,
        part, is_correct, is_unseen, is_interleaved, is_lucky_guess,
        time_spent_seconds, audio_replay_count, meets_cbt_threshold,
        attempt_date, attempted_at
      ) values (
        v_assign.teacher_id, v_student.id, v_tag, v_q.id, v_assign.id, v_submission_id,
        v_q.part, v_is_correct, not coalesce(v_seen_before, false), v_is_interleaved, v_is_lucky,
        v_time_spent, v_replays, v_meets_cbt,
        v_today, v_now
      );
      if not (v_tag = any(v_touched_tags)) then
        v_touched_tags := array_append(v_touched_tags, v_tag);
      end if;
    end loop;

    if v_assign.show_result_immediately then
      select eb.primary_tag, eb.auto_tag_reason, eb.diagnostic_evidence
      into v_latest_primary, v_latest_reason, v_diagnostic_evidence
      from public.error_bank eb
      where eb.student_id = v_student.id
        and eb.question_id = v_q.id
      limit 1;

      v_review_items := v_review_items || jsonb_build_object(
        'question_id', v_q.id,
        'order_index', v_q.order_index,
        'part', v_q.part,
        'group_id', v_q.group_id,
        'source_label', v_q.source_label,
        'audio_url', v_q.audio_url,
        'audio_script', v_q.audio_script,
        'passage_text', v_q.passage_text,
        'question_text', v_q.question_text,
        'options', v_q.options,
        'selected_option', v_selected,
        'text_answer', v_text_answer,
        'multi_selected_options', v_multi_selected,
        'correct_option', v_q.correct_option,
        'accepted_answers', coalesce(v_q.accepted_answers, '[]'::jsonb),
        'question_format', v_q_format,
        'word_limit_rule', v_q.word_limit_rule,
        'shared_options_pool', v_q.shared_options_pool,
        'is_correct', v_is_correct,
        'is_lucky_guess', v_is_lucky,
        'explanation', v_q.explanation,
        'evidence_sentence', v_q.evidence_sentence,
        'primary_tag', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then coalesce(v_latest_primary, v_primary_tag) else null end,
        'auto_tag_reason', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then coalesce(v_latest_reason, v_reason) else null end,
        'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
      );
    end if;
  end loop;

  -- Đồng bộ làm chủ 3 tầng cho toàn bộ nhãn kỹ năng vừa đụng tới
  foreach v_tag in array v_touched_tags
  loop
    perform public.recompute_student_tag_mastery(v_student.id, v_tag);
  end loop;

  v_track := coalesce(v_assign.track, 'toeic');
  v_primary_skill_section := case when v_listening_count > v_reading_count then 'listening' else 'reading' end;

  if v_track = 'ielts' then
    v_scale_type := 'ielts_band';
    v_scaled_score := public.compute_ielts_band(v_score_correct, v_score_total, v_primary_skill_section);
    v_is_estimated_band := (v_score_total <> 40);
  elsif v_track = 'thptqg' then
    v_scale_type := 'scale_10';
    v_scaled_score := case
      when v_score_total > 0 then round((v_score_correct::numeric / v_score_total::numeric) * 10.0, 2)
      else 0.0
    end;
  else
    v_scale_type := 'toeic_raw';
    v_scaled_score := null;
  end if;

  update public.submissions
  set score_correct = v_score_correct,
      score_total = v_score_total,
      scaled_score = v_scaled_score,
      score_scale_type = v_scale_type,
      section_breakdown = v_breakdown
  where id = v_submission_id;

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'assignment_title', v_assign.title,
    'student_name', v_student.name,
    'score_correct', v_score_correct,
    'score_total', v_score_total,
    'scaled_score', v_scaled_score,
    'score_scale_type', v_scale_type,
    'is_estimated_band', v_is_estimated_band,
    'section_breakdown', v_breakdown,
    'total_seconds', p_total_seconds,
    'show_result_immediately', v_assign.show_result_immediately,
    'review_items', v_review_items
  );
end;
$$;

grant execute on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb
) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 10. Cập nhật get_student_weakness_profile: trả kèm trường khóa 24h & trạng thái mới
-- -----------------------------------------------------------------------------
create or replace function public.get_student_weakness_profile(
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_error_items jsonb;
  v_part_stats jsonb;
  v_recent_time_logs jsonb;
  v_due_vocab int := 0;
  v_approved_vocab int := 0;
  v_top_missed jsonb := '[]'::jsonb;
  v_pending_assignments jsonb := '[]'::jsonb;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Vui lòng nhập mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không chính xác.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', eb.id,
        'student_id', eb.student_id,
        'question_id', eb.question_id,
        'assignment_id', q.assignment_id,
        'track', coalesce(a.track, 'toeic'),
        'source_label', coalesce(q.source_label, eb.source_label),
        'part', coalesce(q.part, eb.part),
        'group_id', q.group_id,
        'audio_url', q.audio_url,
        'audio_script', coalesce(q.audio_script, eb.audio_script),
        'passage_text', coalesce(q.passage_text, eb.passage_text),
        'question_text', coalesce(nullif(q.question_text, ''), eb.question_text),
        'options', coalesce(q.options, eb.options),
        'correct_option', coalesce(q.correct_option, eb.correct_option),
        'selected_option', eb.selected_option,
        'explanation', coalesce(nullif(q.explanation, ''), eb.explanation),
        'evidence_sentence', coalesce(q.evidence_sentence, eb.evidence_sentence),
        'error_tags', to_jsonb(coalesce(eb.error_tags, '{}'::text[])),
        'primary_tag', eb.primary_tag,
        'auto_tags', coalesce(eb.auto_tags, '[]'::jsonb),
        'tag_source', coalesce(eb.tag_source, 'auto'),
        'tag_verified', coalesce(eb.tag_verified, false),
        'auto_confidence', coalesce(eb.auto_confidence, 0),
        'auto_tag_reason', eb.auto_tag_reason,
        'diagnostic_evidence', eb.diagnostic_evidence,
        'sub_skill', eb.sub_skill,
        'last_selected_option', eb.last_selected_option,
        'last_time_spent_seconds', coalesce(eb.last_time_spent_seconds, 0),
        'last_is_lucky_guess', coalesce(eb.last_is_lucky_guess, false),
        'wrong_count', coalesce(eb.wrong_count, 1),
        'self_practice_correct_count', coalesce(eb.self_practice_correct_count, 0),
        'teacher_note', eb.teacher_note,
        'status', eb.status,
        'consecutive_correct_count', eb.consecutive_correct_count,
        'unlock_review_at', eb.unlock_review_at,
        'resolved_at', eb.resolved_at,
        'review_pass_count', coalesce(eb.review_pass_count, 0),
        'last_review_verified_reason', coalesce(eb.last_review_verified_reason, false),
        'mastered_at', eb.mastered_at,
        'visual_chunks', coalesce(eb.visual_chunks, '[]'::jsonb),
        'created_at', eb.created_at,
        'updated_at', coalesce(eb.updated_at, eb.created_at)
      )
      order by
        case when eb.status = 'relapsed' then 0 else 1 end asc,
        eb.updated_at desc,
        eb.created_at desc
    ),
    '[]'::jsonb
  ) into v_error_items
  from public.error_bank eb
  left join public.questions q on q.id = eb.question_id
  left join public.assignments a on a.id = q.assignment_id
  where eb.student_id = v_student.id
    and eb.status in ('new', 'reviewing', 'resolved', 'relapsed')
    and (a.id is null or coalesce(a.status, 'published') = 'published');

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'part', ps.part,
        'total_answered', ps.total_answered,
        'correct_count', ps.correct_count,
        'lucky_guess_count', ps.lucky_guess_count,
        'lucky_guess_correct_count', ps.lucky_guess_correct_count,
        'avg_time_seconds', ps.avg_time_seconds,
        'total_time_seconds', ps.total_time_seconds
      )
      order by ps.part asc
    ),
    '[]'::jsonb
  ) into v_part_stats
  from (
    select
      q.part,
      count(*)::int as total_answered,
      count(*) filter (where sa.is_correct)::int as correct_count,
      count(*) filter (where sa.is_lucky_guess)::int as lucky_guess_count,
      count(*) filter (where sa.is_lucky_guess and sa.is_correct)::int as lucky_guess_correct_count,
      coalesce(round(avg(greatest(0, sa.time_spent_seconds))), 0)::int as avg_time_seconds,
      coalesce(sum(greatest(0, sa.time_spent_seconds)), 0)::int as total_time_seconds
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    join public.questions q on q.id = sa.question_id
    where s.student_id = v_student.id
    group by q.part
  ) ps;

  select coalesce(jsonb_agg(t.time_log_by_part), '[]'::jsonb)
  into v_recent_time_logs
  from (
    select time_log_by_part
    from public.submissions
    where student_id = v_student.id
    order by submitted_at desc
    limit 5
  ) t;

  select
    count(*) filter (where next_review_at <= now())::int,
    count(*)::int
  into v_due_vocab, v_approved_vocab
  from public.vocab_cards
  where student_id = v_student.id
    and coalesce(status, 'approved') = 'approved';

  select coalesce(jsonb_agg(mw.word), '[]'::jsonb)
  into v_top_missed
  from (
    select trim(w) as word, count(*) as cnt
    from public.vocab_game_sessions vgs,
         lateral jsonb_array_elements_text(coalesce(vgs.missed_words, '[]'::jsonb)) w
    where vgs.student_id = v_student.id
      and trim(w) <> ''
    group by trim(w)
    order by cnt desc, trim(w) asc
    limit 10
  ) mw;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'code', a.code,
        'title', a.title,
        'type', a.type,
        'time_limit_minutes', a.time_limit_minutes,
        'question_count', (select count(*)::int from public.questions q where q.assignment_id = a.id),
        'parts', coalesce((
          select jsonb_agg(distinct q.part order by q.part)
          from public.questions q
          where q.assignment_id = a.id
        ), '[]'::jsonb)
      )
      order by a.created_at desc
    ),
    '[]'::jsonb
  ) into v_pending_assignments
  from public.assignments a
  where coalesce(a.status, 'published') = 'published'
    and a.teacher_id = v_student.teacher_id
    and (
      a.student_id = v_student.id
      or coalesce(a.assigned_student_ids, '[]'::jsonb) ? v_student.id::text
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = v_student.id
          and coalesce(a.target_class_ids, '[]'::jsonb) ? cm.class_id::text
      )
      or (
        a.student_id is null
        and jsonb_array_length(coalesce(a.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(a.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
    and not exists (
      select 1 from public.submissions s
      where s.assignment_id = a.id and s.student_id = v_student.id
    );

  return jsonb_build_object(
    'student', jsonb_build_object('id', v_student.id, 'name', v_student.name),
    'error_items', v_error_items,
    'part_stats', v_part_stats,
    'recent_time_logs', v_recent_time_logs,
    'vocab_summary', jsonb_build_object(
      'due_count', coalesce(v_due_vocab, 0),
      'approved_total', coalesce(v_approved_vocab, 0),
      'top_missed_words', v_top_missed
    ),
    'pending_assignments', v_pending_assignments
  );
end;
$$;

grant execute on function public.get_student_weakness_profile(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 11. Cập nhật get_student_progress_summary: Trụ cột 3 tách 5% Resolved + 15% Transfer Mastered
-- -----------------------------------------------------------------------------
create or replace function public.get_student_progress_summary(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_checkpoints jsonb;
  v_parts jsonb;
  v_part5_avg_seconds numeric;
  v_part5_count int := 0;
  v_part7_avg_seconds numeric;
  v_total_answered int := 0;
  v_total_submissions int := 0;
  v_global_lucky_rate numeric := 0;
  v_recent_lucky_rate numeric := 0;
  v_last_submission_at timestamptz;
  v_submissions_14d int := 0;
  v_err_total int := 0;
  v_err_resolved int := 0;
  v_err_mastered int := 0;
  v_err_relapsed int := 0;
  v_err_active int := 0;
  v_err_verified int := 0;
  v_err_repeat int := 0;
  v_total_tracked_tags int := 0;
  v_transfer_mastered_tags int := 0;
  v_relapsed_tags int := 0;
  v_tag_mastery_list jsonb := '[]'::jsonb;
  v_vocab_approved int := 0;
  v_vocab_mastered int := 0;
  v_vocab_overdue int := 0;
  v_gravity_recent_acc numeric;
  v_gravity_games_count int := 0;
  v_reading_total_sections int := 0;
  v_reading_completed_sections int := 0;
begin
  if p_pin is null or length(trim(p_pin)) = 0 then
    raise exception 'Thiếu mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh với mã PIN này.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', cp.id,
      'student_id', cp.student_id,
      'checkpoint_type', cp.checkpoint_type,
      'session_number', cp.session_number,
      'title', cp.title,
      'listening_score', cp.listening_score,
      'reading_score', cp.reading_score,
      'total_score', cp.total_score,
      'lucky_guess_rate', cp.lucky_guess_rate,
      'is_official_full_test', cp.is_official_full_test,
      'note', cp.note,
      'recorded_at', cp.recorded_at
    ) order by cp.recorded_at desc
  ), '[]'::jsonb)
  into v_checkpoints
  from public.student_score_checkpoints cp
  where cp.student_id = v_student.id;

  with part_stats as (
    select
      q.part,
      count(*)::int as answered,
      count(*) filter (where sa.is_correct)::int as raw_correct,
      coalesce(sum(
        case
          when sa.is_correct and coalesce(sa.is_lucky_guess, false) then 0.5
          when sa.is_correct then 1.0
          else 0.0
        end
      ), 0)::numeric as real_correct_credits,
      count(*) filter (where coalesce(sa.is_lucky_guess, false))::int as lucky_guess_count,
      avg(sa.time_spent_seconds) filter (where sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric as avg_seconds
    from public.submission_answers sa
    join public.submissions sub on sub.id = sa.submission_id
    join public.questions q on q.id = sa.question_id
    where sub.student_id = v_student.id
      and q.part between 1 and 7
    group by q.part
  )
  select coalesce(jsonb_object_agg(
    ps.part::text,
    jsonb_build_object(
      'part', ps.part,
      'answered', ps.answered,
      'raw_correct', ps.raw_correct,
      'real_correct_credits', round(ps.real_correct_credits, 2),
      'lucky_guess_count', ps.lucky_guess_count,
      'raw_accuracy', coalesce(round((ps.raw_correct * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'real_accuracy', coalesce(round((ps.real_correct_credits * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'avg_seconds', case when ps.avg_seconds is null then null else round(ps.avg_seconds, 2) end
    )
  ), '{}'::jsonb)
  into v_parts
  from part_stats ps;

  select
    count(*) filter (where q.part = 5)::int,
    round(avg(sa.time_spent_seconds) filter (where q.part = 5 and sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric, 2),
    round(avg(sa.time_spent_seconds) filter (where q.part = 7 and sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric, 2),
    count(*)::int,
    coalesce(round((count(*) filter (where coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  into
    v_part5_count, v_part5_avg_seconds, v_part7_avg_seconds, v_total_answered, v_global_lucky_rate
  from public.submission_answers sa
  join public.submissions sub on sub.id = sa.submission_id
  join public.questions q on q.id = sa.question_id
  where sub.student_id = v_student.id;

  select count(*)::int, max(submitted_at), count(*) filter (where submitted_at >= now() - interval '14 days')::int
  into v_total_submissions, v_last_submission_at, v_submissions_14d
  from public.submissions
  where student_id = v_student.id;

  with recent_subs as (
    select id from public.submissions
    where student_id = v_student.id
    order by submitted_at desc limit 3
  )
  select coalesce(round((count(*) filter (where coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  into v_recent_lucky_rate
  from public.submission_answers sa
  join recent_subs rs on rs.id = sa.submission_id;

  select
    count(*)::int,
    count(*) filter (where status in ('resolved', 'mastered'))::int,
    count(*) filter (where status = 'mastered')::int,
    count(*) filter (where status = 'relapsed')::int,
    count(*) filter (where status in ('new', 'reviewing', 'relapsed'))::int,
    count(*) filter (where coalesce(tag_verified, false) = true)::int,
    count(*) filter (where coalesce(wrong_count, 1) >= 2)::int
  into v_err_total, v_err_resolved, v_err_mastered, v_err_relapsed, v_err_active, v_err_verified, v_err_repeat
  from public.error_bank
  where student_id = v_student.id;

  select
    count(*)::int,
    count(*) filter (where status = 'mastered')::int,
    count(*) filter (where status = 'relapsed')::int,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', stm.id,
          'student_id', stm.student_id,
          'tag_id', stm.tag_id,
          'status', stm.status,
          'total_old_errors', stm.total_old_errors,
          'resolved_old_errors', stm.resolved_old_errors,
          'transfer_valid_passes', stm.transfer_valid_passes,
          'transfer_distinct_days', stm.transfer_distinct_days,
          'recent_unseen_accuracy', stm.recent_unseen_accuracy,
          'mastered_at', stm.mastered_at,
          'relapsed_at', stm.relapsed_at,
          'relapse_count', stm.relapse_count,
          'updated_at', stm.updated_at
        )
        order by
          case stm.status
            when 'relapsed' then 0
            when 'weak' then 1
            when 'resolved_only' then 2
            when 'in_transfer' then 3
            else 4
          end asc,
          stm.updated_at desc
      ),
      '[]'::jsonb
    )
  into v_total_tracked_tags, v_transfer_mastered_tags, v_relapsed_tags, v_tag_mastery_list
  from public.student_tag_mastery stm
  where stm.student_id = v_student.id;

  select
    count(*) filter (where coalesce(status, 'approved') = 'approved')::int,
    count(*) filter (where coalesce(status, 'approved') = 'approved' and mastery_level >= 2)::int,
    count(*) filter (where coalesce(status, 'approved') = 'approved' and next_review_at <= now())::int
  into v_vocab_approved, v_vocab_mastered, v_vocab_overdue
  from public.vocab_cards
  where student_id = v_student.id;

  select count(*)::int into v_gravity_games_count
  from public.vocab_game_sessions
  where student_id = v_student.id and game_type = 'gravity';

  with recent_gravity as (
    select accuracy from public.vocab_game_sessions
    where student_id = v_student.id and game_type = 'gravity' and accuracy is not null
    order by played_at desc limit 3
  )
  select case when count(*) > 0 then round(avg(accuracy)::numeric, 2) else null end
  into v_gravity_recent_acc
  from recent_gravity;

  with assigned_books as (
    select b.id from public.reading_books b
    where b.status = 'published'
      and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
      and (
        jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
        or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      )
  )
  select
    count(rs.id)::int,
    count(distinct rsub.section_id) filter (where rsub.status in ('submitted', 'reviewed'))::int
  into v_reading_total_sections, v_reading_completed_sections
  from public.reading_sections rs
  join assigned_books ab on ab.id = rs.book_id
  left join public.reading_submissions rsub
    on rsub.section_id = rs.id and rsub.student_id = v_student.id;

  return jsonb_build_object(
    'student_profile', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'baseline_listening', coalesce(v_student.baseline_listening, 300),
      'baseline_reading', coalesce(v_student.baseline_reading, 160),
      'current_listening', coalesce(v_student.current_listening, 300),
      'current_reading', coalesce(v_student.current_reading, 160),
      'target_score', coalesce(v_student.target_score, 600),
      'buffer_target_score', coalesce(v_student.buffer_target_score, coalesce(v_student.target_score, 600) + 50),
      'target_listening', coalesce(v_student.target_listening, 395),
      'target_reading', coalesce(v_student.target_reading, 255),
      'completed_sessions', coalesce(v_student.completed_sessions, 0),
      'total_sessions', greatest(1, coalesce(v_student.total_sessions, 30)),
      'vocab_goal_count', greatest(50, coalesce(v_student.vocab_goal_count, 200))
    ),
    'checkpoints', v_checkpoints,
    'cbt_metrics', jsonb_build_object(
      'parts', v_parts,
      'part5_avg_seconds', v_part5_avg_seconds,
      'part5_question_count', v_part5_count,
      'part7_avg_seconds', v_part7_avg_seconds,
      'total_answered_questions', v_total_answered,
      'total_submissions', v_total_submissions,
      'global_lucky_guess_rate', coalesce(v_global_lucky_rate, 0),
      'recent_lucky_guess_rate', coalesce(v_recent_lucky_rate, 0),
      'last_submission_at', v_last_submission_at,
      'submissions_last_14_days', v_submissions_14d
    ),
    'error_bank_summary', jsonb_build_object(
      'total_errors', v_err_total,
      'resolved_count', v_err_resolved,
      'mastered_count', v_err_mastered,
      'relapsed_count', v_err_relapsed,
      'active_count', v_err_active,
      'verified_count', v_err_verified,
      'repeat_error_count', v_err_repeat,
      'total_tracked_tags', v_total_tracked_tags,
      'transfer_mastered_tags_count', v_transfer_mastered_tags,
      'relapsed_tags_count', v_relapsed_tags,
      'tag_mastery_list', v_tag_mastery_list
    ),
    'vocab_habit_summary', jsonb_build_object(
      'approved_total', v_vocab_approved,
      'mastered_vocab_count', v_vocab_mastered,
      'overdue_srs_count', v_vocab_overdue,
      'gravity_recent_accuracy', v_gravity_recent_acc,
      'gravity_games_count', v_gravity_games_count
    ),
    'reading_habit_summary', jsonb_build_object(
      'total_assigned_sections', v_reading_total_sections,
      'completed_sections_count', v_reading_completed_sections
    )
  );
end;
$$;

grant execute on function public.get_student_progress_summary(text) to anon, authenticated;

-- Làm mới PostgREST schema cache ngay sau khi chạy migration
notify pgrst, 'reload schema';
