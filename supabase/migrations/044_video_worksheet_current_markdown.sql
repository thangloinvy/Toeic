-- Read the current published display without changing a learner's pinned
-- attempt or receipt. The revision-only response avoids retransmitting images.
create or replace function public.video_worksheet_student_current_markdown(
  p_assignment_id uuid, p_expected_student_id uuid, p_seen_revision integer default null
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $body$
declare
  student uuid := public.current_student_id();
  result jsonb;
begin
  if student is null or student is distinct from p_expected_student_id then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS' using errcode='42501';
  end if;
  select jsonb_build_object(
    'assignment_id', a.id, 'class_id', a.class_id, 'revision', coalesce(r.revision,1),
    'content', case when p_seen_revision is distinct from coalesce(r.revision,1) then
      jsonb_build_object(
        'instructions',coalesce(r.instructions,a.instructions),
        'numbered_revision',coalesce(r.instructions<>a.instructions,false),
        'teacher_guidance',coalesce(r.teacher_guidance,''))
    end
  )
  into result
  from public.students s
  join public.class_members cm on cm.student_id=s.id
  join public.classes c on c.id=cm.class_id and c.teacher_id=s.teacher_id and not c.is_archived
  join public.video_response_assignments a on a.class_id=c.id and a.teacher_id=c.teacher_id and a.status='published'
  left join lateral (
    select rr.revision,rr.instructions,rr.teacher_guidance from video_worksheet_internal.revisions rr
    where rr.assignment_id=a.id order by rr.revision desc limit 1
  ) r on true
  where s.id=student and a.id=p_assignment_id;

  if result is null then raise exception 'Bài video này không khả dụng.' using errcode='42501'; end if;
  return result;
end;
$body$;
revoke all on function public.video_worksheet_student_current_markdown(uuid,uuid,integer)
from public,anon,authenticated;
grant execute on function public.video_worksheet_student_current_markdown(uuid,uuid,integer)
to anon,authenticated;

NOTIFY pgrst, 'reload schema';
