-- =============================================================================
-- Migration 022: RLS Phase 1 — Server-Verified Student Session Tokens,
-- Auto-Revoke on PIN Change, Shared Vocab RPC & Hide public.students from anon
-- 100% IDEMPOTENT & NON-DESTRUCTIVE
-- =============================================================================

-- 1. Bảo đảm pgcrypto khả dụng trên schema extensions (chuẩn Supabase Cloud)
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- 2. Bảng public.student_sessions (lưu SHA-256 token_hash, TTL 90 ngày)
-- -----------------------------------------------------------------------------
create table if not exists public.student_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  revoked_at timestamptz null
);

alter table public.student_sessions
  add column if not exists student_id uuid references public.students(id) on delete cascade,
  add column if not exists token_hash text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists last_seen_at timestamptz not null default now(),
  add column if not exists expires_at timestamptz not null default (now() + interval '90 days'),
  add column if not exists revoked_at timestamptz null;

create index if not exists idx_student_sessions_active_token
  on public.student_sessions (token_hash, student_id, expires_at)
  where revoked_at is null;

create index if not exists idx_student_sessions_student_active
  on public.student_sessions (student_id)
  where revoked_at is null;

alter table public.student_sessions enable row level security;

revoke all on table public.student_sessions from public, anon;
grant select, update, delete on table public.student_sessions to authenticated, service_role;

drop policy if exists "student_sessions_teacher_manage" on public.student_sessions;
create policy "student_sessions_teacher_manage"
  on public.student_sessions
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.students st
      where st.id = student_sessions.student_id
        and st.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.students st
      where st.id = student_sessions.student_id
        and st.teacher_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Auto-Revoke Trigger khi Giáo viên đổi hoặc cập nhật students.pin_code
-- -----------------------------------------------------------------------------
create or replace function public.fn_trg_revoke_student_sessions_on_pin_change()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if old.pin_code is distinct from new.pin_code then
    update public.student_sessions
    set revoked_at = now()
    where student_id = new.id
      and revoked_at is null;
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.students') is not null then
    drop trigger if exists trg_revoke_student_sessions_on_pin_change on public.students;
    create trigger trg_revoke_student_sessions_on_pin_change
      after update of pin_code on public.students
      for each row
      execute function public.fn_trg_revoke_student_sessions_on_pin_change();
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Hàm public.current_student_id() THUẦN STABLE (0 lệnh ghi) & Session Helpers
-- -----------------------------------------------------------------------------
create or replace function public.current_student_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_headers_raw text;
  v_headers jsonb;
  v_raw_token text;
  v_token_hash text;
  v_student_id uuid;
begin
  v_headers_raw := nullif(current_setting('request.headers', true), '');
  if v_headers_raw is null then
    return null;
  end if;

  begin
    v_headers := v_headers_raw::jsonb;
  exception when others then
    return null;
  end;

  v_raw_token := nullif(trim(coalesce(v_headers->>'x-student-token', '')), '');
  if v_raw_token is null or length(v_raw_token) < 32 then
    return null;
  end if;

  v_token_hash := encode(digest(convert_to(v_raw_token, 'UTF8'), 'sha256'), 'hex');

  select ss.student_id
  into v_student_id
  from public.student_sessions ss
  where ss.token_hash = v_token_hash
    and ss.revoked_at is null
    and ss.expires_at > now()
  limit 1;

  return v_student_id;
end;
$$;

grant execute on function public.current_student_id() to anon, authenticated, service_role;

create or replace function public.resolve_authorized_student_id(
  p_student_id uuid default null,
  p_pin text default null
)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_tok_student_id uuid;
  v_clean_pin text;
  v_pin_student_id uuid;
begin
  -- 1. Giáo viên đang đăng nhập Supabase Auth (xem thử hoặc thao tác hộ HS của mình)
  if auth.uid() is not null and p_student_id is not null then
    if exists (
      select 1
      from public.students st
      where st.id = p_student_id
        and st.teacher_id = auth.uid()
    ) then
      return p_student_id;
    end if;
  end if;

  -- 2. Phiên học sinh xác thực qua header x-student-token
  v_tok_student_id := public.current_student_id();
  if v_tok_student_id is not null then
    if p_student_id is null or p_student_id = v_tok_student_id then
      return v_tok_student_id;
    end if;
  end if;

  -- 3. Fallback chuyển tiếp bằng PIN nếu thiết bị chưa kịp nâng cấp token
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  if v_clean_pin is not null then
    select st.id
    into v_pin_student_id
    from public.students st
    where trim(upper(st.pin_code)) = trim(upper(v_clean_pin))
      and (p_student_id is null or st.id = p_student_id)
    order by st.created_at asc
    limit 1;

    return v_pin_student_id;
  end if;

  return null;
end;
$$;

grant execute on function public.resolve_authorized_student_id(uuid, text) to anon, authenticated, service_role;

-- Internal helper (VOLATILE): gia hạn trượt 90 ngày hoặc phát hành token mới
create or replace function public.issue_or_refresh_student_session(
  p_student_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_headers_raw text;
  v_headers jsonb;
  v_existing_raw_token text;
  v_existing_hash text;
  v_existing_id uuid;
  v_new_raw_token text;
  v_new_hash text;
  v_expires_at timestamptz;
begin
  if p_student_id is null then
    raise exception 'Missing student_id for session issuance';
  end if;

  -- Dọn session hết hạn hoặc đã thu hồi quá 7 ngày của học sinh này
  delete from public.student_sessions
  where student_id = p_student_id
    and (
      expires_at <= now()
      or (revoked_at is not null and revoked_at < now() - interval '7 days')
    );

  -- Kiểm tra xem request hiện tại có đang gửi kèm token hợp lệ của chính học sinh này không
  v_headers_raw := nullif(current_setting('request.headers', true), '');
  if v_headers_raw is not null then
    begin
      v_headers := v_headers_raw::jsonb;
      v_existing_raw_token := nullif(trim(coalesce(v_headers->>'x-student-token', '')), '');
    exception when others then
      v_existing_raw_token := null;
    end;
  end if;

  if v_existing_raw_token is not null and length(v_existing_raw_token) >= 32 then
    v_existing_hash := encode(digest(convert_to(v_existing_raw_token, 'UTF8'), 'sha256'), 'hex');
    select ss.id
    into v_existing_id
    from public.student_sessions ss
    where ss.token_hash = v_existing_hash
      and ss.student_id = p_student_id
      and ss.revoked_at is null
      and ss.expires_at > now()
    limit 1;

    if v_existing_id is not null then
      update public.student_sessions
      set last_seen_at = now(),
          expires_at = now() + interval '90 days'
      where id = v_existing_id
      returning expires_at into v_expires_at;

      return jsonb_build_object(
        'session_token', v_existing_raw_token,
        'session_expires_at', v_expires_at
      );
    end if;
  end if;

  -- Phát hành token mới (64 ký tự hex ngẫu nhiên)
  v_new_raw_token := encode(gen_random_bytes(32), 'hex');
  v_new_hash := encode(digest(convert_to(v_new_raw_token, 'UTF8'), 'sha256'), 'hex');
  v_expires_at := now() + interval '90 days';

  insert into public.student_sessions (
    student_id,
    token_hash,
    created_at,
    last_seen_at,
    expires_at
  )
  values (
    p_student_id,
    v_new_hash,
    now(),
    now(),
    v_expires_at
  );

  return jsonb_build_object(
    'session_token', v_new_raw_token,
    'session_expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.issue_or_refresh_student_session(uuid) from public, anon, authenticated;
grant execute on function public.issue_or_refresh_student_session(uuid) to service_role;

create or replace function public.revoke_current_student_session()
returns boolean
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_headers_raw text;
  v_headers jsonb;
  v_raw_token text;
  v_token_hash text;
begin
  v_headers_raw := nullif(current_setting('request.headers', true), '');
  if v_headers_raw is null then
    return false;
  end if;

  begin
    v_headers := v_headers_raw::jsonb;
  exception when others then
    return false;
  end;

  v_raw_token := nullif(trim(coalesce(v_headers->>'x-student-token', '')), '');
  if v_raw_token is null or length(v_raw_token) < 32 then
    return false;
  end if;

  v_token_hash := encode(digest(convert_to(v_raw_token, 'UTF8'), 'sha256'), 'hex');

  update public.student_sessions
  set revoked_at = now()
  where token_hash = v_token_hash
    and revoked_at is null;

  return found;
end;
$$;

grant execute on function public.revoke_current_student_session() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. RPC verify_student_pin & Nâng cấp 3 RPC Đăng nhập (VOLATILE)
-- -----------------------------------------------------------------------------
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
  v_assign record;
  v_student record;
  v_sess jsonb;
begin
  v_clean_pin := trim(coalesce(p_pin, ''));
  if v_clean_pin = '' then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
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
    raise exception 'INVALID_STUDENT_PIN: Mã PIN học sinh không chính xác hoặc đã được thay đổi.';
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

grant execute on function public.verify_student_pin(text, uuid, text) to anon, authenticated, service_role;

-- Cập nhật login_student_hub: giữ nguyên strict isolation & payload, cấp/gia hạn session_token
create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student record;
  v_sess jsonb;
  v_classes jsonb;
  v_assignments jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
  v_game_sessions jsonb;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'INVALID_STUDENT_PIN: Mã PIN không chính xác. Vui lòng kiểm tra lại.';
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);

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
        a.student_id = v_student.id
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
      'is_demo_account', coalesce(v_student.is_demo_account, false)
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

grant execute on function public.login_student_hub(text) to anon, authenticated, service_role;

-- Cập nhật start_student_exam: tách rõ lỗi sai PIN vs chưa giao bài, ẩn đáp án, cấp/gia hạn session_token
create or replace function public.start_student_exam(p_code text, p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_assign record;
  v_assign_json jsonb;
  v_pin_student record;
  v_student record;
  v_sess jsonb;
  v_questions jsonb;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy mã bài tập "%".', p_code;
  end if;

  if coalesce(v_assign.status, 'published') <> 'published' then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  if p_pin is null or trim(p_pin) = '' then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN 4 số.';
  end if;

  -- Kiểm tra PIN thuộc giáo viên sở hữu bài tập
  select s.* into v_pin_student
  from public.students s
  where s.teacher_id = v_assign.teacher_id
    and trim(upper(s.pin_code)) = trim(upper(p_pin))
  order by s.created_at asc
  limit 1;

  if v_pin_student is null then
    raise exception 'INVALID_STUDENT_PIN: Mã PIN 4 số không chính xác.';
  end if;

  -- Kiểm tra học sinh nằm trong danh sách được giao (hoặc đã có bài nộp)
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
      or exists (
        select 1 from public.submissions s2
        where s2.assignment_id = v_assign.id and s2.student_id = s.id
      )
    )
  order by s.created_at asc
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
      'show_result_immediately', v_assign.show_result_immediately,
      'max_audio_replays', v_assign.max_audio_replays,
      'pre_read_seconds', v_assign.pre_read_seconds,
      'listening_mask_mode', coalesce(v_assign_json->>'listening_mask_mode', 'exam_standard'),
      'allow_student_toggle_mask', coalesce((v_assign_json->>'allow_student_toggle_mask')::boolean, true)
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'questions', v_questions
  );
end;
$$;

grant execute on function public.start_student_exam(text, text) to anon, authenticated, service_role;

-- Cập nhật get_student_vocab_deck: cấp/gia hạn session_token
create or replace function public.get_student_vocab_deck(p_pin text, p_student_id uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student record;
  v_sess jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  if p_student_id is not null then
    select * into v_student
    from public.students
    where id = p_student_id and trim(upper(pin_code)) = trim(upper(p_pin))
    limit 1;
  else
    select * into v_student
    from public.students
    where trim(upper(pin_code)) = trim(upper(p_pin))
    order by created_at asc
    limit 1;
  end if;

  if v_student is null then
    raise exception 'INVALID_STUDENT_PIN: Mã PIN 4 số không chính xác.';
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
      'teacher_id', v_student.teacher_id
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'cards', v_cards,
    'pending_cards', v_pending_cards
  );
end;
$$;

grant execute on function public.get_student_vocab_deck(text, uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. RPC student_add_shared_vocab_word (thay thế query trực tiếp vào students)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.vocab_library') is not null then
    alter table public.vocab_library
      add column if not exists is_shared boolean not null default true,
      add column if not exists created_by_student_id uuid references public.students(id) on delete set null,
      add column if not exists contributor_name text;
  end if;

  if to_regclass('public.vocab_cards') is not null then
    alter table public.vocab_cards
      add column if not exists is_shared boolean not null default true,
      add column if not exists created_by_student_id uuid references public.students(id) on delete set null,
      add column if not exists contributor_name text;
  end if;
end $$;

create or replace function public.student_add_shared_vocab_word(
  p_pin text default null,
  p_student_id uuid default null,
  p_word text default '',
  p_part_of_speech text default '',
  p_toeic_meaning text default '',
  p_common_trap_meaning text default '',
  p_example_sentence text default '',
  p_media_url text default null,
  p_media_type text default null,
  p_source_label text default null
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
  v_clean_meaning text;
  v_norm text;
  v_source_tag text;
  v_media_url text;
  v_media_type text;
  v_lib record;
  v_existing_card record;
  v_saved_card public.vocab_cards;
  v_created_lib_id uuid;
  v_now timestamptz := now();
begin
  v_clean_word := trim(coalesce(p_word, ''));
  v_clean_meaning := trim(coalesce(p_toeic_meaning, ''));
  v_norm := lower(v_clean_word);

  if v_norm = '' or v_clean_meaning = '' then
    raise exception 'Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(p_student_id, p_pin);
  if v_auth_student_id is null then
    raise exception 'INVALID_STUDENT_PIN: Không tìm thấy phiên học sinh hợp lệ để lưu từ vựng chung.';
  end if;

  select s.* into v_student
  from public.students s
  where s.id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'INVALID_STUDENT_PIN: Tài khoản học sinh không tồn tại.';
  end if;

  v_source_tag := coalesce(nullif(trim(coalesce(p_source_label, '')), ''), 'HS ' || v_student.name || ' đóng góp');
  v_media_url := nullif(trim(coalesce(p_media_url, '')), '');
  v_media_type := case
    when v_media_url is null then null
    when p_media_type in ('image', 'gif', 'video') then p_media_type
    else 'image'
  end;

  select * into v_lib
  from public.vocab_library
  where word_normalized = v_norm
  limit 1;

  select * into v_existing_card
  from public.vocab_cards
  where student_id = v_student.id
    and lower(trim(word)) = v_norm
  limit 1;

  -- Trường hợp từ đã có trong Kho chung hoặc đã được duyệt của học sinh
  if v_lib is not null or (v_existing_card is not null and coalesce(v_existing_card.status, 'approved') = 'approved') then
    if v_existing_card is not null then
      update public.vocab_cards
      set
        library_id = coalesce(v_lib.id, library_id),
        status = 'approved',
        next_review_at = date_trunc('day', v_now)
      where id = v_existing_card.id
      returning * into v_saved_card;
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
        is_shared,
        created_by_student_id,
        contributor_name,
        next_review_at,
        mastery_level
      )
      values (
        v_student.teacher_id,
        v_student.id,
        v_lib.id,
        coalesce(v_lib.word, v_clean_word),
        coalesce(nullif(trim(coalesce(v_lib.part_of_speech, '')), ''), trim(coalesce(p_part_of_speech, ''))),
        coalesce(nullif(trim(coalesce(v_lib.common_trap_meaning, '')), ''), trim(coalesce(p_common_trap_meaning, ''))),
        coalesce(nullif(trim(coalesce(v_lib.toeic_meaning, '')), ''), v_clean_meaning),
        coalesce(nullif(trim(coalesce(v_lib.example_sentence, '')), ''), trim(coalesce(p_example_sentence, ''))),
        coalesce(v_lib.media_url, v_media_url),
        coalesce(v_lib.media_type, v_media_type),
        v_source_tag,
        'recent',
        'approved',
        'student',
        true,
        coalesce(v_lib.created_by_student_id, v_student.id),
        coalesce(v_lib.contributor_name, v_student.name),
        date_trunc('day', v_now),
        1
      )
      returning * into v_saved_card;
    end if;

    return jsonb_build_object(
      'outcome', 'already_shared',
      'matched_library', true,
      'message', format('Từ ''%s'' đã có sẵn trong Danh sách chung — Đã đưa ngay vào lượt ôn hôm nay của em!', v_saved_card.word),
      'card', to_jsonb(v_saved_card)
    );
  end if;

  -- Trường hợp từ mới hoàn toàn: ghi vào vocab_library & vocab_cards
  insert into public.vocab_library (
    word,
    part_of_speech,
    toeic_meaning,
    common_trap_meaning,
    example_sentence,
    media_url,
    media_type,
    is_shared,
    created_by_student_id,
    contributor_name,
    tags,
    created_at,
    updated_at
  )
  values (
    v_clean_word,
    nullif(trim(coalesce(p_part_of_speech, '')), ''),
    v_clean_meaning,
    nullif(trim(coalesce(p_common_trap_meaning, '')), ''),
    nullif(trim(coalesce(p_example_sentence, '')), ''),
    v_media_url,
    v_media_type,
    true,
    v_student.id,
    v_student.name,
    jsonb_build_array(v_source_tag),
    v_now,
    v_now
  )
  on conflict (word_normalized) do update
    set updated_at = excluded.updated_at
  returning id into v_created_lib_id;

  if v_existing_card is not null then
    update public.vocab_cards
    set
      library_id = coalesce(v_created_lib_id, library_id),
      word = v_clean_word,
      part_of_speech = trim(coalesce(p_part_of_speech, '')),
      common_trap_meaning = trim(coalesce(p_common_trap_meaning, '')),
      toeic_meaning = v_clean_meaning,
      example_sentence = trim(coalesce(p_example_sentence, '')),
      media_url = coalesce(v_media_url, media_url),
      media_type = coalesce(v_media_type, media_type),
      source_label = v_source_tag,
      status = 'approved',
      requested_by = 'student',
      is_shared = true,
      created_by_student_id = v_student.id,
      contributor_name = v_student.name,
      next_review_at = date_trunc('day', v_now)
    where id = v_existing_card.id
    returning * into v_saved_card;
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
      is_shared,
      created_by_student_id,
      contributor_name,
      next_review_at,
      mastery_level
    )
    values (
      v_student.teacher_id,
      v_student.id,
      v_created_lib_id,
      v_clean_word,
      trim(coalesce(p_part_of_speech, '')),
      trim(coalesce(p_common_trap_meaning, '')),
      v_clean_meaning,
      trim(coalesce(p_example_sentence, '')),
      v_media_url,
      v_media_type,
      v_source_tag,
      'recent',
      'approved',
      'student',
      true,
      v_student.id,
      v_student.name,
      date_trunc('day', v_now),
      1
    )
    returning * into v_saved_card;
  end if;

  -- Đồng bộ sang các học sinh khác của cùng giáo viên chưa có từ này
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
    is_shared,
    created_by_student_id,
    contributor_name,
    next_review_at,
    mastery_level
  )
  select
    v_student.teacher_id,
    peer.id,
    v_created_lib_id,
    v_clean_word,
    trim(coalesce(p_part_of_speech, '')),
    trim(coalesce(p_common_trap_meaning, '')),
    v_clean_meaning,
    trim(coalesce(p_example_sentence, '')),
    v_media_url,
    v_media_type,
    v_source_tag,
    'recent',
    'approved',
    'student',
    true,
    v_student.id,
    v_student.name,
    date_trunc('day', v_now),
    1
  from public.students peer
  where peer.teacher_id = v_student.teacher_id
    and peer.id <> v_student.id
    and not exists (
      select 1
      from public.vocab_cards existing_peer
      where existing_peer.student_id = peer.id
        and lower(trim(existing_peer.word)) = v_norm
    );

  return jsonb_build_object(
    'outcome', 'added_shared',
    'matched_library', false,
    'message', format('Đã lưu ''%s'' trực tiếp vào Kho từ vựng chung! Em có thể ôn tập ngay không cần chờ duyệt.', v_clean_word),
    'card', to_jsonb(v_saved_card)
  );
end;
$$;

grant execute on function public.student_add_shared_vocab_word(text, uuid, text, text, text, text, text, text, text, text)
  to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Khóa hoàn toàn bảng public.students khỏi role anon & public (ẩn PIN 100%)
-- -----------------------------------------------------------------------------
do $$
declare
  v_pol record;
begin
  if to_regclass('public.students') is not null then
    execute 'alter table public.students enable row level security';

    -- Gỡ mọi policy cũ trên public.students có áp dụng cho anon hoặc public
    for v_pol in
      select policyname
      from pg_policies
      where schemaname = 'public'
        and tablename = 'students'
        and (
          roles && array['anon', 'public']::name[]
          or policyname = 'student_pin_select_students'
        )
    loop
      execute format('drop policy if exists %I on public.students', v_pol.policyname);
    end loop;

    execute 'revoke all on table public.students from public, anon';
    execute 'grant select, insert, update, delete on table public.students to authenticated, service_role';

    execute 'drop policy if exists "Teacher manages own students" on public.students';
    execute 'create policy "Teacher manages own students" on public.students for all to authenticated using (teacher_id = auth.uid()) with check (teacher_id = auth.uid())';
  end if;
end $$;

notify pgrst, 'reload schema';
