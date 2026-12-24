-- 082_unified_worksheet_distributions.sql
-- Unifies Phiếu bài tập ("content_kind = 'worksheet'") and multi-wave delivery
-- ("content_distributions") so ONE master worksheet can be assigned to ANY number
-- of classes/students with independent deadlines, schedules, exclusions & access.
-- Idempotent & backwards-compatible with all legacy Reading & Worksheet records.

-- 1. Distinguish library worksheets stored in reading_books without forcing a class upfront
alter table public.reading_books
  add column if not exists content_kind text null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'reading_books_content_kind_check'
  ) then
    alter table public.reading_books
      add constraint reading_books_content_kind_check
      check (content_kind is null or content_kind in ('reading_book', 'worksheet'));
  end if;
end $$;

update public.reading_books
set content_kind = 'worksheet'
where worksheet_class_id is not null and content_kind is null;

create index if not exists idx_reading_books_content_kind
  on public.reading_books(content_kind);

-- 2. Extend content_distributions with schedule (publish_at) & per-student exclusions
alter table public.content_distributions
  add column if not exists publish_at timestamptz null;

alter table public.content_distributions
  add column if not exists excluded_student_ids uuid[] not null default '{}'::uuid[];

create index if not exists idx_content_distributions_publish_at
  on public.content_distributions(publish_at);

create index if not exists idx_content_distributions_source_active
  on public.content_distributions(source_id, status)
  where status = 'published';

-- 3. Authoritative single-source-of-truth access check for student portals:
-- Allows access via legacy class scope OR via any active, published, non-excluded
-- content_distributions wave belonging to the same teacher.
create or replace function public.is_student_assigned_via_distribution(
  p_teacher_uuid uuid,
  p_source_id uuid,
  p_student_uuid uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.content_distributions d
    where d.source_id = p_source_id
      and d.source_kind in ('worksheet', 'reading_book')
      and d.teacher_id = p_teacher_uuid
      and d.status = 'published'
      and (d.publish_at is null or d.publish_at <= now())
      and not (p_student_uuid = any(coalesce(d.excluded_student_ids, '{}'::uuid[])))
      and (
        p_student_uuid = any(coalesce(d.assigned_student_ids, '{}'::uuid[]))
        or exists (
          select 1
          from public.class_members cm
          join public.classes c on c.id = cm.class_id
          where c.teacher_id = p_teacher_uuid
            and not c.is_archived
            and cm.student_id = p_student_uuid
            and cm.class_id = any(coalesce(d.target_class_ids, '{}'::uuid[]))
        )
      )
  );
$$;

revoke all on function public.is_student_assigned_via_distribution(uuid, uuid, uuid) from public;
grant execute on function public.is_student_assigned_via_distribution(uuid, uuid, uuid) to anon, authenticated, service_role;

-- Update worksheet_internal.assigned_to_student so BOTH legacy direct class scope
-- AND multi-wave content_distributions grant real database access immediately.
create or replace function worksheet_internal.assigned_to_student(
  class_uuid uuid, teacher_uuid uuid, assigned jsonb, student_uuid uuid
)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select (
    coalesce(jsonb_typeof(assigned) = 'array' and assigned ? student_uuid::text, false)
    and exists (
      select 1 from public.classes c
      join public.class_members cm on cm.class_id = c.id
      join public.students st on st.id = cm.student_id and st.teacher_id = c.teacher_id
      where c.id = class_uuid and c.teacher_id = teacher_uuid and not c.is_archived
        and st.id = student_uuid
    )
  )
$$;

create or replace function worksheet_internal.can_access_reading_book(
  p_book_id uuid,
  p_class_uuid uuid,
  p_teacher_uuid uuid,
  p_assigned jsonb,
  p_student_uuid uuid
)
returns boolean
language sql
stable
set search_path = pg_catalog, public, pg_temp
as $$
  select
    case
      when public.is_student_assigned_via_distribution(p_teacher_uuid, p_book_id, p_student_uuid) then true
      when p_class_uuid is not null then worksheet_internal.assigned_to_student(p_class_uuid, p_teacher_uuid, p_assigned, p_student_uuid)
      else (
        coalesce(jsonb_typeof(p_assigned), '') <> 'array'
        or jsonb_array_length(p_assigned) = 0
        or p_assigned ? p_student_uuid::text
      )
    end
$$;

revoke all on function worksheet_internal.can_access_reading_book(uuid, uuid, uuid, jsonb, uuid) from public, anon, authenticated;

-- 4. Guard reading_books content_kind so library worksheets never leak into reading shelf
notify pgrst, 'reload schema';
