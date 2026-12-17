-- ============================================================================
-- Migration 066: Audition 3D Full-Song Lifecycle, play_end_sec & Word Analytics
-- Idempotent 100% · Zero-trust RLS · SET search_path = public, extensions
-- ============================================================================

-- 1) Điểm kết thúc bài hát (tùy chọn) cho giáo viên trên audition_songs
alter table public.audition_songs
  add column if not exists play_end_sec numeric(7,2) default null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'audition_songs_play_end_sec_check'
      and conrelid = 'public.audition_songs'::regclass
  ) then
    alter table public.audition_songs
      add constraint audition_songs_play_end_sec_check
      check (play_end_sec is null or (play_end_sec >= 30 and play_end_sec <= 3600));
  end if;
end $$;

-- Cập nhật RPC get_student_audition_songs trả thêm play_end_sec
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_student_audition_songs'
  loop
    execute format('drop function if exists public.get_student_audition_songs(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.get_student_audition_songs(
  p_pin text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_teacher_id uuid;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select s.teacher_id
  into v_teacher_id
  from public.students s
  where s.id = v_student_id
  limit 1;

  if v_teacher_id is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', sg.id,
          'title', sg.title,
          'artist', sg.artist,
          'vibe', sg.vibe,
          'audio_url', sg.audio_url,
          'bpm', sg.bpm,
          'first_beat_offset_ms', sg.first_beat_offset_ms,
          'preview_start_sec', sg.preview_start_sec,
          'play_end_sec', sg.play_end_sec,
          'accent_hex', sg.accent_hex,
          'secondary_hex', sg.secondary_hex,
          'created_at', sg.created_at
        )
        order by sg.created_at desc
      )
      from public.audition_songs sg
      where sg.teacher_id = v_teacher_id
        and sg.is_active = true
        and (
          coalesce(array_length(sg.target_student_ids, 1), 0) = 0
          or v_student_id = any(sg.target_student_ids)
        )
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.get_student_audition_songs(text) from public;
grant execute on function public.get_student_audition_songs(text) to anon, authenticated;

-- 2) Bổ sung cờ hoàn thành + tóm tắt trận đấu cho vocab_game_sessions
alter table public.vocab_game_sessions
  add column if not exists is_completed boolean not null default true;

alter table public.vocab_game_sessions
  add column if not exists audition_summary jsonb default null;

create index if not exists idx_vocab_game_sessions_student_game_played
  on public.vocab_game_sessions(student_id, game_type, played_at desc);

-- 3) Bảng lưu lịch sử chi tiết từng từ trong mỗi ván Audition 3D
create table if not exists public.audition_word_attempts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  session_id uuid not null references public.vocab_game_sessions(id) on delete cascade,
  word text not null,
  word_key text not null,
  attempts_count integer not null default 1,
  perfect_count integer not null default 0,
  great_count integer not null default 0,
  cool_count integer not null default 0,
  bad_count integer not null default 0,
  miss_count integer not null default 0,
  wrong_key_count integer not null default 0,
  wrong_keys text[] not null default '{}'::text[],
  avg_timing_offset_ms integer,
  chunk_kinds text[] not null default '{}'::text[],
  chunk_errors jsonb not null default '{}'::jsonb,
  mastery_bucket text not null default 'weak',
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'audition_word_attempts_mastery_bucket_check'
      and conrelid = 'public.audition_word_attempts'::regclass
  ) then
    alter table public.audition_word_attempts
      add constraint audition_word_attempts_mastery_bucket_check
      check (mastery_bucket in ('mastered', 'weak', 'urgent'));
  end if;
end $$;

create index if not exists idx_audition_word_attempts_student_word
  on public.audition_word_attempts(student_id, word_key, created_at desc);

create index if not exists idx_audition_word_attempts_teacher_student
  on public.audition_word_attempts(teacher_id, student_id, created_at desc);

create index if not exists idx_audition_word_attempts_session
  on public.audition_word_attempts(session_id);

alter table public.audition_word_attempts enable row level security;

revoke all on table public.audition_word_attempts from anon, public;
grant select, delete on table public.audition_word_attempts to authenticated;

drop policy if exists "Teachers read own student audition word attempts" on public.audition_word_attempts;
create policy "Teachers read own student audition word attempts"
  on public.audition_word_attempts
  for select
  to authenticated
  using (teacher_id = auth.uid());

drop policy if exists "Teachers delete own student audition word attempts" on public.audition_word_attempts;
create policy "Teachers delete own student audition word attempts"
  on public.audition_word_attempts
  for delete
  to authenticated
  using (teacher_id = auth.uid());

-- 4) RPC lưu ván Audition kèm phân tích từng từ & cụm chữ
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'save_audition_session_analytics'
  loop
    execute format('drop function if exists public.save_audition_session_analytics(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.save_audition_session_analytics(
  p_pin text,
  p_score integer,
  p_duration_seconds integer,
  p_accuracy numeric default null,
  p_missed_words jsonb default '[]'::jsonb,
  p_is_completed boolean default true,
  p_summary jsonb default null,
  p_word_results jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_teacher_id uuid;
  v_session public.vocab_game_sessions;
  v_item jsonb;
  v_word text;
  v_word_key text;
  v_bucket text;
  v_wrong_keys text[];
  v_chunk_kinds text[];
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select s.teacher_id
  into v_teacher_id
  from public.students s
  where s.id = v_student_id
  limit 1;

  if v_teacher_id is null then
    raise exception 'Không tìm thấy học sinh hợp lệ.';
  end if;

  insert into public.vocab_game_sessions (
    student_id,
    game_type,
    score,
    duration_seconds,
    accuracy,
    missed_words,
    is_completed,
    audition_summary
  )
  values (
    v_student_id,
    'audition',
    greatest(0, coalesce(p_score, 0)),
    greatest(0, coalesce(p_duration_seconds, 0)),
    p_accuracy,
    coalesce(p_missed_words, '[]'::jsonb),
    coalesce(p_is_completed, true),
    p_summary
  )
  returning * into v_session;

  if jsonb_typeof(coalesce(p_word_results, '[]'::jsonb)) = 'array' then
    for v_item in
      select value from jsonb_array_elements(coalesce(p_word_results, '[]'::jsonb))
    loop
      v_word := trim(coalesce(v_item->>'word', ''));
      if v_word = '' then
        continue;
      end if;
      v_word_key := lower(v_word);
      v_bucket := coalesce(v_item->>'mastery_bucket', 'weak');
      if v_bucket not in ('mastered', 'weak', 'urgent') then
        v_bucket := 'weak';
      end if;

      v_wrong_keys := coalesce(
        array(
          select left(trim(elem), 4)
          from jsonb_array_elements_text(coalesce(v_item->'wrong_keys', '[]'::jsonb)) as elem
          where trim(elem) <> ''
          limit 24
        ),
        '{}'::text[]
      );

      v_chunk_kinds := coalesce(
        array(
          select trim(elem)
          from jsonb_array_elements_text(coalesce(v_item->'chunk_kinds', '[]'::jsonb)) as elem
          where trim(elem) in ('prefix', 'root', 'suffix', 'syllable', 'word')
        ),
        '{}'::text[]
      );

      insert into public.audition_word_attempts (
        teacher_id,
        student_id,
        session_id,
        word,
        word_key,
        attempts_count,
        perfect_count,
        great_count,
        cool_count,
        bad_count,
        miss_count,
        wrong_key_count,
        wrong_keys,
        avg_timing_offset_ms,
        chunk_kinds,
        chunk_errors,
        mastery_bucket
      )
      values (
        v_teacher_id,
        v_student_id,
        v_session.id,
        v_word,
        v_word_key,
        greatest(1, coalesce((v_item->>'attempts_count')::integer, 1)),
        greatest(0, coalesce((v_item->>'perfect_count')::integer, 0)),
        greatest(0, coalesce((v_item->>'great_count')::integer, 0)),
        greatest(0, coalesce((v_item->>'cool_count')::integer, 0)),
        greatest(0, coalesce((v_item->>'bad_count')::integer, 0)),
        greatest(0, coalesce((v_item->>'miss_count')::integer, 0)),
        greatest(0, coalesce((v_item->>'wrong_key_count')::integer, 0)),
        v_wrong_keys,
        case
          when (v_item->>'avg_timing_offset_ms') is null or trim(v_item->>'avg_timing_offset_ms') = '' then null
          else greatest(-15000, least(15000, (v_item->>'avg_timing_offset_ms')::integer))
        end,
        v_chunk_kinds,
        case
          when jsonb_typeof(coalesce(v_item->'chunk_errors', '{}'::jsonb)) = 'object'
            then coalesce(v_item->'chunk_errors', '{}'::jsonb)
          else '{}'::jsonb
        end,
        v_bucket
      );
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_session.id,
    'student_id', v_session.student_id,
    'game_type', v_session.game_type,
    'score', v_session.score,
    'duration_seconds', v_session.duration_seconds,
    'accuracy', v_session.accuracy,
    'missed_words', coalesce(v_session.missed_words, '[]'::jsonb),
    'is_completed', v_session.is_completed,
    'audition_summary', v_session.audition_summary,
    'played_at', v_session.played_at
  );
end;
$$;

revoke all on function public.save_audition_session_analytics(text, integer, integer, numeric, jsonb, boolean, jsonb, jsonb) from public;
grant execute on function public.save_audition_session_analytics(text, integer, integer, numeric, jsonb, boolean, jsonb, jsonb) to anon, authenticated, service_role;

-- 5) RPC lấy lịch sử Audition & thống kê từng từ của học sinh (phục vụ chọn từ thông minh + so sánh giữa các ván)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_student_audition_history'
  loop
    execute format('drop function if exists public.get_student_audition_history(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.get_student_audition_history(
  p_pin text default null,
  p_limit integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_limit integer := greatest(1, least(50, coalesce(p_limit, 20)));
  v_sessions jsonb;
  v_word_stats jsonb;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'student_id', g.student_id,
        'game_type', g.game_type,
        'score', g.score,
        'duration_seconds', g.duration_seconds,
        'accuracy', g.accuracy,
        'missed_words', coalesce(g.missed_words, '[]'::jsonb),
        'is_completed', coalesce(g.is_completed, true),
        'audition_summary', g.audition_summary,
        'played_at', g.played_at
      )
      order by g.played_at desc
    ),
    '[]'::jsonb
  )
  into v_sessions
  from (
    select *
    from public.vocab_game_sessions vgs
    where vgs.student_id = v_student_id
      and vgs.game_type = 'audition'
    order by vgs.played_at desc
    limit v_limit
  ) g;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'word_key', agg.word_key,
        'word', agg.word,
        'total_attempts', agg.total_attempts,
        'clean_hits', agg.clean_hits,
        'miss_count', agg.miss_count,
        'bad_count', agg.bad_count,
        'wrong_key_count', agg.wrong_key_count,
        'avg_timing_offset_ms', agg.avg_timing_offset_ms,
        'last_bucket', agg.last_bucket,
        'last_played_at', agg.last_played_at
      )
      order by (agg.miss_count * 3 + agg.bad_count * 2 + agg.wrong_key_count) desc, agg.last_played_at desc
    ),
    '[]'::jsonb
  )
  into v_word_stats
  from (
    select
      awa.word_key,
      (array_agg(awa.word order by awa.created_at desc))[1] as word,
      sum(awa.attempts_count)::integer as total_attempts,
      sum(awa.perfect_count + awa.great_count + awa.cool_count)::integer as clean_hits,
      sum(awa.miss_count)::integer as miss_count,
      sum(awa.bad_count)::integer as bad_count,
      sum(awa.wrong_key_count)::integer as wrong_key_count,
      round(avg(awa.avg_timing_offset_ms))::integer as avg_timing_offset_ms,
      (array_agg(awa.mastery_bucket order by awa.created_at desc))[1] as last_bucket,
      max(awa.created_at) as last_played_at
    from public.audition_word_attempts awa
    where awa.student_id = v_student_id
    group by awa.word_key
  ) agg;

  return jsonb_build_object(
    'sessions', v_sessions,
    'word_stats', v_word_stats
  );
end;
$$;

revoke all on function public.get_student_audition_history(text, integer) from public;
grant execute on function public.get_student_audition_history(text, integer) to anon, authenticated;

-- 6) RPC cho Giáo viên xem thống kê sâu Audition 3D theo học sinh hoặc toàn lớp
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_teacher_student_audition_analytics'
  loop
    execute format('drop function if exists public.get_teacher_student_audition_analytics(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.get_teacher_student_audition_analytics(
  p_student_id uuid default null,
  p_limit integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_teacher_id uuid := auth.uid();
  v_limit integer := greatest(1, least(60, coalesce(p_limit, 30)));
  v_sessions jsonb;
  v_weak_words jsonb;
  v_chunk_stats jsonb;
begin
  if v_teacher_id is null then
    raise exception 'Yêu cầu đăng nhập Giáo viên.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', row_s.id,
        'student_id', row_s.student_id,
        'student_name', row_s.student_name,
        'score', row_s.score,
        'duration_seconds', row_s.duration_seconds,
        'accuracy', row_s.accuracy,
        'missed_words', coalesce(row_s.missed_words, '[]'::jsonb),
        'is_completed', coalesce(row_s.is_completed, true),
        'audition_summary', row_s.audition_summary,
        'played_at', row_s.played_at
      )
      order by row_s.played_at desc
    ),
    '[]'::jsonb
  )
  into v_sessions
  from (
    select
      vgs.*,
      s.name as student_name
    from public.vocab_game_sessions vgs
    join public.students s on s.id = vgs.student_id
    where s.teacher_id = v_teacher_id
      and vgs.game_type = 'audition'
      and (p_student_id is null or vgs.student_id = p_student_id)
    order by vgs.played_at desc
    limit v_limit
  ) row_s;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'student_id', w.student_id,
        'student_name', w.student_name,
        'word_key', w.word_key,
        'word', w.word,
        'total_attempts', w.total_attempts,
        'clean_hits', w.clean_hits,
        'miss_count', w.miss_count,
        'bad_count', w.bad_count,
        'wrong_key_count', w.wrong_key_count,
        'wrong_keys', w.wrong_keys,
        'avg_timing_offset_ms', w.avg_timing_offset_ms,
        'last_bucket', w.last_bucket,
        'last_played_at', w.last_played_at
      )
      order by (w.miss_count * 4 + w.bad_count * 2 + w.wrong_key_count) desc, w.last_played_at desc
    ),
    '[]'::jsonb
  )
  into v_weak_words
  from (
    select
      awa.student_id,
      s.name as student_name,
      awa.word_key,
      (array_agg(awa.word order by awa.created_at desc))[1] as word,
      sum(awa.attempts_count)::integer as total_attempts,
      sum(awa.perfect_count + awa.great_count + awa.cool_count)::integer as clean_hits,
      sum(awa.miss_count)::integer as miss_count,
      sum(awa.bad_count)::integer as bad_count,
      sum(awa.wrong_key_count)::integer as wrong_key_count,
      coalesce(
        (
          select array_agg(distinct wk)
          from public.audition_word_attempts awa2,
               unnest(awa2.wrong_keys) as wk
          where awa2.teacher_id = v_teacher_id
            and awa2.student_id = awa.student_id
            and awa2.word_key = awa.word_key
            and wk is not null
            and wk <> ''
        ),
        '{}'::text[]
      ) as wrong_keys,
      round(avg(awa.avg_timing_offset_ms))::integer as avg_timing_offset_ms,
      (array_agg(awa.mastery_bucket order by awa.created_at desc))[1] as last_bucket,
      max(awa.created_at) as last_played_at
    from public.audition_word_attempts awa
    join public.students s on s.id = awa.student_id
    where awa.teacher_id = v_teacher_id
      and (p_student_id is null or awa.student_id = p_student_id)
    group by awa.student_id, s.name, awa.word_key
    order by (sum(awa.miss_count) * 4 + sum(awa.bad_count) * 2 + sum(awa.wrong_key_count)) desc, max(awa.created_at) desc
    limit 40
  ) w;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'kind', c.kind,
        'attempts', c.attempts,
        'errors', c.errors
      )
      order by c.errors desc, c.attempts desc
    ),
    '[]'::jsonb
  )
  into v_chunk_stats
  from (
    select
      kv.key as kind,
      sum(greatest(0, coalesce((kv.value->>'attempts')::integer, 0)))::integer as attempts,
      sum(greatest(0, coalesce((kv.value->>'errors')::integer, 0)))::integer as errors
    from public.audition_word_attempts awa,
         jsonb_each(coalesce(awa.chunk_errors, '{}'::jsonb)) as kv(key, value)
    where awa.teacher_id = v_teacher_id
      and (p_student_id is null or awa.student_id = p_student_id)
      and kv.key in ('prefix', 'root', 'suffix', 'syllable', 'word')
    group by kv.key
  ) c;

  return jsonb_build_object(
    'sessions', v_sessions,
    'weak_words', v_weak_words,
    'chunk_stats', v_chunk_stats
  );
end;
$$;

revoke all on function public.get_teacher_student_audition_analytics(uuid, integer) from public, anon;
grant execute on function public.get_teacher_student_audition_analytics(uuid, integer) to authenticated;

notify pgrst, 'reload schema';
