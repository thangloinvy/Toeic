-- ============================================================================
-- Migration 057: Nhạc sàn Audition 3D do Giáo viên gửi cho Học sinh
-- Idempotent 100% · Chuẩn zero-trust RLS · Bucket Storage "audition-audio"
-- ============================================================================

-- 1) Bảng lưu danh sách bài nhạc Audition 3D của giáo viên
create table if not exists public.audition_songs (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  artist text not null default '',
  vibe text not null default 'Nhạc giáo viên gửi',
  audio_url text not null,
  storage_path text,
  bpm integer not null default 110 check (bpm >= 60 and bpm <= 200),
  accent_hex text not null default '#ec4899',
  secondary_hex text not null default '#22d3ee',
  target_student_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_audition_songs_teacher_active
  on public.audition_songs(teacher_id, is_active, created_at desc);

alter table public.audition_songs enable row level security;

revoke all on table public.audition_songs from anon, public;
grant select, insert, update, delete on table public.audition_songs to authenticated;

drop policy if exists "Teachers manage own audition songs" on public.audition_songs;
create policy "Teachers manage own audition songs"
  on public.audition_songs
  for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 2) Bucket Supabase Storage "audition-audio" (Public đọc audio, Authenticated upload theo thư mục teacher_id)
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'audition-audio',
      'audition-audio',
      true,
      20971520,
      array[
        'audio/mpeg',
        'audio/mp3',
        'audio/mp4',
        'audio/x-m4a',
        'audio/aac',
        'audio/ogg',
        'audio/wav',
        'audio/webm'
      ]
    )
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists "Public read audition-audio" on storage.objects;
    create policy "Public read audition-audio"
      on storage.objects for select
      using (bucket_id = 'audition-audio');

    drop policy if exists "Authenticated upload own audition-audio" on storage.objects;
    create policy "Authenticated upload own audition-audio"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'audition-audio'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Authenticated update own audition-audio" on storage.objects;
    create policy "Authenticated update own audition-audio"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'audition-audio'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'audition-audio'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Authenticated delete own audition-audio" on storage.objects;
    create policy "Authenticated delete own audition-audio"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'audition-audio'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
exception
  when others then
    raise notice 'Bỏ qua tạo Storage bucket/policy audition-audio tự động: %', sqlerrm;
end $$;

-- 3) RPC học sinh lấy danh sách bài nhạc đang mở từ chính giáo viên của mình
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
