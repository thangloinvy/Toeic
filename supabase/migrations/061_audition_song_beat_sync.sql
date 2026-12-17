-- ============================================================================
-- Migration 061: Đồng bộ nhịp nhạc Audition 3D (offset beat 1 + điểm nghe thử)
-- Idempotent 100% · Không đổi chữ ký RPC (vẫn get_student_audition_songs(text))
-- ============================================================================

-- 1) Cột mới trên audition_songs
alter table public.audition_songs
  add column if not exists first_beat_offset_ms integer not null default 0;

alter table public.audition_songs
  add column if not exists preview_start_sec numeric(7,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'audition_songs_first_beat_offset_ms_check'
      and conrelid = 'public.audition_songs'::regclass
  ) then
    alter table public.audition_songs
      add constraint audition_songs_first_beat_offset_ms_check
      check (first_beat_offset_ms >= 0 and first_beat_offset_ms <= 120000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'audition_songs_preview_start_sec_check'
      and conrelid = 'public.audition_songs'::regclass
  ) then
    alter table public.audition_songs
      add constraint audition_songs_preview_start_sec_check
      check (preview_start_sec >= 0 and preview_start_sec <= 3600);
  end if;
end $$;

-- 1b) BPM thập phân (vd 120.47): làm tròn số nguyên khiến lưới nhịp trôi ~0.3 phách sau 1 phút
alter table public.audition_songs
  alter column bpm type numeric(6,2) using bpm::numeric(6,2);

-- 2) RPC học sinh: trả thêm first_beat_offset_ms + preview_start_sec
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

notify pgrst, 'reload schema';
