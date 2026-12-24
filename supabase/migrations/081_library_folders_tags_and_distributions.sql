-- 081_library_folders_tags_and_distributions.sql
-- Unified Content Library ("Kho bài gốc") vs Delivery Waves ("Lượt giao bài"),
-- folder assignment for worksheets/reading books, and structured tags.
-- Idempotent & backwards-compatible: keeps all existing student portals working unchanged.

-- 1. Extend assignments with structured tags & template link
alter table public.assignments
  add column if not exists tags text[] not null default '{}'::text[];

alter table public.assignments
  add column if not exists is_template boolean not null default false;

alter table public.assignments
  add column if not exists source_template_id uuid null
  references public.assignments(id) on delete set null;

create index if not exists idx_assignments_source_template_id
  on public.assignments(source_template_id);

create index if not exists idx_assignments_tags_gin
  on public.assignments using gin (tags);

-- 2. Extend reading_books (both Phiếu bài tập & Đọc mở rộng) with folder_id & tags
alter table public.reading_books
  add column if not exists folder_id uuid null
  references public.assignment_folders(id) on delete set null;

alter table public.reading_books
  add column if not exists tags text[] not null default '{}'::text[];

create index if not exists idx_reading_books_folder_id
  on public.reading_books(folder_id);

create index if not exists idx_reading_books_tags_gin
  on public.reading_books using gin (tags);

-- 3. Create content_distributions ("Lượt giao bài") decoupled from master content
create table if not exists public.content_distributions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_kind text not null check (source_kind in ('assignment', 'worksheet', 'reading_book', 'video_worksheet')),
  source_id uuid not null,
  target_class_ids uuid[] not null default '{}'::uuid[],
  assigned_student_ids uuid[] not null default '{}'::uuid[],
  label text not null default '',
  due_at timestamptz null,
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  notes text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_content_distributions_teacher_source
  on public.content_distributions(teacher_id, source_kind, source_id);

create index if not exists idx_content_distributions_teacher_status
  on public.content_distributions(teacher_id, status);

create index if not exists idx_content_distributions_due_at
  on public.content_distributions(due_at);

alter table public.content_distributions enable row level security;

drop policy if exists "Teacher manages own content distributions" on public.content_distributions;
create policy "Teacher manages own content distributions"
  on public.content_distributions
  for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- Keep updated_at current on updates
create or replace function public.touch_content_distributions_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_content_distributions_updated_at on public.content_distributions;
create trigger trg_content_distributions_updated_at
  before update on public.content_distributions
  for each row execute function public.touch_content_distributions_updated_at();

notify pgrst, 'reload schema';
