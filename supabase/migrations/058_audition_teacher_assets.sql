-- ============================================================================
-- Migration 058: Nhân vật 3D (.vrm/.glb) & Điệu nhảy MoCap (.vrma/.fbx) Audition 3D
-- Chỉ Giáo viên được tải lên & quản lý; Học sinh nhận đồ cơ bản hoặc đồ Shop đã mở khóa
-- Idempotent 100% · Chuẩn zero-trust RLS · Buckets: "audition-models", "audition-animations"
-- ============================================================================

-- 1) Bảng lưu nhân vật / trang phục Audition 3D của giáo viên
create table if not exists public.audition_avatars (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  subtitle text not null default '',
  model_url text not null,
  storage_path text,
  theme_color text not null default '#22d3ee',
  tier text not null default 'basic' check (tier in ('basic', 'shop_premium')),
  price_coins integer not null default 0 check (price_coins >= 0),
  unlocked_student_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_audition_avatars_teacher_active
  on public.audition_avatars(teacher_id, is_active, created_at desc);

alter table public.audition_avatars enable row level security;

revoke all on table public.audition_avatars from anon, public;
grant select, insert, update, delete on table public.audition_avatars to authenticated;

drop policy if exists "Teachers manage own audition avatars" on public.audition_avatars;
create policy "Teachers manage own audition avatars"
  on public.audition_avatars
  for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 2) Bảng lưu điệu nhảy MoCap (.vrma / .fbx) Audition 3D của giáo viên
create table if not exists public.audition_dance_clips (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  slot text not null check (slot in ('idle', 'groove', 'great', 'perfect', 'fever', 'miss')),
  clip_url text not null,
  storage_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_audition_dance_clips_teacher_active
  on public.audition_dance_clips(teacher_id, is_active, created_at desc);

alter table public.audition_dance_clips enable row level security;

revoke all on table public.audition_dance_clips from anon, public;
grant select, insert, update, delete on table public.audition_dance_clips to authenticated;

drop policy if exists "Teachers manage own audition dance clips" on public.audition_dance_clips;
create policy "Teachers manage own audition dance clips"
  on public.audition_dance_clips
  for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 3) Storage buckets "audition-models" (25 MB) và "audition-animations" (15 MB)
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'audition-models',
      'audition-models',
      true,
      26214400,
      null
    )
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'audition-animations',
      'audition-animations',
      true,
      15728640,
      null
    )
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists "Public read audition-models" on storage.objects;
    create policy "Public read audition-models"
      on storage.objects for select
      using (bucket_id = 'audition-models');

    drop policy if exists "Authenticated upload own audition-models" on storage.objects;
    create policy "Authenticated upload own audition-models"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'audition-models'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Authenticated update own audition-models" on storage.objects;
    create policy "Authenticated update own audition-models"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'audition-models'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'audition-models'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Authenticated delete own audition-models" on storage.objects;
    create policy "Authenticated delete own audition-models"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'audition-models'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Public read audition-animations" on storage.objects;
    create policy "Public read audition-animations"
      on storage.objects for select
      using (bucket_id = 'audition-animations');

    drop policy if exists "Authenticated upload own audition-animations" on storage.objects;
    create policy "Authenticated upload own audition-animations"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'audition-animations'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Authenticated update own audition-animations" on storage.objects;
    create policy "Authenticated update own audition-animations"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'audition-animations'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'audition-animations'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Authenticated delete own audition-animations" on storage.objects;
    create policy "Authenticated delete own audition-animations"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'audition-animations'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
exception
  when others then
    raise notice 'Bỏ qua tạo Storage bucket/policy audition-models & audition-animations tự động: %', sqlerrm;
end $$;

-- 4) RPC học sinh lấy danh sách nhân vật (ẩn URL đồ VIP chưa mua) & điệu nhảy của giáo viên
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_student_audition_assets'
  loop
    execute format('drop function if exists public.get_student_audition_assets(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.get_student_audition_assets(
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
  v_avatars jsonb;
  v_dance_clips jsonb;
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
    return jsonb_build_object(
      'avatars', '[]'::jsonb,
      'dance_clips', '[]'::jsonb
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', av.id,
        'name', av.name,
        'subtitle', av.subtitle,
        'model_url', case
          when av.tier = 'basic' or v_student_id = any(av.unlocked_student_ids) then av.model_url
          else null
        end,
        'theme_color', av.theme_color,
        'tier', av.tier,
        'price_coins', av.price_coins,
        'is_unlocked', (av.tier = 'basic' or v_student_id = any(av.unlocked_student_ids)),
        'created_at', av.created_at
      )
      order by av.created_at desc
    ),
    '[]'::jsonb
  )
  into v_avatars
  from public.audition_avatars av
  where av.teacher_id = v_teacher_id
    and av.is_active = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', dc.id,
        'title', dc.title,
        'slot', dc.slot,
        'clip_url', dc.clip_url,
        'created_at', dc.created_at
      )
      order by dc.created_at desc
    ),
    '[]'::jsonb
  )
  into v_dance_clips
  from public.audition_dance_clips dc
  where dc.teacher_id = v_teacher_id
    and dc.is_active = true;

  return jsonb_build_object(
    'avatars', v_avatars,
    'dance_clips', v_dance_clips
  );
end;
$$;

revoke all on function public.get_student_audition_assets(text) from public;
grant execute on function public.get_student_audition_assets(text) to anon, authenticated;

notify pgrst, 'reload schema';
