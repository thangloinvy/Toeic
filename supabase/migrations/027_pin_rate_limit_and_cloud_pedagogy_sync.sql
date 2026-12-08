-- ============================================================================
-- Migration 027: Sprint 1 — Chống Brute-Force Mã PIN & Đồng bộ 3 trạng thái Cloud
--   1. Chống Brute-Force PIN thông minh theo (IP hash + scope) trong PostgreSQL
--   2. Cloud Sync Lịch sử Can thiệp Câu yếu (public.error_interventions)
--   3. Cloud Sync Cấu hình Ngưỡng Thành thạo (public.teacher_pedagogy_settings)
--   4. Telemetry SRS 2 chiều (en_to_vi vs vi_to_en) & chiều học Cloud
--
-- Thứ tự 4 phần chuẩn Supabase (tương thích check_function_bodies = on):
--   PHẦN A: Extension, CREATE TABLE, ALTER TABLE & INDEXES
--   PHẦN B: ENABLE ROW LEVEL SECURITY, TABLE REVOKE/GRANT & POLICIES
--   PHẦN C: DROP OVERLOAD CŨ, CREATE OR REPLACE FUNCTION & FUNCTION GRANTS
--   PHẦN D: NOTIFY pgrst, 'reload schema'
-- Idempotent 100%, chuẩn search_path = public, extensions & REVOKE FROM PUBLIC.
-- ============================================================================

-- ============================================================================
-- PHẦN A: EXTENSIONS, CREATE TABLE, ALTER TABLE & INDEXES
-- ============================================================================
create extension if not exists pgcrypto with schema extensions;

-- A.1 Bảng chống Brute-Force Mã PIN (khóa hoàn toàn với anon/authenticated)
create table if not exists public.pin_auth_rate_limits (
  rate_key text primary key,
  ip_hash text not null,
  scope text not null,
  fail_count integer not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pin_auth_rate_limits_updated_at
  on public.pin_auth_rate_limits (updated_at);

-- A.2 Bảng Lịch sử Can thiệp Câu yếu trên Cloud
create table if not exists public.error_interventions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  error_bank_id uuid references public.error_bank(id) on delete cascade,
  question_id uuid references public.questions(id) on delete set null,
  intervention_type text not null check (
    intervention_type in (
      'targeted_redo',
      'listening_redo',
      'reading_redo',
      'booster_drill',
      'structure_clinic',
      'vocab_srs',
      'live_teaching_note'
    )
  ),
  title text not null default '',
  code text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_error_interventions_teacher_student
  on public.error_interventions (teacher_id, student_id, created_at desc);

create index if not exists idx_error_interventions_student_eb
  on public.error_interventions (student_id, error_bank_id);

create unique index if not exists idx_error_interventions_dedupe
  on public.error_interventions (
    teacher_id,
    student_id,
    coalesce(error_bank_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(question_id, '00000000-0000-0000-0000-000000000000'::uuid),
    intervention_type,
    coalesce(code, ''),
    title
  );

-- A.3 Bảng Cấu hình Ngưỡng Thành thạo của Giáo viên
create table if not exists public.teacher_pedagogy_settings (
  teacher_id uuid primary key references auth.users(id) on delete cascade,
  mastery_streak_threshold integer not null default 2 check (mastery_streak_threshold between 1 and 5),
  updated_at timestamptz not null default now()
);

-- A.4 Bảng Nhật ký Ôn tập Flashcard SRS 2 chiều
create table if not exists public.vocab_srs_review_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  card_id uuid not null references public.vocab_cards(id) on delete cascade,
  direction text not null check (direction in ('en_to_vi', 'vi_to_en')),
  is_correct boolean not null,
  grade_choice text,
  mastery_after integer not null,
  reviewed_at timestamptz not null default now()
);

create index if not exists idx_vocab_srs_review_logs_student_time
  on public.vocab_srs_review_logs (student_id, reviewed_at desc);

-- A.5 Bổ sung cột Telemetry 2 chiều trên public.vocab_cards & chiều học trên public.students
alter table if exists public.vocab_cards
  add column if not exists en_to_vi_correct integer not null default 0,
  add column if not exists en_to_vi_wrong integer not null default 0,
  add column if not exists vi_to_en_correct integer not null default 0,
  add column if not exists vi_to_en_wrong integer not null default 0,
  add column if not exists last_review_direction text,
  add column if not exists last_reviewed_at timestamptz;

alter table if exists public.students
  add column if not exists vocab_study_direction text not null default 'en_to_vi';

-- ============================================================================
-- PHẦN B: ENABLE ROW LEVEL SECURITY, TABLE REVOKE/GRANT & POLICIES
-- ============================================================================

-- B.1 public.pin_auth_rate_limits: bật RLS với 0 policy & khóa hoàn toàn với anon/authenticated
alter table public.pin_auth_rate_limits enable row level security;

revoke all on table public.pin_auth_rate_limits from public, anon, authenticated;

do $$
declare
  v_pol record;
begin
  for v_pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'pin_auth_rate_limits'
  loop
    execute format('drop policy if exists %I on public.pin_auth_rate_limits', v_pol.policyname);
  end loop;
end;
$$;

-- B.2 public.error_interventions
alter table public.error_interventions enable row level security;

revoke all on table public.error_interventions from public;
grant select on table public.error_interventions to anon;
grant select, insert, update, delete on table public.error_interventions to authenticated;
grant all on table public.error_interventions to service_role;

drop policy if exists "Teachers manage own error_interventions" on public.error_interventions;
create policy "Teachers manage own error_interventions"
  on public.error_interventions
  for all
  to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));

drop policy if exists "Students read own error_interventions" on public.error_interventions;
create policy "Students read own error_interventions"
  on public.error_interventions
  for select
  to anon
  using (student_id = (select public.current_student_id()));

-- B.3 public.teacher_pedagogy_settings
alter table public.teacher_pedagogy_settings enable row level security;

revoke all on table public.teacher_pedagogy_settings from public, anon;
grant select, insert, update, delete on table public.teacher_pedagogy_settings to authenticated;
grant all on table public.teacher_pedagogy_settings to service_role;

drop policy if exists "Teachers manage own teacher_pedagogy_settings" on public.teacher_pedagogy_settings;
create policy "Teachers manage own teacher_pedagogy_settings"
  on public.teacher_pedagogy_settings
  for all
  to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));

-- B.4 public.vocab_srs_review_logs
alter table public.vocab_srs_review_logs enable row level security;

revoke all on table public.vocab_srs_review_logs from public;
grant select on table public.vocab_srs_review_logs to anon, authenticated;
grant all on table public.vocab_srs_review_logs to service_role;

drop policy if exists "Teachers read own vocab_srs_review_logs" on public.vocab_srs_review_logs;
create policy "Teachers read own vocab_srs_review_logs"
  on public.vocab_srs_review_logs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = vocab_srs_review_logs.student_id
        and s.teacher_id = (select auth.uid())
    )
  );

drop policy if exists "Students read own vocab_srs_review_logs" on public.vocab_srs_review_logs;
create policy "Students read own vocab_srs_review_logs"
  on public.vocab_srs_review_logs
  for select
  to anon
  using (student_id = (select public.current_student_id()));

-- ============================================================================
-- PHẦN C: DROP OVERLOAD CŨ, CREATE OR REPLACE FUNCTION & FUNCTION GRANTS
-- ============================================================================

-- Xóa toàn bộ overload cũ của grade_student_vocab_card trước khi thêm tham số mới (chống PGRST203)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'grade_student_vocab_card'
  loop
    execute format('drop function if exists %s cascade', v_proc.sig);
  end loop;
end;
$$;

-- C.1 Helper nội bộ trích IP hash từ header
create or replace function public.extract_request_ip_hash()
returns text
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_headers_raw text;
  v_headers jsonb := '{}'::jsonb;
  v_xff text;
  v_ip text;
begin
  v_headers_raw := nullif(trim(coalesce(current_setting('request.headers', true), '')), '');
  if v_headers_raw is not null then
    begin
      v_headers := v_headers_raw::jsonb;
    exception when others then
      v_headers := '{}'::jsonb;
    end;
  end if;

  v_xff := nullif(trim(coalesce(v_headers ->> 'x-forwarded-for', '')), '');
  if v_xff is not null then
    v_ip := nullif(trim(split_part(v_xff, ',', 1)), '');
  end if;

  if v_ip is null then
    v_ip := coalesce(
      nullif(trim(coalesce(v_headers ->> 'cf-connecting-ip', '')), ''),
      nullif(trim(coalesce(v_headers ->> 'x-real-ip', '')), ''),
      'unknown-ip'
    );
  end if;

  return encode(
    extensions.digest(convert_to('toeic_pin_rl_v1|' || lower(trim(v_ip)), 'UTF8'), 'sha256'),
    'hex'
  );
end;
$$;

revoke all on function public.extract_request_ip_hash() from public, anon, authenticated;
grant execute on function public.extract_request_ip_hash() to service_role;

-- C.2 Helper nội bộ kiểm tra & ghi nhận số lần nhập sai PIN trên public.pin_auth_rate_limits
create or replace function public.check_and_record_pin_attempt(
  p_scope text,
  p_outcome text default 'check'
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_now timestamptz := now();
  v_ip_hash text;
  v_clean_scope text;
  v_key text;
  v_action text;
  v_existing record;
  v_wait_sec integer;
  v_new_count integer;
  v_blocked_until timestamptz;
begin
  v_ip_hash := public.extract_request_ip_hash();
  v_clean_scope := coalesce(nullif(lower(trim(coalesce(p_scope, ''))), ''), 'hub');
  v_key := v_ip_hash || '|' || v_clean_scope;
  v_action := lower(trim(coalesce(p_outcome, 'check')));

  if v_action = 'success' then
    delete from public.pin_auth_rate_limits
    where rate_key = v_key;

    return jsonb_build_object(
      'blocked', false,
      'retry_after_seconds', 0
    );
  end if;

  if v_action = 'failure' then
    -- Dọn bản ghi cũ > 24h nhẹ nhàng để bảng không phình to
    delete from public.pin_auth_rate_limits
    where updated_at < v_now - interval '24 hours';

    insert into public.pin_auth_rate_limits as rl (
      rate_key,
      ip_hash,
      scope,
      fail_count,
      window_started_at,
      blocked_until,
      updated_at
    )
    values (
      v_key,
      v_ip_hash,
      v_clean_scope,
      1,
      v_now,
      null,
      v_now
    )
    on conflict (rate_key) do update set
      fail_count = case
        when rl.blocked_until is not null and rl.blocked_until <= v_now then 1
        when rl.window_started_at < v_now - interval '5 minutes' then 1
        else rl.fail_count + 1
      end,
      window_started_at = case
        when rl.blocked_until is not null and rl.blocked_until <= v_now then v_now
        when rl.window_started_at < v_now - interval '5 minutes' then v_now
        else rl.window_started_at
      end,
      blocked_until = case
        when rl.blocked_until is not null and rl.blocked_until > v_now then rl.blocked_until
        when (
          case
            when rl.blocked_until is not null and rl.blocked_until <= v_now then 1
            when rl.window_started_at < v_now - interval '5 minutes' then 1
            else rl.fail_count + 1
          end
        ) >= 8 then v_now + interval '3 minutes'
        else null
      end,
      updated_at = v_now
    returning fail_count, blocked_until
    into v_new_count, v_blocked_until;

    if v_blocked_until is not null and v_blocked_until > v_now then
      v_wait_sec := greatest(1, ceil(extract(epoch from (v_blocked_until - v_now)))::integer);
      return jsonb_build_object(
        'blocked', true,
        'fail_count', v_new_count,
        'retry_after_seconds', v_wait_sec,
        'message', format(
          'PIN_RATE_LIMITED: Bạn đã nhập sai mã PIN quá 8 lần trong 5 phút. Vui lòng đợi %s giây rồi thử lại.',
          v_wait_sec
        )
      );
    end if;

    return jsonb_build_object(
      'blocked', false,
      'fail_count', v_new_count,
      'remaining_attempts', greatest(0, 8 - v_new_count),
      'retry_after_seconds', 0
    );
  end if;

  -- Default: 'check'
  select *
  into v_existing
  from public.pin_auth_rate_limits
  where rate_key = v_key
  limit 1;

  if v_existing.rate_key is not null
     and v_existing.blocked_until is not null
     and v_existing.blocked_until > v_now then
    v_wait_sec := greatest(1, ceil(extract(epoch from (v_existing.blocked_until - v_now)))::integer);
    return jsonb_build_object(
      'blocked', true,
      'fail_count', v_existing.fail_count,
      'retry_after_seconds', v_wait_sec,
      'message', format(
        'PIN_RATE_LIMITED: Bạn đã nhập sai mã PIN quá 8 lần trong 5 phút. Vui lòng đợi %s giây rồi thử lại.',
        v_wait_sec
      )
    );
  end if;

  return jsonb_build_object(
    'blocked', false,
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.check_and_record_pin_attempt(text, text) from public, anon, authenticated;
grant execute on function public.check_and_record_pin_attempt(text, text) to service_role;

-- C.3 RPC đồng bộ & migrate Lịch sử Can thiệp Câu yếu lên Cloud
create or replace function public.upsert_teacher_error_interventions(p_items jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_student_id uuid;
  v_eb_id uuid;
  v_q_id uuid;
  v_type text;
  v_title text;
  v_code text;
  v_note text;
  v_created_at timestamptz;
  v_inserted integer := 0;
  v_row_count integer := 0;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập Giáo viên để lưu lịch sử can thiệp.';
  end if;

  for v_item in
    select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    begin
      v_student_id := nullif(trim(coalesce(v_item ->> 'student_id', '')), '')::uuid;
    exception when others then
      v_student_id := null;
    end;

    if v_student_id is null then
      continue;
    end if;

    -- Xác thực học sinh thuộc về giáo viên hiện tại
    if not exists (
      select 1 from public.students s
      where s.id = v_student_id and s.teacher_id = v_uid
    ) then
      continue;
    end if;

    begin
      v_eb_id := nullif(trim(coalesce(v_item ->> 'error_bank_id', '')), '')::uuid;
    exception when others then
      v_eb_id := null;
    end;

    if v_eb_id is not null and not exists (
      select 1 from public.error_bank eb
      where eb.id = v_eb_id and eb.student_id = v_student_id
    ) then
      v_eb_id := null;
    end if;

    begin
      v_q_id := nullif(trim(coalesce(v_item ->> 'question_id', '')), '')::uuid;
    exception when others then
      v_q_id := null;
    end;

    if v_q_id is not null and not exists (
      select 1 from public.questions q where q.id = v_q_id
    ) then
      v_q_id := null;
    end if;

    if v_eb_id is null and v_q_id is null then
      continue;
    end if;

    v_type := lower(trim(coalesce(v_item ->> 'intervention_type', '')));
    if v_type not in (
      'targeted_redo',
      'listening_redo',
      'reading_redo',
      'booster_drill',
      'structure_clinic',
      'vocab_srs',
      'live_teaching_note'
    ) then
      continue;
    end if;

    v_title := coalesce(nullif(trim(coalesce(v_item ->> 'title', '')), ''), 'Can thiệp lỗi');
    v_code := nullif(trim(coalesce(v_item ->> 'code', '')), '');
    v_note := nullif(trim(coalesce(v_item ->> 'note', '')), '');

    begin
      v_created_at := coalesce(nullif(trim(coalesce(v_item ->> 'created_at', '')), '')::timestamptz, now());
    exception when others then
      v_created_at := now();
    end;

    insert into public.error_interventions (
      teacher_id,
      student_id,
      error_bank_id,
      question_id,
      intervention_type,
      title,
      code,
      note,
      created_at
    )
    values (
      v_uid,
      v_student_id,
      v_eb_id,
      v_q_id,
      v_type,
      v_title,
      v_code,
      v_note,
      v_created_at
    )
    on conflict do nothing;

    get diagnostics v_row_count = row_count;
    v_inserted := v_inserted + v_row_count;
  end loop;

  return v_inserted;
end;
$$;

revoke all on function public.upsert_teacher_error_interventions(jsonb) from public, anon;
grant execute on function public.upsert_teacher_error_interventions(jsonb) to authenticated, service_role;

-- C.4 RPC Cấu hình Ngưỡng Thành thạo của Giáo viên
create or replace function public.upsert_teacher_pedagogy_settings(
  p_mastery_streak_threshold integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_threshold integer := greatest(1, least(5, coalesce(p_mastery_streak_threshold, 2)));
  v_row public.teacher_pedagogy_settings%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập Giáo viên.';
  end if;

  insert into public.teacher_pedagogy_settings (
    teacher_id,
    mastery_streak_threshold,
    updated_at
  )
  values (
    v_uid,
    v_threshold,
    now()
  )
  on conflict (teacher_id) do update set
    mastery_streak_threshold = excluded.mastery_streak_threshold,
    updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'teacher_id', v_row.teacher_id,
    'mastery_streak_threshold', v_row.mastery_streak_threshold,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.upsert_teacher_pedagogy_settings(integer) from public, anon;
grant execute on function public.upsert_teacher_pedagogy_settings(integer) to authenticated, service_role;

create or replace function public.get_student_pedagogy_settings(
  p_pin text default null,
  p_student_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_student_id uuid;
  v_teacher_id uuid;
  v_threshold integer;
begin
  if v_uid is not null and p_student_id is null and nullif(trim(coalesce(p_pin, '')), '') is null then
    v_teacher_id := v_uid;
  else
    v_student_id := public.resolve_authorized_student_id(p_student_id, p_pin);
    if v_student_id is not null then
      select s.teacher_id
      into v_teacher_id
      from public.students s
      where s.id = v_student_id
      limit 1;
    end if;
  end if;

  if v_teacher_id is not null then
    select tps.mastery_streak_threshold
    into v_threshold
    from public.teacher_pedagogy_settings tps
    where tps.teacher_id = v_teacher_id
    limit 1;
  end if;

  return jsonb_build_object(
    'mastery_streak_threshold', greatest(1, least(5, coalesce(v_threshold, 2)))
  );
end;
$$;

revoke all on function public.get_student_pedagogy_settings(text, uuid) from public;
grant execute on function public.get_student_pedagogy_settings(text, uuid) to anon, authenticated, service_role;

-- C.5 RPC lưu chiều ôn Flashcard SRS & chấm thẻ kèm telemetry 2 chiều
create or replace function public.save_student_vocab_study_direction(
  p_direction text,
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_dir text;
begin
  v_student_id := public.resolve_authorized_student_id(null, p_pin);
  if v_student_id is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ.';
  end if;

  v_dir := case lower(trim(coalesce(p_direction, '')))
    when 'vi_media_to_en' then 'vi_media_to_en'
    when 'vi_to_en' then 'vi_media_to_en'
    when 'mixed' then 'mixed'
    else 'en_to_vi'
  end;

  update public.students
  set vocab_study_direction = v_dir
  where id = v_student_id;

  return jsonb_build_object('vocab_study_direction', v_dir);
end;
$$;

revoke all on function public.save_student_vocab_study_direction(text, text) from public;
grant execute on function public.save_student_vocab_study_direction(text, text) to anon, authenticated, service_role;

create or replace function public.grade_student_vocab_card(
  p_card_id uuid,
  p_pin text default null,
  p_mastery_level integer default 1,
  p_next_review_at timestamptz default now(),
  p_direction text default null,
  p_is_correct boolean default null,
  p_grade_choice text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_tok_student_id uuid;
  v_clean_pin text;
  v_card public.vocab_cards%rowtype;
  v_dir text;
  v_is_correct boolean;
  v_choice text;
  v_next_mastery integer;
  v_now timestamptz := now();
begin
  v_tok_student_id := public.current_student_id();
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');

  select c.*
  into v_card
  from public.vocab_cards c
  join public.students s on s.id = c.student_id
  where c.id = p_card_id
    and (
      (v_tok_student_id is not null and c.student_id = v_tok_student_id)
      or (v_clean_pin is not null and trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
    )
  limit 1;

  if v_card.id is null then
    raise exception 'INVALID_STUDENT_PIN: Không tìm thấy thẻ từ hoặc mã PIN/phiên học sinh không hợp lệ.';
  end if;

  v_dir := case lower(trim(coalesce(p_direction, '')))
    when 'vi_to_en' then 'vi_to_en'
    when 'vi_media_to_en' then 'vi_to_en'
    else 'en_to_vi'
  end;

  v_choice := nullif(lower(trim(coalesce(p_grade_choice, ''))), '');
  v_next_mastery := greatest(0, least(5, coalesce(p_mastery_level, 1)));

  if p_is_correct is not null then
    v_is_correct := p_is_correct;
  elsif v_choice in ('good', 'easy') then
    v_is_correct := true;
  elsif v_choice in ('forgot', 'hard') then
    v_is_correct := false;
  else
    v_is_correct := v_next_mastery >= 2;
  end if;

  update public.vocab_cards
  set
    mastery_level = v_next_mastery,
    next_review_at = coalesce(p_next_review_at, v_now),
    en_to_vi_correct = coalesce(en_to_vi_correct, 0) + case when v_dir = 'en_to_vi' and v_is_correct then 1 else 0 end,
    en_to_vi_wrong = coalesce(en_to_vi_wrong, 0) + case when v_dir = 'en_to_vi' and not v_is_correct then 1 else 0 end,
    vi_to_en_correct = coalesce(vi_to_en_correct, 0) + case when v_dir = 'vi_to_en' and v_is_correct then 1 else 0 end,
    vi_to_en_wrong = coalesce(vi_to_en_wrong, 0) + case when v_dir = 'vi_to_en' and not v_is_correct then 1 else 0 end,
    last_review_direction = v_dir,
    last_reviewed_at = v_now
  where id = p_card_id
  returning * into v_card;

  insert into public.vocab_srs_review_logs (
    student_id,
    card_id,
    direction,
    is_correct,
    grade_choice,
    mastery_after,
    reviewed_at
  )
  values (
    v_card.student_id,
    v_card.id,
    v_dir,
    v_is_correct,
    v_choice,
    v_next_mastery,
    v_now
  );

  return to_jsonb(v_card);
end;
$$;

revoke all on function public.grade_student_vocab_card(uuid, text, integer, timestamptz, text, boolean, text) from public;
grant execute on function public.grade_student_vocab_card(uuid, text, integer, timestamptz, text, boolean, text) to anon, authenticated, service_role;

-- C.6 Tích hợp Check & Record Brute-Force vào 4 cửa nhập PIN + đồng bộ payload

-- C.6.1 verify_student_pin
create or replace function public.verify_student_pin(
  p_pin text,
  p_student_id uuid default null,
  p_assignment_code text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_clean_pin text;
  v_tok_student_id uuid;
  v_token_matches boolean := false;
  v_scope text;
  v_rl jsonb;
  v_assign record;
  v_student record;
  v_sess jsonb;
begin
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  v_tok_student_id := public.current_student_id();

  if v_clean_pin is null and v_tok_student_id is null then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  v_scope := case
    when nullif(trim(coalesce(p_assignment_code, '')), '') is not null
      then 'exam:' || lower(trim(p_assignment_code))
    when p_student_id is not null
      then 'student:' || p_student_id::text
    else 'hub'
  end;

  if v_tok_student_id is not null then
    select exists (
      select 1
      from public.students s
      where s.id = v_tok_student_id
        and (v_clean_pin is null or trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
        and (p_student_id is null or s.id = p_student_id)
    )
    into v_token_matches;
  end if;

  if v_token_matches then
    select s.*
    into v_student
    from public.students s
    where s.id = v_tok_student_id
    limit 1;
  else
    if v_clean_pin is null then
      raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
    end if;

    v_rl := public.check_and_record_pin_attempt(v_scope, 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', v_rl ->> 'message';
    end if;

    if nullif(trim(coalesce(p_assignment_code, '')), '') is not null then
      select a.*
      into v_assign
      from public.assignments a
      where lower(a.code) = lower(trim(p_assignment_code))
      limit 1;

      if v_assign is not null then
        select s.*
        into v_student
        from public.students s
        where s.teacher_id = v_assign.teacher_id
          and trim(upper(s.pin_code)) = trim(upper(v_clean_pin))
          and (p_student_id is null or s.id = p_student_id)
        order by s.created_at asc
        limit 1;
      end if;
    elsif p_student_id is not null then
      select s.*
      into v_student
      from public.students s
      where s.id = p_student_id
        and trim(upper(s.pin_code)) = trim(upper(v_clean_pin))
      limit 1;
    else
      select s.*
      into v_student
      from public.students s
      where trim(upper(s.pin_code)) = trim(upper(v_clean_pin))
      order by s.created_at asc
      limit 1;
    end if;

    if v_student is null then
      v_rl := public.check_and_record_pin_attempt(v_scope, 'failure');
      if coalesce((v_rl ->> 'blocked')::boolean, false) then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'PIN_RATE_LIMITED',
          'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
          'error_message', v_rl ->> 'message'
        );
      end if;

      return jsonb_build_object(
        'ok', false,
        'error_code', 'INVALID_STUDENT_PIN',
        'remaining_attempts', (v_rl ->> 'remaining_attempts')::integer,
        'error_message', 'INVALID_STUDENT_PIN: Mã PIN học sinh không chính xác hoặc đã được thay đổi.'
      );
    end if;

    perform public.check_and_record_pin_attempt(v_scope, 'success');
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at'
  );
end;
$$;

revoke all on function public.verify_student_pin(text, uuid, text) from public;
grant execute on function public.verify_student_pin(text, uuid, text) to anon, authenticated, service_role;

-- C.6.2 login_student_hub
create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_clean_pin text;
  v_tok_student_id uuid;
  v_token_matches boolean := false;
  v_rl jsonb;
  v_student record;
  v_sess jsonb;
  v_classes jsonb;
  v_assignments jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
  v_game_sessions jsonb;
  v_mastery_threshold integer;
begin
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  v_tok_student_id := public.current_student_id();

  if v_clean_pin is null and v_tok_student_id is null then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  if v_tok_student_id is not null then
    select exists (
      select 1
      from public.students s
      where s.id = v_tok_student_id
        and (v_clean_pin is null or trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
    )
    into v_token_matches;
  end if;

  if v_token_matches then
    select * into v_student
    from public.students
    where id = v_tok_student_id
    limit 1;
  else
    if v_clean_pin is null then
      raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
    end if;

    v_rl := public.check_and_record_pin_attempt('hub', 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', v_rl ->> 'message';
    end if;

    select * into v_student
    from public.students
    where trim(upper(pin_code)) = trim(upper(v_clean_pin))
    order by created_at asc
    limit 1;

    if v_student is null then
      v_rl := public.check_and_record_pin_attempt('hub', 'failure');
      if coalesce((v_rl ->> 'blocked')::boolean, false) then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'PIN_RATE_LIMITED',
          'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
          'error_message', v_rl ->> 'message'
        );
      end if;

      return jsonb_build_object(
        'ok', false,
        'error_code', 'INVALID_STUDENT_PIN',
        'remaining_attempts', (v_rl ->> 'remaining_attempts')::integer,
        'error_message', 'INVALID_STUDENT_PIN: Mã PIN không chính xác. Vui lòng kiểm tra lại.'
      );
    end if;

    perform public.check_and_record_pin_attempt('hub', 'success');
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);

  select tps.mastery_streak_threshold
  into v_mastery_threshold
  from public.teacher_pedagogy_settings tps
  where tps.teacher_id = v_student.teacher_id
  limit 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'primary_track', c.primary_track,
        'color', c.color
      )
      order by c.name asc
    ),
    '[]'::jsonb
  )
  into v_classes
  from public.class_members cm
  join public.classes c on c.id = cm.class_id
  where cm.student_id = v_student.id
    and coalesce(c.is_archived, false) = false;

  select coalesce(jsonb_agg(row_data order by coalesce(due_at, created_at) asc, created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      a.due_at,
      (
        select jsonb_build_object(
          'id', a.id,
          'code', a.code,
          'title', a.title,
          'type', a.type,
          'status', coalesce(a.status, 'published'),
          'track', coalesce(a.track, 'toeic'),
          'module_type', coalesce(a.module_type, 'standard_exam'),
          'due_at', a.due_at,
          'time_limit_minutes', a.time_limit_minutes,
          'show_result_immediately', a.show_result_immediately,
          'created_at', a.created_at,
          'question_count', (
            select count(*)::int from public.questions q where q.assignment_id = a.id
          ),
          'latest_submission', latest_sub.sub_json,
          'progress_status', case
            when latest_sub.sub_status is null then 'not_started'
            when latest_sub.sub_status = 'needs_redo' then 'needs_redo'
            when latest_sub.sub_status = 'reviewed' then 'completed'
            else 'submitted_pending'
          end,
          'redo_note', latest_sub.redo_note
        )
        from (
          select
            s.status as sub_status,
            s.redo_note as redo_note,
            jsonb_build_object(
              'id', s.id,
              'score_correct', s.score_correct,
              'score_total', s.score_total,
              'total_seconds', s.total_seconds,
              'submitted_at', s.submitted_at,
              'status', s.status,
              'redo_note', s.redo_note
            ) as sub_json
          from public.submissions s
          where s.assignment_id = a.id and s.student_id = v_student.id
          order by s.submitted_at desc
          limit 1
        ) latest_sub
        right join (select 1) _anchor on true
      ) as row_data
    from public.assignments a
    where coalesce(a.status, 'published') = 'published'
      and a.teacher_id = v_student.teacher_id
      and (
        coalesce(v_student.is_test_student, false) = true
        or a.student_id = v_student.id
        or coalesce(a.assigned_student_ids, '[]'::jsonb) ? v_student.id::text
        or exists (
          select 1 from public.class_members cm
          where cm.student_id = v_student.id
            and coalesce(a.target_class_ids, '[]'::jsonb) ? cm.class_id::text
        )
        or exists (
          select 1 from public.submissions s2
          where s2.assignment_id = a.id and s2.student_id = v_student.id
        )
      )
  ) sub_assign;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', coalesce(c.status, 'approved'),
      'requested_by', coalesce(c.requested_by, 'teacher'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'en_to_vi_correct', coalesce(c.en_to_vi_correct, 0),
      'en_to_vi_wrong', coalesce(c.en_to_vi_wrong, 0),
      'vi_to_en_correct', coalesce(c.vi_to_en_correct, 0),
      'vi_to_en_wrong', coalesce(c.vi_to_en_wrong, 0),
      'last_review_direction', c.last_review_direction,
      'last_reviewed_at', c.last_reviewed_at,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and coalesce(c.status, 'approved') = 'approved';

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', c.status,
      'requested_by', coalesce(c.requested_by, 'student'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'en_to_vi_correct', coalesce(c.en_to_vi_correct, 0),
      'en_to_vi_wrong', coalesce(c.en_to_vi_wrong, 0),
      'vi_to_en_correct', coalesce(c.vi_to_en_correct, 0),
      'vi_to_en_wrong', coalesce(c.vi_to_en_wrong, 0),
      'last_review_direction', c.last_review_direction,
      'last_reviewed_at', c.last_reviewed_at,
      'created_at', c.created_at
    ) order by c.created_at desc
  ), '[]'::jsonb)
  into v_pending_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and c.status = 'pending';

  select coalesce(jsonb_agg(row_game order by played_at desc), '[]'::jsonb)
  into v_game_sessions
  from (
    select
      g.played_at,
      jsonb_build_object(
        'id', g.id,
        'student_id', g.student_id,
        'game_type', g.game_type,
        'score', g.score,
        'duration_seconds', g.duration_seconds,
        'accuracy', g.accuracy,
        'missed_words', coalesce(g.missed_words, '[]'::jsonb),
        'played_at', g.played_at
      ) as row_game
    from public.vocab_game_sessions g
    where g.student_id = v_student.id
    order by g.played_at desc
    limit 10
  ) sub_games;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id,
      'current_listening', v_student.current_listening,
      'current_reading', v_student.current_reading,
      'target_score', v_student.target_score,
      'active_tracks', to_jsonb(coalesce(v_student.active_tracks, array['toeic']::text[])),
      'track_targets', coalesce(v_student.track_targets, '{}'::jsonb),
      'baseline_scores', coalesce(v_student.baseline_scores, '{}'::jsonb),
      'current_scores', coalesce(v_student.current_scores, '{}'::jsonb),
      'vocab_study_direction', coalesce(v_student.vocab_study_direction, 'en_to_vi'),
      'is_demo_account', coalesce(v_student.is_demo_account, false),
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'pedagogy_settings', jsonb_build_object(
      'mastery_streak_threshold', greatest(1, least(5, coalesce(v_mastery_threshold, 2)))
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'classes', v_classes,
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'pending_vocab_cards', v_pending_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

revoke all on function public.login_student_hub(text) from public;
grant execute on function public.login_student_hub(text) to anon, authenticated, service_role;

-- C.6.3 start_student_exam
create or replace function public.start_student_exam(
  p_code text,
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_assign record;
  v_assign_json jsonb;
  v_tok_student_id uuid;
  v_clean_pin text;
  v_scope text;
  v_rl jsonb;
  v_token_matches boolean := false;
  v_pin_student record;
  v_student record;
  v_sess jsonb;
  v_questions jsonb;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(coalesce(p_code, '')))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy mã bài tập "%".', p_code;
  end if;

  v_tok_student_id := public.current_student_id();
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  v_scope := 'exam:' || lower(trim(coalesce(p_code, v_assign.code)));

  if v_tok_student_id is not null then
    select exists (
      select 1
      from public.students s
      where s.id = v_tok_student_id
        and s.teacher_id = v_assign.teacher_id
        and (v_clean_pin is null or trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
    )
    into v_token_matches;
  end if;

  if v_token_matches then
    select s.* into v_pin_student
    from public.students s
    where s.id = v_tok_student_id
      and s.teacher_id = v_assign.teacher_id
    limit 1;
  elsif v_clean_pin is not null then
    v_rl := public.check_and_record_pin_attempt(v_scope, 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', v_rl ->> 'message';
    end if;

    select s.* into v_pin_student
    from public.students s
    where s.teacher_id = v_assign.teacher_id
      and trim(upper(s.pin_code)) = trim(upper(v_clean_pin))
    order by s.created_at asc
    limit 1;

    if v_pin_student is null then
      v_rl := public.check_and_record_pin_attempt(v_scope, 'failure');
      if coalesce((v_rl ->> 'blocked')::boolean, false) then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'PIN_RATE_LIMITED',
          'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
          'error_message', v_rl ->> 'message'
        );
      end if;

      return jsonb_build_object(
        'ok', false,
        'error_code', 'INVALID_STUDENT_PIN',
        'remaining_attempts', (v_rl ->> 'remaining_attempts')::integer,
        'error_message', 'INVALID_STUDENT_PIN: Mã PIN 4 số không chính xác.'
      );
    end if;

    perform public.check_and_record_pin_attempt(v_scope, 'success');
  elsif v_tok_student_id is not null then
    raise exception 'INVALID_STUDENT_PIN: Phiên học sinh không hợp lệ cho bài tập này.';
  else
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN 4 số.';
  end if;

  -- Chỉ Học sinh Test (is_test_student = true) cùng teacher_id được mở đề nháp/chưa xuất bản
  if coalesce(v_assign.status, 'published') <> 'published'
     and not coalesce(v_pin_student.is_test_student, false) then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  -- Học sinh Test (is_test_student = true) thuộc cùng teacher_id được mở thẳng mọi đề không cần gán lớp/giao đích danh
  select s.* into v_student
  from public.students s
  where s.id = v_pin_student.id
    and (
      coalesce(s.is_test_student, false) = true
      or v_assign.student_id = s.id
      or coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = s.id
          and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
      )
      or exists (
        select 1 from public.submissions s2
        where s2.assignment_id = v_assign.id and s2.student_id = s.id
      )
      or (
        v_assign.student_id is null
        and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
  limit 1;

  if v_student is null then
    raise exception 'ASSIGNMENT_NOT_ASSIGNED: Mã PIN hợp lệ nhưng bạn không nằm trong danh sách được giao bài này.';
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);
  v_assign_json := to_jsonb(v_assign);

  select coalesce(jsonb_agg(
    (
      to_jsonb(q)
      - 'correct_option'
      - 'accepted_answers'
      - 'explanation'
      - 'evidence_sentence'
      - 'audio_script'
    )
    order by q.order_index asc
  ), '[]'::jsonb)
  into v_questions
  from public.questions q
  where q.assignment_id = v_assign.id;

  return jsonb_build_object(
    'assignment', jsonb_build_object(
      'id', v_assign.id,
      'code', v_assign.code,
      'title', v_assign.title,
      'type', v_assign.type,
      'status', coalesce(v_assign.status, 'published'),
      'track', coalesce(v_assign_json->>'track', 'toeic'),
      'module_type', coalesce(v_assign_json->>'module_type', 'standard_exam'),
      'due_at', v_assign_json->'due_at',
      'time_limit_minutes', v_assign.time_limit_minutes,
      'show_result_immediately', coalesce(v_assign.show_result_immediately, true),
      'max_audio_replays', v_assign.max_audio_replays,
      'pre_read_seconds', v_assign.pre_read_seconds,
      'listening_mask_mode', coalesce(v_assign_json->>'listening_mask_mode', 'exam_standard'),
      'allow_student_toggle_mask', coalesce((v_assign_json->>'allow_student_toggle_mask')::boolean, true)
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id,
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'questions', v_questions
  );
end;
$$;

revoke all on function public.start_student_exam(text, text) from public;
grant execute on function public.start_student_exam(text, text) to anon, authenticated, service_role;

-- C.6.4 get_student_vocab_deck
create or replace function public.get_student_vocab_deck(p_pin text, p_student_id uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_clean_pin text;
  v_tok_student_id uuid;
  v_token_matches boolean := false;
  v_scope text;
  v_rl jsonb;
  v_student record;
  v_sess jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
begin
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  v_tok_student_id := public.current_student_id();

  if v_clean_pin is null and v_tok_student_id is null then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  v_scope := case
    when p_student_id is not null then 'vocab:' || p_student_id::text
    else 'vocab'
  end;

  if v_tok_student_id is not null then
    select exists (
      select 1
      from public.students s
      where s.id = v_tok_student_id
        and (v_clean_pin is null or trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
        and (p_student_id is null or s.id = p_student_id)
    )
    into v_token_matches;
  end if;

  if v_token_matches then
    select * into v_student
    from public.students
    where id = v_tok_student_id
    limit 1;
  else
    if v_clean_pin is null then
      raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
    end if;

    v_rl := public.check_and_record_pin_attempt(v_scope, 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', v_rl ->> 'message';
    end if;

    if p_student_id is not null then
      select * into v_student
      from public.students
      where id = p_student_id and trim(upper(pin_code)) = trim(upper(v_clean_pin))
      limit 1;
    else
      select * into v_student
      from public.students
      where trim(upper(pin_code)) = trim(upper(v_clean_pin))
      order by created_at asc
      limit 1;
    end if;

    if v_student is null then
      v_rl := public.check_and_record_pin_attempt(v_scope, 'failure');
      if coalesce((v_rl ->> 'blocked')::boolean, false) then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'PIN_RATE_LIMITED',
          'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
          'error_message', v_rl ->> 'message'
        );
      end if;

      return jsonb_build_object(
        'ok', false,
        'error_code', 'INVALID_STUDENT_PIN',
        'remaining_attempts', (v_rl ->> 'remaining_attempts')::integer,
        'error_message', 'INVALID_STUDENT_PIN: Mã PIN 4 số không chính xác.'
      );
    end if;

    perform public.check_and_record_pin_attempt(v_scope, 'success');
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', coalesce(c.status, 'approved'),
      'requested_by', coalesce(c.requested_by, 'teacher'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'en_to_vi_correct', coalesce(c.en_to_vi_correct, 0),
      'en_to_vi_wrong', coalesce(c.en_to_vi_wrong, 0),
      'vi_to_en_correct', coalesce(c.vi_to_en_correct, 0),
      'vi_to_en_wrong', coalesce(c.vi_to_en_wrong, 0),
      'last_review_direction', c.last_review_direction,
      'last_reviewed_at', c.last_reviewed_at,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and coalesce(c.status, 'approved') = 'approved';

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', c.status,
      'requested_by', coalesce(c.requested_by, 'student'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'en_to_vi_correct', coalesce(c.en_to_vi_correct, 0),
      'en_to_vi_wrong', coalesce(c.en_to_vi_wrong, 0),
      'vi_to_en_correct', coalesce(c.vi_to_en_correct, 0),
      'vi_to_en_wrong', coalesce(c.vi_to_en_wrong, 0),
      'last_review_direction', c.last_review_direction,
      'last_reviewed_at', c.last_reviewed_at,
      'created_at', c.created_at
    ) order by c.created_at desc
  ), '[]'::jsonb)
  into v_pending_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and c.status = 'pending';

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id,
      'vocab_study_direction', coalesce(v_student.vocab_study_direction, 'en_to_vi')
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'cards', v_cards,
    'pending_cards', v_pending_cards
  );
end;
$$;

revoke all on function public.get_student_vocab_deck(text, uuid) from public;
grant execute on function public.get_student_vocab_deck(text, uuid) to anon, authenticated, service_role;

-- C.7 Đồng bộ sync_student_question_outcomes dùng teacher_pedagogy_settings
create or replace function public.sync_student_question_outcomes(
  p_student_id uuid,
  p_outcomes jsonb,
  p_mastery_threshold integer default 2
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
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
  v_teacher_threshold integer;
  v_threshold integer;
  v_now timestamptz := now();
  v_synced_count integer := 0;
  v_reopened_ids uuid[] := '{}';
  v_err_tags text[];
  v_auto_tags text[];
begin
  if pg_trigger_depth() = 0 then
    v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
    if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không có quyền đồng bộ kết quả câu hỏi của học sinh khác.';
    end if;
  end if;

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

  if v_student.teacher_id is not null then
    select tps.mastery_streak_threshold
    into v_teacher_threshold
    from public.teacher_pedagogy_settings tps
    where tps.teacher_id = v_student.teacher_id
    limit 1;
  end if;

  v_threshold := greatest(1, least(5, coalesce(v_teacher_threshold, p_mastery_threshold, 2)));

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
          mastery_threshold = v_threshold,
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

revoke all on function public.sync_student_question_outcomes(uuid, jsonb, integer) from public;
grant execute on function public.sync_student_question_outcomes(uuid, jsonb, integer) to anon, authenticated, service_role;

-- C.8 Cập nhật reset_test_student_data dọn thêm error_interventions & vocab_srs_review_logs
create or replace function public.reset_test_student_data(p_student_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student record;
  v_cnt integer := 0;
  v_del_sub_ans integer := 0;
  v_del_subs integer := 0;
  v_del_eb integer := 0;
  v_del_tag_att integer := 0;
  v_del_tag_mas integer := 0;
  v_del_read integer := 0;
  v_del_write integer := 0;
  v_del_speak integer := 0;
  v_del_sr integer := 0;
  v_del_sc integer := 0;
  v_del_lr_sub integer := 0;
  v_del_lr_task integer := 0;
  v_del_er_task integer := 0;
  v_del_notifs integer := 0;
  v_del_reports integer := 0;
  v_del_games integer := 0;
  v_del_vocab integer := 0;
  v_del_cp integer := 0;
  v_del_score_cp integer := 0;
  v_del_interventions integer := 0;
  v_del_srs_logs integer := 0;
  v_has_vocab_creator boolean := false;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_student_id is null then
    raise exception 'INVALID_STUDENT_ID: Thiếu student_id cần reset.';
  end if;

  select s.*
  into v_student
  from public.students s
  where s.id = p_student_id
    and s.teacher_id = auth.uid()
    and s.is_test_student = true
  limit 1;

  if v_student.id is null then
    raise exception 'FORBIDDEN_RESET_REAL_STUDENT: Chỉ được phép xóa dữ liệu của Tài khoản Học sinh Test (is_test_student = true) thuộc quyền quản lý của bạn.';
  end if;

  if to_regclass('public.submission_answers') is not null and to_regclass('public.submissions') is not null then
    delete from public.submission_answers
    where submission_id in (
      select id from public.submissions where student_id = p_student_id
    );
    get diagnostics v_del_sub_ans = row_count;
  end if;

  if to_regclass('public.submissions') is not null then
    delete from public.submissions where student_id = p_student_id;
    get diagnostics v_del_subs = row_count;
  end if;

  if to_regclass('public.error_interventions') is not null then
    delete from public.error_interventions where student_id = p_student_id;
    get diagnostics v_del_interventions = row_count;
  end if;

  if to_regclass('public.error_bank') is not null then
    delete from public.error_bank where student_id = p_student_id;
    get diagnostics v_del_eb = row_count;
  end if;

  if to_regclass('public.student_tag_attempts') is not null then
    delete from public.student_tag_attempts where student_id = p_student_id;
    get diagnostics v_del_tag_att = row_count;
  end if;

  if to_regclass('public.student_tag_mastery') is not null then
    delete from public.student_tag_mastery where student_id = p_student_id;
    get diagnostics v_del_tag_mas = row_count;
  end if;

  if to_regclass('public.reading_submissions') is not null then
    delete from public.reading_submissions where student_id = p_student_id;
    get diagnostics v_del_read = row_count;
  end if;

  if to_regclass('public.writing_submissions') is not null then
    delete from public.writing_submissions where student_id = p_student_id;
    get diagnostics v_del_write = row_count;
  end if;

  if to_regclass('public.speaking_submissions') is not null then
    delete from public.speaking_submissions where student_id = p_student_id;
    get diagnostics v_del_speak = row_count;
  end if;

  if to_regclass('public.speed_reading_attempts') is not null then
    delete from public.speed_reading_attempts where student_id = p_student_id;
    get diagnostics v_del_sr = row_count;
  end if;

  if to_regclass('public.structure_clinic_submissions') is not null then
    delete from public.structure_clinic_submissions where student_id = p_student_id;
    get diagnostics v_del_sc = row_count;
  end if;

  if to_regclass('public.listening_redo_submissions') is not null then
    delete from public.listening_redo_submissions
    where student_id = p_student_id
       or redo_task_id in (
         select id from public.listening_redo_tasks where student_id = p_student_id
       );
    get diagnostics v_del_lr_sub = row_count;
  end if;

  if to_regclass('public.listening_redo_tasks') is not null then
    delete from public.listening_redo_tasks where student_id = p_student_id;
    get diagnostics v_del_lr_task = row_count;
  end if;

  if to_regclass('public.error_redo_tasks') is not null then
    delete from public.error_redo_tasks where student_id = p_student_id;
    get diagnostics v_del_er_task = row_count;
  end if;

  if to_regclass('public.student_feedback_notifications') is not null then
    delete from public.student_feedback_notifications where student_id = p_student_id;
    get diagnostics v_del_notifs = row_count;
  end if;

  if to_regclass('public.question_issue_reports') is not null then
    delete from public.question_issue_reports where student_id = p_student_id;
    get diagnostics v_del_reports = row_count;
  end if;

  if to_regclass('public.vocab_game_sessions') is not null then
    delete from public.vocab_game_sessions where student_id = p_student_id;
    get diagnostics v_del_games = row_count;
  end if;

  if to_regclass('public.vocab_srs_review_logs') is not null then
    delete from public.vocab_srs_review_logs where student_id = p_student_id;
    get diagnostics v_del_srs_logs = row_count;
  end if;

  if to_regclass('public.student_score_checkpoints') is not null then
    delete from public.student_score_checkpoints where student_id = p_student_id;
    get diagnostics v_del_cp = row_count;
  end if;

  if to_regclass('public.score_checkpoints') is not null then
    delete from public.score_checkpoints where student_id = p_student_id;
    get diagnostics v_del_score_cp = row_count;
  end if;

  if to_regclass('public.vocab_cards') is not null then
    select exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vocab_cards'
        and column_name = 'created_by_student_id'
    ) into v_has_vocab_creator;

    if v_has_vocab_creator then
      delete from public.vocab_cards
      where created_by_student_id = p_student_id
         or (
           student_id = p_student_id
           and (
             coalesce(requested_by, 'teacher') = 'student'
             or coalesce(source_label, '') ilike 'Speaking:%'
           )
         );
    else
      delete from public.vocab_cards
      where student_id = p_student_id
        and (
          coalesce(requested_by, 'teacher') = 'student'
          or coalesce(source_label, '') ilike 'Speaking:%'
        );
    end if;
    get diagnostics v_del_vocab = row_count;

    update public.vocab_cards
    set
      mastery_level = 1,
      next_review_at = now(),
      en_to_vi_correct = 0,
      en_to_vi_wrong = 0,
      vi_to_en_correct = 0,
      vi_to_en_wrong = 0,
      last_review_direction = null,
      last_reviewed_at = null
    where student_id = p_student_id;
  end if;

  if to_regclass('public.vocab_library') is not null then
    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vocab_library'
        and column_name = 'created_by_student_id'
    ) then
      delete from public.vocab_library where created_by_student_id = p_student_id;
    end if;
  end if;

  v_cnt :=
    v_del_sub_ans + v_del_subs + v_del_eb + v_del_tag_att + v_del_tag_mas +
    v_del_read + v_del_write + v_del_speak + v_del_sr + v_del_sc +
    v_del_lr_sub + v_del_lr_task + v_del_er_task + v_del_notifs + v_del_reports +
    v_del_games + v_del_vocab + v_del_cp + v_del_score_cp + v_del_interventions + v_del_srs_logs;

  return jsonb_build_object(
    'student_id', p_student_id,
    'total_deleted', v_cnt,
    'deleted_submission_answers', v_del_sub_ans,
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_eb,
    'deleted_error_interventions', v_del_interventions,
    'deleted_tag_attempts', v_del_tag_att,
    'deleted_tag_mastery', v_del_tag_mas,
    'deleted_reading', v_del_read,
    'deleted_writing', v_del_write,
    'deleted_speaking', v_del_speak,
    'deleted_speed_reading', v_del_sr,
    'deleted_structure_clinic', v_del_sc,
    'deleted_listening_redo_submissions', v_del_lr_sub,
    'deleted_listening_redo_tasks', v_del_lr_task,
    'deleted_error_redo_tasks', v_del_er_task,
    'deleted_feedback_notifications', v_del_notifs,
    'deleted_issue_reports', v_del_reports,
    'deleted_games', v_del_games,
    'deleted_vocab_cards', v_del_vocab,
    'deleted_srs_logs', v_del_srs_logs,
    'deleted_checkpoints', v_del_cp + v_del_score_cp
  );
end;
$$;

revoke all on function public.reset_test_student_data(uuid) from public, anon;
grant execute on function public.reset_test_student_data(uuid) to authenticated;

-- ============================================================================
-- PHẦN D: RELOAD SCHEMA CACHE POSTGREST
-- ============================================================================
notify pgrst, 'reload schema';
