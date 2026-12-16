-- ============================================================================
-- Migration 050: Zero-Trust Solo-Owner Hardening, Non-Disruptive PIN Uniqueness,
-- Rate-Limit Fixes, 1-Tap Quick Login Links, Queue Video Worksheet Support &
-- Reading Home N+1 Elimination
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Solo-Owner Approved Teacher Guard (`public.approved_teachers`)
-- ----------------------------------------------------------------------------
create table if not exists public.approved_teachers (
  teacher_id uuid primary key references auth.users(id) on delete cascade,
  approved_at timestamptz not null default now(),
  note text not null default ''
);

alter table public.approved_teachers enable row level security;

drop policy if exists "approved_teachers_self_select" on public.approved_teachers;
create policy "approved_teachers_self_select"
  on public.approved_teachers
  for select
  to authenticated
  using (auth.uid() = teacher_id);

-- Auto-backfill all existing owner teachers already owning classes/students/content
do $$
begin
  insert into public.approved_teachers (teacher_id, note)
  select distinct uid, 'backfilled_existing_owner_050'
  from (
    select teacher_id as uid from public.students where teacher_id is not null
    union
    select teacher_id as uid from public.classes where teacher_id is not null
    union
    select teacher_id as uid from public.assignments where teacher_id is not null
    union
    select teacher_id as uid from public.reading_books where teacher_id is not null
  ) existing_owners
  join auth.users u on u.id = existing_owners.uid
  on conflict (teacher_id) do nothing;
end $$;

create or replace function public.is_approved_teacher(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p_uid is not null
    and exists (
      select 1
      from public.approved_teachers at
      where at.teacher_id = p_uid
    );
$$;

revoke all on function public.is_approved_teacher(uuid) from public, anon;
grant execute on function public.is_approved_teacher(uuid) to authenticated, service_role;

create or replace function public.claim_initial_solo_teacher()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_already_approved boolean;
  v_has_any boolean;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'approved', false, 'reason', 'unauthenticated');
  end if;

  select exists(select 1 from public.approved_teachers where teacher_id = v_uid)
  into v_already_approved;

  if v_already_approved then
    return jsonb_build_object('ok', true, 'approved', true, 'claimed', false);
  end if;

  -- Serialize initial bootstrap claim across concurrent logins
  perform pg_advisory_xact_lock(hashtext('fluency_coach_solo_teacher_claim_v1'));

  select exists(select 1 from public.approved_teachers)
  into v_has_any;

  if not v_has_any then
    insert into public.approved_teachers (teacher_id, note)
    values (v_uid, 'initial_solo_owner_claim')
    on conflict (teacher_id) do nothing;

    return jsonb_build_object('ok', true, 'approved', true, 'claimed', true);
  end if;

  return jsonb_build_object('ok', false, 'approved', false, 'reason', 'solo_owner_locked');
end;
$$;

revoke all on function public.claim_initial_solo_teacher() from public, anon;
grant execute on function public.claim_initial_solo_teacher() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Lock Cross-Tenant Storage (`reading-media`), `vocab_library`, & Issues
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "reading_media_teacher_insert" on storage.objects;
    drop policy if exists "reading_media_teacher_update" on storage.objects;
    drop policy if exists "reading_media_teacher_delete" on storage.objects;

    create policy "reading_media_teacher_insert"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'reading-media'
        and public.is_approved_teacher(auth.uid())
      );

    create policy "reading_media_teacher_update"
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = 'reading-media'
        and public.is_approved_teacher(auth.uid())
        and (
          owner = auth.uid()
          or (storage.foldername(name))[1] = auth.uid()::text
        )
      )
      with check (
        bucket_id = 'reading-media'
        and public.is_approved_teacher(auth.uid())
      );

    create policy "reading_media_teacher_delete"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'reading-media'
        and public.is_approved_teacher(auth.uid())
        and (
          owner = auth.uid()
          or (storage.foldername(name))[1] = auth.uid()::text
        )
      );
  end if;
end $$;

alter table public.vocab_library
  add column if not exists teacher_id uuid references auth.users(id) on delete set null;

drop policy if exists "Authenticated teachers manage shared vocab library" on public.vocab_library;
drop policy if exists "vocab_library_approved_teacher_select" on public.vocab_library;
drop policy if exists "vocab_library_approved_teacher_insert" on public.vocab_library;
drop policy if exists "vocab_library_approved_teacher_update" on public.vocab_library;
drop policy if exists "vocab_library_approved_teacher_delete" on public.vocab_library;

create policy "vocab_library_approved_teacher_select"
  on public.vocab_library
  for select
  to authenticated
  using (public.is_approved_teacher(auth.uid()));

create policy "vocab_library_approved_teacher_insert"
  on public.vocab_library
  for insert
  to authenticated
  with check (
    public.is_approved_teacher(auth.uid())
    and (teacher_id is null or teacher_id = auth.uid())
  );

create policy "vocab_library_approved_teacher_update"
  on public.vocab_library
  for update
  to authenticated
  using (
    public.is_approved_teacher(auth.uid())
    and (teacher_id is null or teacher_id = auth.uid())
  )
  with check (
    public.is_approved_teacher(auth.uid())
    and (teacher_id is null or teacher_id = auth.uid())
  );

create policy "vocab_library_approved_teacher_delete"
  on public.vocab_library
  for delete
  to authenticated
  using (
    public.is_approved_teacher(auth.uid())
    and (teacher_id is null or teacher_id = auth.uid())
  );

drop policy if exists "Teacher updates own question issue reports" on public.question_issue_reports;
drop policy if exists "Teacher deletes own question issue reports" on public.question_issue_reports;
drop policy if exists "question_issue_reports_approved_teacher_update" on public.question_issue_reports;
drop policy if exists "question_issue_reports_approved_teacher_delete" on public.question_issue_reports;

create policy "question_issue_reports_approved_teacher_update"
  on public.question_issue_reports
  for update
  to authenticated
  using (
    public.is_approved_teacher(auth.uid())
    and (teacher_id = auth.uid() or teacher_id is null)
  )
  with check (
    public.is_approved_teacher(auth.uid())
    and (teacher_id = auth.uid() or teacher_id is null)
  );

create policy "question_issue_reports_approved_teacher_delete"
  on public.question_issue_reports
  for delete
  to authenticated
  using (
    public.is_approved_teacher(auth.uid())
    and (teacher_id = auth.uid() or teacher_id is null)
  );

-- ----------------------------------------------------------------------------
-- 3. Non-Disruptive Global PIN Uniqueness & Trusted-IP Rate Limiting
-- ----------------------------------------------------------------------------
do $$
declare
  v_dup record;
  v_candidate text;
  v_try int;
begin
  -- Preserve the earliest student's PIN; only reassign accidental later duplicates
  for v_dup in
    with ranked as (
      select
        id,
        row_number() over (partition by upper(trim(pin_code)) order by created_at asc, id asc) as rn
      from public.students
    )
    select id from ranked where rn > 1
  loop
    v_try := 0;
    loop
      v_try := v_try + 1;
      v_candidate := lpad((100000 + floor(random() * 900000))::int::text, 6, '0');
      exit when not exists (
        select 1 from public.students where upper(trim(pin_code)) = v_candidate
      ) or v_try > 50;
    end loop;

    update public.students
    set pin_code = v_candidate
    where id = v_dup.id;
  end loop;
end $$;

create unique index if not exists idx_students_pin_code_upper_unique
  on public.students (upper(trim(pin_code)));

-- Fix X-Forwarded-For spoofing: trust platform headers first, then rightmost proxy hop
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

  v_ip := coalesce(
    nullif(trim(coalesce(v_headers ->> 'cf-connecting-ip', '')), ''),
    nullif(trim(coalesce(v_headers ->> 'x-vercel-forwarded-for', '')), ''),
    nullif(trim(coalesce(v_headers ->> 'x-real-ip', '')), '')
  );

  if v_ip is null then
    v_xff := nullif(trim(coalesce(v_headers ->> 'x-forwarded-for', '')), '');
    if v_xff is not null then
      -- Rightmost hop appended by trusted reverse proxy (never leftmost client header)
      v_ip := nullif(trim(regexp_replace(v_xff, '^.*,', '')), '');
    end if;
  end if;

  v_ip := coalesce(v_ip, 'unknown-ip');

  return encode(
    extensions.digest(convert_to('toeic_pin_rl_v1|' || lower(trim(v_ip)), 'UTF8'), 'sha256'),
    'hex'
  );
end;
$$;

revoke all on function public.extract_request_ip_hash() from public, anon, authenticated;
grant execute on function public.extract_request_ip_hash() to service_role;

-- Harden resolve_authorized_student_id: fast x-student-token path + rate-limited PIN fallback
create or replace function public.resolve_authorized_student_id(
  p_student_id uuid default null,
  p_pin text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_tok_student_id uuid;
  v_clean_pin text;
  v_pin_student_id uuid;
  v_rl jsonb;
begin
  -- 1. Fast path: authenticated x-student-token header
  v_tok_student_id := public.current_student_id();
  if v_tok_student_id is not null then
    if p_student_id is not null and p_student_id <> v_tok_student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: student_id không khớp với phiên x-student-token hiện tại.';
    end if;
    return v_tok_student_id;
  end if;

  -- 2. Rate-limited fallback when RPC explicitly receives p_pin without active token
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  if v_clean_pin is not null then
    v_rl := public.check_and_record_pin_attempt('rpc_pin_fallback', 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', coalesce(v_rl ->> 'message', 'PIN_RATE_LIMITED: Vui lòng thử lại sau ít phút.');
    end if;

    select st.id
    into v_pin_student_id
    from public.students st
    where upper(trim(st.pin_code)) = upper(trim(v_clean_pin))
      and (p_student_id is null or st.id = p_student_id)
    order by st.created_at asc
    limit 1;

    if v_pin_student_id is not null then
      perform public.check_and_record_pin_attempt('rpc_pin_fallback', 'success');
      return v_pin_student_id;
    end if;

    v_rl := public.check_and_record_pin_attempt('rpc_pin_fallback', 'failure');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', coalesce(v_rl ->> 'message', 'PIN_RATE_LIMITED: Vui lòng thử lại sau ít phút.');
    end if;

    raise exception 'INVALID_STUDENT_PIN: Mã PIN học sinh không chính xác.';
  end if;

  raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc thiếu x-student-token.';
end;
$$;

revoke all on function public.resolve_authorized_student_id(uuid, text) from public;
grant execute on function public.resolve_authorized_student_id(uuid, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Update 6 Legacy Student RPCs to Accept `x-student-token` (p_pin = '')
-- ----------------------------------------------------------------------------
create or replace function public.save_vocab_game_session(
  p_pin text,
  p_game_type text,
  p_score int,
  p_duration_seconds int,
  p_accuracy numeric default null,
  p_missed_words jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_session public.vocab_game_sessions;
begin
  if p_game_type not in ('word_search', 'match', 'gravity') then
    raise exception 'Loại trò chơi không hợp lệ.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  insert into public.vocab_game_sessions (
    student_id,
    game_type,
    score,
    duration_seconds,
    accuracy,
    missed_words
  )
  values (
    v_auth_student_id,
    p_game_type,
    greatest(0, coalesce(p_score, 0)),
    greatest(0, coalesce(p_duration_seconds, 0)),
    p_accuracy,
    coalesce(p_missed_words, '[]'::jsonb)
  )
  returning * into v_session;

  return jsonb_build_object(
    'id', v_session.id,
    'student_id', v_session.student_id,
    'game_type', v_session.game_type,
    'score', v_session.score,
    'duration_seconds', v_session.duration_seconds,
    'accuracy', v_session.accuracy,
    'missed_words', coalesce(v_session.missed_words, '[]'::jsonb),
    'played_at', v_session.played_at
  );
end;
$$;

revoke all on function public.save_vocab_game_session(text, text, int, int, numeric, jsonb) from public;
grant execute on function public.save_vocab_game_session(text, text, int, int, numeric, jsonb) to anon, authenticated, service_role;

create or replace function public.student_add_vocab_card(
  p_pin text,
  p_word text,
  p_example_sentence text default '',
  p_student_note text default '',
  p_source_label text default 'Học sinh đề xuất'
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
  v_clean_word text;
  v_norm text;
  v_existing record;
  v_lib record;
  v_saved public.vocab_cards;
begin
  v_clean_word := trim(coalesce(p_word, ''));
  v_norm := lower(v_clean_word);
  if v_clean_word = '' then
    raise exception 'Vui lòng chọn từ hoặc cụm từ hợp lệ.';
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

  select * into v_existing
  from public.vocab_cards
  where student_id = v_student.id
    and lower(trim(word)) = v_norm
  limit 1;

  if v_existing is not null then
    if coalesce(v_existing.status, 'approved') = 'approved' then
      return jsonb_build_object(
        'outcome', 'already_approved',
        'matched_library', (v_existing.library_id is not null),
        'message', 'Từ này đã có trong bộ từ vựng của em',
        'card', to_jsonb(v_existing)
      );
    elsif v_existing.status = 'pending' then
      return jsonb_build_object(
        'outcome', 'already_pending',
        'matched_library', (v_existing.library_id is not null),
        'message', 'Từ này em đã gửi đề xuất, đang chờ giáo viên duyệt',
        'card', to_jsonb(v_existing)
      );
    end if;
  end if;

  select * into v_lib
  from public.vocab_library
  where word_normalized = v_norm
  limit 1;

  if v_existing is not null and v_existing.status = 'rejected' then
    update public.vocab_cards
    set status = 'pending',
        requested_by = 'student',
        library_id = v_lib.id,
        part_of_speech = coalesce(v_lib.part_of_speech, part_of_speech, ''),
        toeic_meaning = coalesce(v_lib.toeic_meaning, toeic_meaning, ''),
        common_trap_meaning = coalesce(v_lib.common_trap_meaning, common_trap_meaning, ''),
        media_url = coalesce(v_lib.media_url, media_url),
        media_type = coalesce(v_lib.media_type, media_type),
        example_sentence = coalesce(
          nullif(trim(coalesce(p_example_sentence, '')), ''),
          coalesce(v_lib.example_sentence, example_sentence, '')
        ),
        student_note = nullif(trim(coalesce(p_student_note, '')), ''),
        source_label = coalesce(nullif(trim(coalesce(p_source_label, '')), ''), 'Học sinh đề xuất')
    where id = v_existing.id
    returning * into v_saved;
  else
    insert into public.vocab_cards (
      teacher_id,
      student_id,
      library_id,
      word,
      part_of_speech,
      common_trap_meaning,
      toeic_meaning,
      example_sentence,
      media_url,
      media_type,
      source_label,
      cohort,
      status,
      requested_by,
      student_note,
      next_review_at,
      mastery_level
    )
    values (
      v_student.teacher_id,
      v_student.id,
      v_lib.id,
      coalesce(v_lib.word, v_clean_word),
      coalesce(v_lib.part_of_speech, ''),
      coalesce(v_lib.common_trap_meaning, ''),
      coalesce(v_lib.toeic_meaning, ''),
      coalesce(
        nullif(trim(coalesce(p_example_sentence, '')), ''),
        coalesce(v_lib.example_sentence, '')
      ),
      v_lib.media_url,
      v_lib.media_type,
      coalesce(nullif(trim(coalesce(p_source_label, '')), ''), 'Học sinh đề xuất'),
      'recent',
      'pending',
      'student',
      nullif(trim(coalesce(p_student_note, '')), ''),
      now(),
      0
    )
    returning * into v_saved;
  end if;

  return jsonb_build_object(
    'outcome', 'created_pending',
    'matched_library', (v_lib is not null),
    'message', format('Đã gửi đề xuất từ "%s" — Từ sẽ xuất hiện trong bộ học sau khi giáo viên duyệt.', v_clean_word),
    'card', to_jsonb(v_saved)
  );
end;
$$;

revoke all on function public.student_add_vocab_card(text, text, text, text, text) from public;
grant execute on function public.student_add_vocab_card(text, text, text, text, text) to anon, authenticated, service_role;

create or replace function public.submit_student_writing_draft1(
  p_pin_code text,
  p_task_id uuid,
  p_draft1_text text,
  p_draft1_word_count int,
  p_used_required_items jsonb default '[]'::jsonb,
  p_telemetry jsonb default '{}'::jsonb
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
  v_task record;
  v_sub record;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_task
  from public.writing_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
    and status = 'published'
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Writing đang mở.';
  end if;

  insert into public.writing_submissions (
    task_id,
    student_id,
    workflow_status,
    draft1_text,
    draft1_word_count,
    draft1_submitted_at,
    used_required_items,
    draft1_telemetry,
    updated_at
  ) values (
    v_task.id,
    v_student.id,
    'submitted_pending',
    coalesce(p_draft1_text, ''),
    greatest(0, coalesce(p_draft1_word_count, 0)),
    now(),
    coalesce(p_used_required_items, '[]'::jsonb),
    coalesce(p_telemetry, '{}'::jsonb),
    now()
  )
  on conflict (task_id, student_id) do update
  set workflow_status = 'submitted_pending',
      draft1_text = excluded.draft1_text,
      draft1_word_count = excluded.draft1_word_count,
      draft1_submitted_at = now(),
      used_required_items = excluded.used_required_items,
      draft1_telemetry = excluded.draft1_telemetry,
      updated_at = now()
  returning * into v_sub;

  return to_jsonb(v_sub);
end;
$$;

revoke all on function public.submit_student_writing_draft1(text, uuid, text, int, jsonb, jsonb) from public;
grant execute on function public.submit_student_writing_draft1(text, uuid, text, int, jsonb, jsonb) to anon, authenticated, service_role;

create or replace function public.submit_student_writing_rewrite(
  p_pin_code text,
  p_task_id uuid,
  p_draft2_text text,
  p_draft2_word_count int,
  p_flagged_sentence_fixes jsonb default null,
  p_telemetry jsonb default '{}'::jsonb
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
  v_task record;
  v_sub record;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_task
  from public.writing_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Writing hợp lệ.';
  end if;

  update public.writing_submissions
  set workflow_status = 'submitted_pending',
      draft2_text = coalesce(p_draft2_text, ''),
      draft2_word_count = greatest(0, coalesce(p_draft2_word_count, 0)),
      flagged_sentence_fixes = p_flagged_sentence_fixes,
      draft2_telemetry = coalesce(p_telemetry, '{}'::jsonb),
      draft2_submitted_at = now(),
      updated_at = now()
  where task_id = v_task.id
    and student_id = v_student.id
  returning * into v_sub;

  if v_sub is null then
    raise exception 'Không tìm thấy bản nộp đầu (Draft 1) để viết lại.';
  end if;

  return to_jsonb(v_sub);
end;
$$;

revoke all on function public.submit_student_writing_rewrite(text, uuid, text, int, jsonb, jsonb) from public;
grant execute on function public.submit_student_writing_rewrite(text, uuid, text, int, jsonb, jsonb) to anon, authenticated, service_role;

create or replace function public.submit_student_speaking_link(
  p_pin_code text,
  p_task_id uuid,
  p_recording_url text,
  p_source_type text default 'direct_audio_url',
  p_external_score_pct numeric default null,
  p_result_screenshot_url text default null,
  p_student_note text default null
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
  v_task record;
  v_existing record;
  v_clean_url text;
  v_clean_ss text;
  v_source text;
  v_attempts jsonb;
  v_next_num int;
  v_new_attempt jsonb;
  v_sub record;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_task
  from public.speaking_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Speaking hợp lệ.';
  end if;

  v_clean_url := trim(coalesce(p_recording_url, ''));
  if v_clean_url = '' then
    raise exception 'Vui lòng dán đường dẫn link ghi âm hoặc kết quả bài nói.';
  end if;

  if v_clean_url ~* '^\s*data:' then
    raise exception 'Không được phép lưu dữ liệu audio/video dạng Base64. Hãy dán đường dẫn URL ngoài (https://...).';
  end if;

  if v_clean_url !~* '^https?://' then
    raise exception 'Link ghi âm phải bắt đầu bằng https:// hoặc http://.';
  end if;

  v_clean_ss := nullif(trim(coalesce(p_result_screenshot_url, '')), '');
  if v_clean_ss is not null then
    if v_clean_ss ~* '^\s*data:' then
      raise exception 'Không được phép lưu ảnh Base64 vào cơ sở dữ liệu.';
    end if;
    if v_clean_ss !~* '^https?://' then
      raise exception 'Link ảnh kết quả phải bắt đầu bằng https:// hoặc http://.';
    end if;
  end if;

  v_source := coalesce(nullif(trim(p_source_type), ''), 'direct_audio_url');
  if v_source not in ('github_release', 'vocaroo', 'google_drive', 'external_shadowing_web', 'direct_audio_url') then
    v_source := 'direct_audio_url';
  end if;

  select * into v_existing
  from public.speaking_submissions
  where task_id = v_task.id
    and student_id = v_student.id
  limit 1;

  v_attempts := coalesce(v_existing.attempts, '[]'::jsonb);
  v_next_num := jsonb_array_length(v_attempts) + 1;

  v_new_attempt := jsonb_build_object(
    'attempt_number', v_next_num,
    'submitted_at', now(),
    'submitted_by', 'student',
    'recording_url', v_clean_url,
    'source_type', v_source,
    'external_score_pct', p_external_score_pct,
    'result_screenshot_url', v_clean_ss,
    'student_note', nullif(trim(coalesce(p_student_note, '')), '')
  );

  v_attempts := v_attempts || jsonb_build_array(v_new_attempt);

  insert into public.speaking_submissions (
    task_id,
    student_id,
    workflow_status,
    attempts,
    latest_recording_url,
    latest_submitted_at,
    updated_at
  ) values (
    v_task.id,
    v_student.id,
    'submitted_pending',
    v_attempts,
    v_clean_url,
    now(),
    now()
  )
  on conflict (task_id, student_id) do update
  set workflow_status = 'submitted_pending',
      attempts = excluded.attempts,
      latest_recording_url = excluded.latest_recording_url,
      latest_submitted_at = excluded.latest_submitted_at,
      updated_at = now()
  returning * into v_sub;

  return to_jsonb(v_sub);
end;
$$;

revoke all on function public.submit_student_speaking_link(text, uuid, text, text, numeric, text, text) from public;
grant execute on function public.submit_student_speaking_link(text, uuid, text, text, numeric, text, text) to anon, authenticated, service_role;

create or replace function public.submit_student_structure_clinic(
  p_pin_code text,
  p_clinic_id uuid,
  p_concept_check_passed boolean default true,
  p_guided_answers jsonb default '{}'::jsonb,
  p_guided_score_correct int default 0,
  p_guided_score_total int default 0,
  p_student_sentences jsonb default '[]'::jsonb,
  p_anti_cheat_telemetry jsonb default '{}'::jsonb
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
  v_clinic record;
  v_sub public.structure_clinic_submissions%rowtype;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_clinic
  from public.structure_clinics
  where id = p_clinic_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_clinic is null then
    raise exception 'Không tìm thấy Phiếu Cấu trúc phù hợp để nộp bài.';
  end if;

  insert into public.structure_clinic_submissions (
    clinic_id,
    student_id,
    workflow_status,
    concept_check_passed,
    guided_answers,
    guided_score_correct,
    guided_score_total,
    student_sentences,
    anti_cheat_telemetry,
    submitted_at,
    updated_at
  )
  values (
    v_clinic.id,
    v_student.id,
    'submitted_pending',
    coalesce(p_concept_check_passed, false),
    coalesce(p_guided_answers, '{}'::jsonb),
    coalesce(p_guided_score_correct, 0),
    coalesce(p_guided_score_total, 0),
    coalesce(p_student_sentences, '[]'::jsonb),
    coalesce(p_anti_cheat_telemetry, '{}'::jsonb),
    now(),
    now()
  )
  on conflict (clinic_id, student_id)
  do update set
    workflow_status = 'submitted_pending',
    concept_check_passed = excluded.concept_check_passed,
    guided_answers = excluded.guided_answers,
    guided_score_correct = excluded.guided_score_correct,
    guided_score_total = excluded.guided_score_total,
    student_sentences = excluded.student_sentences,
    anti_cheat_telemetry = excluded.anti_cheat_telemetry,
    submitted_at = now(),
    updated_at = now()
  returning * into v_sub;

  return to_jsonb(v_sub);
end;
$$;

revoke all on function public.submit_student_structure_clinic(text, uuid, boolean, jsonb, int, int, jsonb, jsonb) from public;
grant execute on function public.submit_student_structure_clinic(text, uuid, boolean, jsonb, int, int, jsonb, jsonb) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. 1-Tap Student Quick Login Links (`public.student_login_links`)
-- ----------------------------------------------------------------------------
create table if not exists public.student_login_links (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  last_used_at timestamptz null,
  use_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_student_login_links_student
  on public.student_login_links (student_id, created_at desc);

alter table public.student_login_links enable row level security;

drop policy if exists "student_login_links_teacher_manage" on public.student_login_links;
create policy "student_login_links_teacher_manage"
  on public.student_login_links
  for all
  to authenticated
  using (teacher_id = auth.uid() and public.is_approved_teacher(auth.uid()))
  with check (teacher_id = auth.uid() and public.is_approved_teacher(auth.uid()));

create or replace function public.revoke_student_login_links_on_pin_change()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.pin_code is distinct from old.pin_code then
    update public.student_login_links
    set revoked_at = now()
    where student_id = new.id
      and revoked_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_revoke_student_login_links_on_pin_change on public.students;
create trigger trg_revoke_student_login_links_on_pin_change
  after update of pin_code on public.students
  for each row
  execute function public.revoke_student_login_links_on_pin_change();

create or replace function public.teacher_issue_student_login_link(
  p_student_id uuid,
  p_ttl_hours int default 168
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_student record;
  v_raw_token text;
  v_token_hash text;
  v_ttl_clamped int;
  v_expires_at timestamptz;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if not public.is_approved_teacher(v_uid) then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Tài khoản không có quyền phát hành link đăng nhập.';
  end if;

  select * into v_student
  from public.students
  where id = p_student_id
    and teacher_id = v_uid
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh thuộc quyền quản lý của bạn.';
  end if;

  v_ttl_clamped := greatest(1, least(coalesce(p_ttl_hours, 168), 720));
  v_expires_at := now() + make_interval(hours => v_ttl_clamped);
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(convert_to(v_raw_token, 'UTF8'), 'sha256'), 'hex');

  update public.student_login_links
  set revoked_at = now()
  where student_id = v_student.id
    and revoked_at is null;

  insert into public.student_login_links (
    student_id,
    teacher_id,
    token_hash,
    expires_at
  )
  values (
    v_student.id,
    v_uid,
    v_token_hash,
    v_expires_at
  );

  return jsonb_build_object(
    'ok', true,
    'student_id', v_student.id,
    'student_name', v_student.name,
    'quick_token', v_raw_token,
    'expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.teacher_issue_student_login_link(uuid, int) from public, anon;
grant execute on function public.teacher_issue_student_login_link(uuid, int) to authenticated, service_role;

create or replace function public.redeem_student_login_link(
  p_token text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_clean text := nullif(trim(coalesce(p_token, '')), '');
  v_hash text;
  v_rl jsonb;
  v_link record;
  v_student record;
  v_sess jsonb;
begin
  v_rl := public.check_and_record_pin_attempt('quick_link', 'check');
  if coalesce((v_rl ->> 'blocked')::boolean, false) then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'PIN_RATE_LIMITED',
      'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
      'error_message', v_rl ->> 'message'
    );
  end if;

  if v_clean is null or char_length(v_clean) < 32 then
    perform public.check_and_record_pin_attempt('quick_link', 'failure');
    return jsonb_build_object(
      'ok', false,
      'error_code', 'INVALID_LOGIN_LINK',
      'error_message', 'Liên kết đăng nhập không hợp lệ hoặc đã hết hạn.'
    );
  end if;

  v_hash := encode(extensions.digest(convert_to(v_clean, 'UTF8'), 'sha256'), 'hex');

  select * into v_link
  from public.student_login_links
  where token_hash = v_hash
    and revoked_at is null
    and expires_at > now()
  limit 1;

  if v_link is null then
    perform public.check_and_record_pin_attempt('quick_link', 'failure');
    return jsonb_build_object(
      'ok', false,
      'error_code', 'INVALID_LOGIN_LINK',
      'error_message', 'Liên kết đăng nhập đã hết hạn hoặc bị thu hồi. Hãy liên hệ giáo viên.'
    );
  end if;

  select * into v_student
  from public.students
  where id = v_link.student_id
  limit 1;

  if v_student is null then
    perform public.check_and_record_pin_attempt('quick_link', 'failure');
    return jsonb_build_object(
      'ok', false,
      'error_code', 'INVALID_LOGIN_LINK',
      'error_message', 'Không tìm thấy hồ sơ học sinh tương ứng.'
    );
  end if;

  update public.student_login_links
  set use_count = use_count + 1,
      last_used_at = now()
  where id = v_link.id;

  perform public.check_and_record_pin_attempt('quick_link', 'success');

  v_sess := public.issue_or_refresh_student_session(v_student.id);

  return jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id
    ),
    'session_token', v_sess ->> 'session_token',
    'session_expires_at', v_sess ->> 'session_expires_at'
  );
end;
$$;

revoke all on function public.redeem_student_login_link(text) from public;
grant execute on function public.redeem_student_login_link(text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Eliminate Student Reading Home N+1 (`get_student_reading_books`)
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
          select jsonb_agg(rs.title order by rs.sort_order asc, rs.created_at asc)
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
            rs.created_at asc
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

-- ----------------------------------------------------------------------------
-- 7. Include Video Worksheets in `teacher_grading_queue` & Trim Non-Page Bloat
-- ----------------------------------------------------------------------------
create or replace function teacher_queue.video_worksheet_rows(p_teacher_id uuid)
returns table (
  submission_id uuid,
  assignment_id uuid,
  student_id uuid,
  title text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  has_feedback boolean,
  confirmed_at timestamptz,
  answer_count int
)
language sql
stable
security definer
set search_path = pg_catalog, public, video_worksheet_internal
as $$
  select
    v.id as submission_id,
    v.assignment_id,
    v.student_id,
    a.title,
    v.submitted_at,
    v.reviewed_at,
    (coalesce(v.feedback, '') ~ '\S') as has_feedback,
    sg.confirmed_at,
    coalesce(cardinality(v.answers), 0) as answer_count
  from public.video_response_submissions v
  join public.video_response_assignments a on a.id = v.assignment_id
  left join video_worksheet_internal.submission_grades sg on sg.submission_id = v.id
  where a.teacher_id = p_teacher_id
    and p_teacher_id = auth.uid();
$$;

revoke all on function teacher_queue.video_worksheet_rows(uuid) from public, anon;
grant execute on function teacher_queue.video_worksheet_rows(uuid) to authenticated;

create or replace function public.teacher_grading_queue(p_filters jsonb)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  teacher uuid := auth.uid();
  safe_filters jsonb := case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end;
  reviewed jsonb := case when jsonb_typeof(safe_filters->'reviewed') = 'array' then safe_filters->'reviewed' else '[]'::jsonb end;
  conflicts jsonb := case when jsonb_typeof(safe_filters->'conflicts') = 'array' then safe_filters->'conflicts' else '[]'::jsonb end;
  track_filter text := coalesce(safe_filters->>'track', 'all');
  class_filter text := coalesce(safe_filters->>'classId', 'all');
  status_filter text := coalesce(safe_filters->>'status', 'needs_action');
  skill_filter text := coalesce(safe_filters->>'skill', 'all');
  show_tests boolean := coalesce((safe_filters->>'showTests')::boolean, false);
  page_size constant integer := 15;
  requested_page integer := greatest(1, coalesce(
    case when (safe_filters->>'page') ~ '^\d+$' then (safe_filters->>'page')::integer else 1 end,
    1
  ));
begin
  if teacher is null then raise exception 'Teacher sign-in required' using errcode = '42501'; end if;
  return (
  with pupils as materialized (
    select s.id, s.name, coalesce(s.is_test_student,s.is_demo_account,false) as test,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null),'{}') as class_ids,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null),'{}') as class_names
    from public.students s left join public.class_members m on m.student_id = s.id
    left join public.classes c on c.id = m.class_id and not c.is_archived
    where s.teacher_id = teacher group by s.id
  ),
  raw(skill, source, student_id, track, stamp, state, title, meta) as (
    select 'exam', s.id, s.student_id, coalesce(a.track,'toeic'), s.submitted_at,
      case when s.status = 'needs_redo' then 'waiting_student_redo'
        when s.status = 'reviewed' or s.teacher_reviewed_at is not null or s.teacher_feedback ~ '\S'
          or reviewed ? ('exam:' || s.id) then 'reviewed_completed'
        when conflicts ? a.id::text or exists (
          select from public.submission_answers sa join public.questions q on q.id = sa.question_id
          where sa.submission_id = s.id and q.assignment_id = s.assignment_id
            and q.question_format = 'short_answer' and sa.text_answer ~ '\S'
            and (jsonb_typeof(q.accepted_answers) is distinct from 'array' or q.accepted_answers = '[]'::jsonb)
        ) then 'needs_manual_grading' else 'needs_homework_review' end,
      a.title, jsonb_build_object('examSubmissionId',s.id,'examRawStatus',s.status,'reviewModule','exam',
        'examSummary',jsonb_build_object('id',s.id,'assignment_id',s.assignment_id,'student_id',s.student_id,
          'status',s.status,'score_scale_type',s.score_scale_type,'scaled_score',s.scaled_score,
          'score_correct',s.score_correct,'score_total',s.score_total,'tab_switch_count',coalesce(s.tab_switch_count,0),
          'teacher_reviewed_at',s.teacher_reviewed_at,'teacher_feedback',left(s.teacher_feedback,101),
          'redo_note',left(s.redo_note,101)))
    from public.submissions s
    join pupils p on p.id = s.student_id
    join public.assignments a on a.id = s.assignment_id
    union all
    select 'reading', r.id, r.student_id, 'general', coalesce(r.submitted_at,r.updated_at), audit.state,
      concat(b.title,' · ',sec.title), jsonb_build_object('readingBookId',b.id,'readingBookTitle',b.title,
        'sectionId',sec.id,'firstUngradedActivityId',audit.first_missing,'partial',audit.partial,
        'reviewModule','reading','scoreLabel',concat(coalesce(r.auto_score,0),'/',coalesce(r.auto_total,0),' trắc nghiệm'))
    from public.reading_submissions r
    join pupils p on p.id = r.student_id
    join public.reading_sections sec on sec.id=r.section_id
    join public.reading_books b on b.id=sec.book_id
    cross join lateral teacher_queue.reading_state(r, reviewed ? ('reading:'||r.id)) audit
    union all
    select 'writing', w.id, w.student_id, t.track, coalesce(w.draft2_submitted_at,w.draft1_submitted_at,w.updated_at),
      case when w.workflow_status = 'needs_redo' then 'waiting_student_redo'
        when w.workflow_status = 'submitted_pending' or
          (coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null and w.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('writingSubmissionId',w.id,'words',coalesce(w.draft2_word_count,w.draft1_word_count),
        'band',case when jsonb_typeof(w.criteria_scores)='object' then w.criteria_scores->'overall_band' else null end,
        'risk',case when jsonb_typeof(w.draft1_telemetry)='object' then w.draft1_telemetry->>'ai_risk_level' else null end)
    from public.writing_submissions w
    join pupils p on p.id = w.student_id
    join public.writing_tasks t on t.id=w.task_id
    where w.workflow_status <> 'not_started' or coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null
      or w.draft1_word_count > 0 or w.draft1_text ~ '\S'
    union all
    select 'structure_clinic', s.id, s.student_id, t.track, coalesce(s.submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or (s.submitted_at is not null and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      concat(t.target_structure,' (',t.title,')'), jsonb_build_object('clinicSubmissionId',s.id,
        'scoreLabel',concat(case when jsonb_typeof(s.student_sentences)='array' then jsonb_array_length(s.student_sentences) else 0 end,' câu tự viết · Chặng 2-3: ',coalesce(s.guided_score_correct,0),'/',coalesce(s.guided_score_total,0)),
        'sentence',case when jsonb_typeof(s.student_sentences)='array' then left(s.student_sentences->0->>'sentence',105) else null end,
        'paste',case when jsonb_typeof(s.anti_cheat_telemetry)='object' then s.anti_cheat_telemetry->'blocked_paste_count' else null end)
    from public.structure_clinic_submissions s
    join pupils p on p.id = s.student_id
    join public.structure_clinics t on t.id=s.clinic_id
    where s.workflow_status <> 'not_started' or s.submitted_at is not null
      or (jsonb_typeof(s.student_sentences)='array' and s.student_sentences->0 is not null)
    union all
    select 'speaking', s.id, s.student_id, t.track, coalesce(s.latest_submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or
          ((s.latest_submitted_at is not null or (jsonb_typeof(s.attempts)='array' and s.attempts->0 is not null)) and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('speakingSubmissionId',s.id,
        'band',case when jsonb_typeof(s.rubric_scores)='object' then s.rubric_scores->'overall_band' else null end,
        'match',case when jsonb_typeof(s.rubric_scores)='object' then s.rubric_scores->'shadowing_match_pct' else null end,
        'feedback',left(s.teacher_overall_feedback,100))
    from public.speaking_submissions s
    join pupils p on p.id = s.student_id
    join public.speaking_tasks t on t.id=s.task_id
    where s.workflow_status <> 'not_started' or s.latest_submitted_at is not null
      or (jsonb_typeof(s.attempts)='array' and s.attempts->0 is not null)
    union all
    select 'listening_redo', coalesce(s.id,t.id), t.student_id, coalesce(t.track,'toeic'),
      coalesce(s.submitted_at,s.updated_at,t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when s.teacher_reviewed_at is not null or reviewed ? ('listening_redo:'||coalesce(s.id,t.id))
          or reviewed ? ('listening_redo:'||t.id) then 'reviewed_completed' else 'needs_homework_review' end,
      t.title, jsonb_build_object('taskId',t.id,'reviewModule','listening_redo',
        'scoreLabel',concat(coalesce(s.completed_count,0),'/',coalesce(s.total_count, case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end),' câu'))
    from public.listening_redo_tasks t
    join pupils p on p.id = t.student_id
    left join public.listening_redo_submissions s
      on s.redo_task_id=t.id and s.student_id=t.student_id
    union all
    select 'error_redo', t.id, t.student_id, coalesce(t.track,'toeic'), coalesce(t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when t.teacher_reviewed_at is not null or reviewed ? ('error_redo:'||t.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      t.title, jsonb_build_object('reviewModule','error_redo','scoreLabel',case when t.workflow_status='completed'
        then concat('Làm lại chọn lọc · Đúng ',coalesce(t.score_correct,0),'/',coalesce(nullif(t.score_total,0), case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end),' câu')
        else concat('Đang chờ HS làm (',case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end,' câu)') end)
    from public.error_redo_tasks t
    join pupils p on p.id = t.student_id
    union all
    select 'speed_reading', s.id, s.student_id, coalesce(t.track,'general'), s.created_at,
      case when s.teacher_reviewed_at is not null or reviewed ? ('speed_reading:'||s.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      coalesce(t.title,'Bài Đọc nhanh'),jsonb_build_object('reviewModule','speed_reading',
        'scoreLabel',concat(coalesce(s.wpm_score::text,'—'),' WPM · ',coalesce(s.comprehension_pct,0),'% hiểu'),
        'warningLabel',case when s.is_suspicious_wpm then 'WPM >600 nghi đọc lướt' end)
    from public.speed_reading_attempts s
    join pupils p on p.id = s.student_id
    left join public.speed_reading_tasks t on t.id=s.task_id
    union all
    select 'video_worksheet', v.submission_id, v.student_id, 'general', v.submitted_at,
      case when v.reviewed_at is not null or v.confirmed_at is not null or v.has_feedback
        or reviewed ? ('video_worksheet:' || v.submission_id) then 'reviewed_completed'
        else 'needs_manual_grading' end,
      concat('Video · ', v.title),
      jsonb_build_object(
        'videoAssignmentId', v.assignment_id,
        'scoreLabel', concat(v.answer_count, ' câu trả lời')
      )
    from teacher_queue.video_worksheet_rows(teacher) v
    join pupils p on p.id = v.student_id
  ),
  queue as materialized (
    select r.*, p.name, p.test, p.class_names, p.class_ids, skill || '-' || source as id,
      (class_filter = 'all' or class_filter = any(p.class_ids))
        and (track_filter in ('all','speed_reading') or track in ('general',track_filter)) as in_scope,
      state in ('needs_manual_grading','needs_homework_review') as pending,
      case state when 'needs_manual_grading' then 1 when 'needs_homework_review' then 2
        when 'waiting_student_redo' then 3 else 4 end as priority
    from raw r join pupils p on p.id = r.student_id where state is not null
  ),
  real_pending as (select * from queue where pending and not test),
  issues as (select student_id from public.question_issue_reports where status='open'),
  groups_by_student as (
    select student_id, name, class_names, count(*) as n,
      jsonb_agg(id order by priority, stamp desc, id) as ids
    from real_pending group by student_id, name, class_names
  ),
  totals as (
    select student_id, count(*) as n from (
      select student_id from real_pending union all
      select i.student_id from issues i join pupils p on p.id=i.student_id where not p.test
    ) all_items group by student_id
  ),
  visible as (
    select * from queue where in_scope and (show_tests or not test)
  ),
  student_scope as materialized (
    select v.*, receipt.id as receipt_id, coalesce(receipt.unseen,false) as unseen
    from visible v left join lateral (
      select f.id, f.seen_at is null as unseen
      from public.student_feedback_notifications f
      where f.student_id=v.student_id
        and (f.module_type=v.skill or (v.skill='reading' and f.module_type='extensive_reading'))
        and (f.source_id=v.source::text or (v.skill='reading' and f.section_key=v.meta->>'sectionId')
          or (v.skill='structure_clinic' and f.section_key=v.source::text))
      order by f.sent_at desc, f.id limit 1
    ) receipt on true
    where nullif(safe_filters->>'studentId', '') is null or v.student_id::text = safe_filters->>'studentId'
  ),
  badges as (
    select coalesce(skill,'all') as skill, count(*) as total, count(*) filter (where pending) as pending,
      coalesce(bool_or(priority=1),false) as manual
    from student_scope group by grouping sets ((skill),())
  ),
  scoped as (
    select * from student_scope where (skill_filter='all' or skill=skill_filter)
      and (not coalesce((safe_filters->>'unseen')::boolean,false) or unseen)
  ),
  digest as (
    select student_id, name, test, sum(n) as total, jsonb_object_agg(skill,n) as skills
    from (select student_id, name, test, skill, count(*) as n from scoped
      where pending group by student_id,name,test,skill) d
    group by student_id,name,test
  ),
  filtered as (
    select id, skill, priority, stamp, pending from scoped
    where status_filter='all' or state=status_filter or (status_filter='needs_action' and pending)
  ),
  page as (
    select * from filtered order by priority, stamp desc, id
    limit page_size offset least(requested_page-1,
      greatest(0,((select count(*) from filtered)-1)/page_size))*page_size
  ),
  candidates as (
    (select * from filtered where skill='exam' and pending order by priority,stamp desc,id limit 2)
    union all
    (select * from filtered where skill='reading' and priority=1 order by stamp desc,id limit 2)
  ),
  details as (select id from page union select id from candidates),
  cards as (
    select q.id,
      (case
        when d.id is not null then q.meta
        else q.meta - 'examSummary' - 'feedback' - 'sentence'
      end) || jsonb_build_object(
        'id',q.id,'rawSubmissionId',q.source,'skill',q.skill,'reviewState',q.state,'track',q.track,
        'studentId',q.student_id,'studentName',q.name,'isDemoStudent',q.test,'isTestStudent',q.test,
        'classNames',q.class_names,'classIds',q.class_ids,'submittedAt',q.stamp,'title',q.title
      ) || case
        when d.id is null then '{}'::jsonb
        when q.skill='reading' then jsonb_build_object('readingSubmission',
          (select to_jsonb(r) from public.reading_submissions r where r.id=q.source limit 1))
        when q.skill='error_redo' then jsonb_build_object('errorRedoRecord',
          (select to_jsonb(t) from public.error_redo_tasks t where t.id=q.source limit 1))
        when q.skill='listening_redo' then jsonb_build_object('listeningRedoRecord', jsonb_build_object(
          'task',(select to_jsonb(t) from public.listening_redo_tasks t where t.id=(q.meta->>'taskId')::uuid limit 1),
          'submission',(select to_jsonb(s) from public.listening_redo_submissions s
            where s.id=q.source and s.redo_task_id=(q.meta->>'taskId')::uuid limit 1)))
        else '{}'::jsonb end as item
    from queue q left join details d on q.id=d.id
    where d.id is not null or (q.pending and not q.test)
  )
  select jsonb_build_object(
    'receipts',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f where f.id in
      (select s.receipt_id from student_scope s join details d using(id))),'[]'::jsonb),
    'followups',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f join pupils p on p.id=f.student_id
      where f.student_reaction='has_question' and f.teacher_seen_followup_at is null),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(item) from cards),'[]'::jsonb),
    'pageIds',coalesce((select jsonb_agg(id order by priority,stamp desc,id) from page),'[]'::jsonb),
    'nextIds',coalesce((select jsonb_agg(id order by priority,stamp desc,id) from candidates),'[]'::jsonb),
    'globalPending',(select count(*) from real_pending),
    'globalTotal',(select count(*) from real_pending)+(select count(*) from issues),
    'globalReading',(select count(*) from real_pending where skill='reading'),
    'byStudent',coalesce((select jsonb_object_agg(student_id,n) from totals),'{}'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'classLabel',array_to_string(class_names,', '),'pendingCount',n,'ids',ids) order by n desc,name,student_id)
      from groups_by_student),'[]'::jsonb),
    'hiddenTests',(select count(*) from queue where in_scope and test),
    'outside',(select count(*) from queue where not in_scope and pending and (show_tests or not test)),
    'sampleNames',array(select distinct name from queue where not in_scope and pending
      and (show_tests or not test) order by name limit 3),
    'hasStudent',exists(select from visible where student_id::text = nullif(safe_filters->>'studentId', '')),
    'badges',coalesce((select jsonb_object_agg(skill,jsonb_build_object('total',total,'pending',pending,'hasManual',manual)) from badges),'{}'::jsonb),
    'unseenCount',(select count(*) from student_scope where unseen),
    'digest',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'isTestStudent',test,'skills',skills) order by total desc,name,student_id) from digest),'[]'::jsonb),
    'counts',(select jsonb_build_object('all', count(*),'needs_action', count(*) filter(where pending),
      'needs_manual_grading', count(*) filter(where priority=1),
      'needs_homework_review', count(*) filter(where priority=2),
      'waiting_student_redo', count(*) filter(where priority=3),
      'reviewed_completed', count(*) filter(where priority=4)) from scoped)
  ));
end;
$$;

revoke all on function public.teacher_grading_queue(jsonb) from public, anon;
grant execute on function public.teacher_grading_queue(jsonb) to authenticated;

notify pgrst, 'reload schema';
