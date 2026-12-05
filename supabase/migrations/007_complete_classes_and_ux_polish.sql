-- =============================================================================
-- Migration 007: Self-Healing Classes, Bulk Student Management & UX Polish
-- 100% NON-DESTRUCTIVE, IDEMPOTENT & STAGE-AGNOSTIC
-- Tự động tạo/vá bảng classes, class_members, cột mở rộng & RPC dù thiếu bước trước.
-- =============================================================================

-- 1. Quyền Schema & Sequences
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- 2. Bảng public.classes (tạo nếu thiếu + bổ sung các cột mới an toàn)
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  primary_track text not null default 'toeic'
    check (primary_track in ('toeic', 'ielts', 'thptqg', 'communication', 'general')),
  supported_tracks text[] not null default array['toeic']::text[],
  color text not null default 'indigo',
  is_archived boolean not null default false,
  schedule_note text,
  default_target_label text,
  created_at timestamptz not null default now()
);

alter table public.classes
  add column if not exists description text,
  add column if not exists primary_track text not null default 'toeic',
  add column if not exists supported_tracks text[] not null default array['toeic']::text[],
  add column if not exists color text not null default 'indigo',
  add column if not exists is_archived boolean not null default false,
  add column if not exists schedule_note text,
  add column if not exists default_target_label text;

alter table public.classes
  alter column teacher_id set default auth.uid();

create index if not exists idx_classes_teacher_id on public.classes(teacher_id);

-- 3. Bảng public.class_members (tạo nếu thiếu + unique constraint)
create table if not exists public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (class_id, student_id)
);

create index if not exists idx_class_members_class_id on public.class_members(class_id);
create index if not exists idx_class_members_student_id on public.class_members(student_id);

-- 4. Bổ sung cột mở rộng trên public.students & public.assignments nếu chưa có
alter table public.students
  add column if not exists active_tracks text[] not null default array['toeic']::text[],
  add column if not exists track_targets jsonb not null default '{}'::jsonb,
  add column if not exists is_demo_account boolean not null default false;

alter table public.assignments
  add column if not exists track text not null default 'toeic',
  add column if not exists module_type text not null default 'standard_exam',
  add column if not exists target_class_ids jsonb not null default '[]'::jsonb,
  add column if not exists assigned_student_ids jsonb not null default '[]'::jsonb,
  add column if not exists due_at timestamptz;

-- 5. Cấp GRANT & DEFAULT auth.uid() cho mọi bảng hiện hữu
do $$
declare
  v_table text;
  v_tables text[] := array[
    'students',
    'score_checkpoints',
    'assignment_folders',
    'assignments',
    'questions',
    'submissions',
    'submission_answers',
    'error_bank',
    'vocab_cards',
    'vocab_library',
    'vocab_game_sessions',
    'reading_books',
    'reading_sections',
    'reading_activities',
    'reading_submissions',
    'classes',
    'class_members',
    'speed_reading_tasks',
    'speed_reading_attempts',
    'writing_error_tags',
    'writing_comment_bank',
    'writing_tasks',
    'writing_submissions',
    'speaking_tasks',
    'speaking_submissions'
  ];
begin
  foreach v_table in array v_tables
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format(
        'grant select, insert, update, delete on table public.%I to authenticated, service_role',
        v_table
      );
      if exists (
        select 1
        from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = v_table
          and c.column_name = 'teacher_id'
      ) then
        execute format(
          'alter table public.%I alter column teacher_id set default auth.uid()',
          v_table
        );
      end if;
    end if;
  end loop;
end $$;

-- 6. RLS chuẩn cho public.classes & public.class_members (chỉ dùng auth.uid(), không chạm auth.users)
alter table public.classes enable row level security;
drop policy if exists classes_teacher_all on public.classes;
drop policy if exists "Teacher manages own classes" on public.classes;
create policy classes_teacher_all
  on public.classes for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

alter table public.class_members enable row level security;
drop policy if exists class_members_teacher_all on public.class_members;
drop policy if exists "Teacher manages own class_members" on public.class_members;
create policy class_members_teacher_all
  on public.class_members for all
  to authenticated
  using (
    exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = auth.uid()
    )
  );

-- 7. Bảo đảm RPC học sinh & giáo viên giữ SECURITY DEFINER + search_path + GRANT EXECUTE
do $$
declare
  v_sig text;
  v_public_rpcs text[] := array[
    'public.login_student_hub(text)',
    'public.start_student_exam(text, text)',
    'public.submit_student_exam(text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb)',
    'public.get_student_speed_reading_hub(text)',
    'public.submit_speed_reading_attempt(text, uuid, text, integer, numeric, integer, integer, integer, integer, numeric, integer)',
    'public.get_student_writing_hub(text)',
    'public.get_student_writing_task_detail(text, uuid)',
    'public.submit_student_writing_draft1(text, uuid, text, integer, jsonb, jsonb)',
    'public.submit_student_writing_rewrite(text, uuid, text, integer, jsonb, jsonb)',
    'public.get_student_speaking_hub(text)',
    'public.get_student_speaking_task_detail(text, uuid)',
    'public.submit_student_speaking_link(text, uuid, text, text, numeric, text, text)'
  ];
  v_teacher_rpcs text[] := array[
    'public.start_teacher_preview(text)',
    'public.get_teacher_speed_reading_preview(uuid)',
    'public.get_teacher_writing_hub_preview(uuid)',
    'public.get_teacher_speaking_hub_preview(uuid)',
    'public.seed_default_writing_error_tags(uuid)',
    'public.reset_demo_student_history(uuid)'
  ];
begin
  foreach v_sig in array v_public_rpcs
  loop
    if to_regprocedure(v_sig) is not null then
      execute format('alter function %s security definer set search_path = public', v_sig);
      execute format('grant execute on function %s to anon, authenticated, service_role', v_sig);
    end if;
  end loop;

  foreach v_sig in array v_teacher_rpcs
  loop
    if to_regprocedure(v_sig) is not null then
      execute format('alter function %s security definer set search_path = public', v_sig);
      execute format('grant execute on function %s to authenticated, service_role', v_sig);
    end if;
  end loop;
end $$;

-- 8. Làm mới PostgREST schema cache
notify pgrst, 'reload schema';
