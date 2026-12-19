-- ============================================================================
-- Migration 070: Bổ sung game_type 'word_scramble' cho trò chơi Word Scramble
-- Idempotent 100% | Giữ nguyên cấu trúc cột bảng & chữ ký RPC.
-- ============================================================================

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.vocab_game_sessions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%game_type%'
  loop
    execute format('alter table public.vocab_game_sessions drop constraint if exists %I;', v_con.conname);
  end loop;
end $$;

alter table public.vocab_game_sessions
  add constraint vocab_game_sessions_game_type_check
  check (game_type in ('word_search', 'match', 'gravity', 'audition', 'word_scramble'));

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
  if p_game_type not in ('word_search', 'match', 'gravity', 'audition', 'word_scramble') then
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

notify pgrst, 'reload schema';
