-- Visibility is a reversible display overlay. Never renumber or rewrite historical answers.
alter table video_worksheet_internal.revisions
  add column hidden_answer_indexes integer[] not null default '{}'::integer[];
alter table public.video_response_submissions
  add column display_revision integer,
  add column hidden_answer_indexes integer[] not null default '{}'::integer[],
  add constraint video_response_display_revision_positive check (display_revision is null or display_revision>=1);

create or replace function video_worksheet_internal.revision_detail(a public.video_response_assignments, wanted integer)
returns jsonb language plpgsql stable set search_path=pg_catalog,pg_temp as $body$
declare
  row video_worksheet_internal.revisions;
  baseline text;
begin
  if wanted > 1 then
    select * into row from video_worksheet_internal.revisions r where r.assignment_id=a.id and r.revision=wanted;
    if not found then return null; end if;
  end if;
  baseline := video_worksheet_internal.numbered_template(a.instructions,a.questions);
  if baseline is not null and video_worksheet_internal.revision_shape_error(baseline,baseline) is not null then baseline:=null; end if;
  return jsonb_build_object(
    'assignment',(to_jsonb(a)-'teacher_id') || jsonb_build_object(
      'instructions',coalesce(row.instructions,a.instructions),'revision',wanted,
      'hidden_answer_indexes',coalesce(row.hidden_answer_indexes,'{}'::integer[]),
      'numbered_revision',wanted>1 and baseline is not null,'teacher_guidance',coalesce(row.teacher_guidance,'')),
    'revision',wanted,'hidden_answer_indexes',coalesce(row.hidden_answer_indexes,'{}'::integer[]),'editable_source',case when baseline is not null then coalesce(row.instructions,baseline) end,
    'teacher_guidance',coalesce(row.teacher_guidance,''));
end;
$body$;

create function video_worksheet_internal.save_revision_visibility(
  p_assignment_id uuid,p_expected_revision integer,p_request_id uuid,p_instructions text,p_teacher_guidance text,p_hidden_answer_indexes integer[],preserve_mask boolean
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  a public.video_response_assignments;
  existing video_worksheet_internal.revisions;
  teacher uuid := auth.uid();
  owner_class uuid;
  baseline text;
  current_body text;
  latest integer;
  bad_line integer;
  mask integer[];
  guidance text := coalesce(p_teacher_guidance,'');
begin
  select class_id into owner_class from public.video_response_assignments
    where id=p_assignment_id and teacher_id=teacher and status='published';
  perform 1 from public.classes where id=owner_class and teacher_id=teacher and not is_archived for share;
  if not found then raise exception 'Không tìm thấy bài video đã giao trong lớp đang hoạt động của bạn.' using errcode='42501'; end if;
  select * into a from public.video_response_assignments
    where id=p_assignment_id and teacher_id=teacher and class_id=owner_class and status='published' for update;
  if not found then raise exception 'Không tìm thấy bài video của bạn.' using errcode='42501'; end if;
  if p_request_id is null or coalesce(p_expected_revision,0)<1 then
    raise exception 'Thiếu mã lưu phiên bản.' using errcode='22023';
  end if;
  if not preserve_mask then
    if p_hidden_answer_indexes is null or coalesce(array_ndims(p_hidden_answer_indexes),1)<>1
      or cardinality(p_hidden_answer_indexes)>=cardinality(a.questions)
      or exists(select 1 from unnest(p_hidden_answer_indexes) i where i is null or i<0 or i>=cardinality(a.questions))
      or cardinality(p_hidden_answer_indexes)<>(select count(distinct i) from unnest(p_hidden_answer_indexes) i)
    then raise exception 'Danh sách câu ẩn không hợp lệ. Giữ lại ít nhất một câu hiển thị.' using errcode='22023'; end if;
    mask:=array(select i from unnest(p_hidden_answer_indexes) i order by i);
  end if;
  select * into existing from video_worksheet_internal.revisions where assignment_id=a.id and request_id=p_request_id;
  if found then
    if existing.revision-1<>p_expected_revision or existing.instructions is distinct from p_instructions or
      existing.teacher_guidance is distinct from guidance or
      (not preserve_mask and existing.hidden_answer_indexes is distinct from mask) then raise exception 'Mã lưu đã dùng với nội dung khác.' using errcode='23505'; end if;
    return video_worksheet_internal.revision_detail(a,existing.revision);
  end if;

  select coalesce(max(revision),1) into latest from video_worksheet_internal.revisions where assignment_id=a.id;
  if preserve_mask then
    mask:=coalesce((select r.hidden_answer_indexes from video_worksheet_internal.revisions r
      where r.assignment_id=a.id and r.revision=latest),'{}'::integer[]);
  end if;
  if p_expected_revision<>latest then raise exception 'Bài đã có phiên bản mới. Sao chép chỉnh sửa của bạn trước khi mở lại.' using errcode='40001'; end if;
  if char_length(guidance)>4000 or strpos(guidance,'[[answer')>0 or strpos(guidance,'![')>0 or not
      (btrim(guidance,E' \t\r\n')='' or video_worksheet_internal.valid_instructions(guidance)) then
    raise exception 'Ghi chú tối đa 4.000 ký tự; không dùng HTML, ảnh hoặc dấu ô trả lời.' using errcode='22023';
  end if;
  baseline:=video_worksheet_internal.numbered_template(a.instructions,a.questions);
  if baseline is not null and video_worksheet_internal.revision_shape_error(baseline,baseline) is not null then baseline:=null; end if;
  current_body:=coalesce(baseline,a.instructions);
  if latest>1 then
    select r.instructions into strict current_body from video_worksheet_internal.revisions r
      where r.assignment_id=a.id and r.revision=latest;
  end if;
  -- Guidance-only changes may keep an exact existing body, even if a legacy
  -- authoring convention now prevents editing that body. Revision CAS above
  -- ensures the equality check is against the locked current revision.
  if p_instructions is not distinct from current_body then
    null;
  elsif baseline is null then
    raise exception 'Không thể xác định ô của phiếu cũ; chỉ sửa ghi chú.' using errcode='22023';
  else
    if not video_worksheet_internal.valid_instructions(p_instructions) then
      raise exception 'Markdown vượt giới hạn hoặc có HTML/ảnh không hợp lệ.' using errcode='22023';
    end if;
    bad_line:=video_worksheet_internal.revision_flexible_shape_error(baseline,p_instructions);
    if bad_line is not null then raise exception 'Giữ nguyên mã và vị trí ô trả lời. Đặt mã ở cuối câu hoặc cuối ô bảng; không chuyển mã sang câu, ảnh hoặc ô bảng khác.' using errcode='22023'; end if;
  end if;
  insert into video_worksheet_internal.revisions(assignment_id,revision,request_id,instructions,teacher_guidance,hidden_answer_indexes)
    values(a.id,latest+1,p_request_id,p_instructions,guidance,mask);
  -- Version publication does not overwrite immutable v1 or any old learner row.
  return video_worksheet_internal.revision_detail(a,latest+1);
end;
$body$;

create or replace function public.video_worksheet_teacher_save_revision(
  p_assignment_id uuid,p_expected_revision integer,p_request_id uuid,p_instructions text,p_teacher_guidance text
) returns jsonb language sql volatile security definer set search_path=pg_catalog,pg_temp as $$
  select video_worksheet_internal.save_revision_visibility(p_assignment_id,p_expected_revision,p_request_id,p_instructions,p_teacher_guidance,null,true)
$$;
create function public.video_worksheet_teacher_save_revision_with_visibility(
  p_assignment_id uuid,p_expected_revision integer,p_request_id uuid,p_instructions text,p_teacher_guidance text,p_hidden_answer_indexes integer[]
) returns jsonb language sql volatile security definer set search_path=pg_catalog,pg_temp as $$
  select video_worksheet_internal.save_revision_visibility(p_assignment_id,p_expected_revision,p_request_id,p_instructions,p_teacher_guidance,p_hidden_answer_indexes,false)
$$;
revoke all on function video_worksheet_internal.save_revision_visibility(uuid,integer,uuid,text,text,integer[],boolean),
  public.video_worksheet_teacher_save_revision_with_visibility(uuid,integer,uuid,text,text,integer[]) from public,anon,authenticated;
grant execute on function public.video_worksheet_teacher_save_revision_with_visibility(uuid,integer,uuid,text,text,integer[]) to authenticated;

create or replace function public.video_worksheet_student_open_revision(
  p_assignment_id uuid,p_expected_student_id uuid,p_preferred_revision integer default null
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  a public.video_response_assignments := video_worksheet_internal.eligible_student_assignment(p_assignment_id,p_expected_student_id);
  v public.video_response_submissions;
  bound integer;
  source_revision video_worksheet_internal.revisions;
begin
  select * into v from public.video_response_submissions where assignment_id=a.id and student_id=p_expected_student_id;
  if found then bound:=v.revision;
  else
    -- Only immutable v1 can be chosen without an existing pin (pre-rollout drafts).
    -- Newer revisions can never be selected merely by guessing their number.
    if p_preferred_revision>1 then
      perform 1 from video_worksheet_internal.learner_pins where assignment_id=a.id and student_id=p_expected_student_id;
      if not found then raise exception 'Không tìm thấy phiên bản đã mở của bài video.' using errcode='22023'; end if;
    end if;
    insert into video_worksheet_internal.learner_pins
    values (a.id,p_expected_student_id,case when p_preferred_revision=1 then null else
      (select max(r.revision) from video_worksheet_internal.revisions r where r.assignment_id=a.id) end)
    on conflict (assignment_id,student_id) do nothing;
    select revision into bound from video_worksheet_internal.learner_pins where assignment_id=a.id and student_id=p_expected_student_id;
    -- A v1 legacy submit can commit concurrently with a modern open. Prefer its receipt if present.
    select * into v from public.video_response_submissions where assignment_id=a.id and student_id=p_expected_student_id;
    if found then bound:=v.revision; end if;
  end if;
  if bound is not null then
    select * into source_revision from video_worksheet_internal.revisions where assignment_id=a.id and revision=bound;
    if not found then raise exception 'Không tìm thấy phiên bản của bài video.' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('assignment',(to_jsonb(a)-'teacher_id')||jsonb_build_object(
      'instructions',coalesce(source_revision.instructions,a.instructions),'revision',coalesce(bound,1),
      'numbered_revision',coalesce(source_revision.instructions<>a.instructions,false),
      'teacher_guidance',coalesce(source_revision.teacher_guidance,''),
      'hidden_answer_indexes',coalesce(source_revision.hidden_answer_indexes,'{}'::integer[])),
    'submission',case when v.id is not null then to_jsonb(v)||jsonb_build_object('revision',coalesce(v.revision,1)) end);
end;
$body$;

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
        'teacher_guidance',coalesce(r.teacher_guidance,''),
        'hidden_answer_indexes',coalesce(r.hidden_answer_indexes,'{}'::integer[]))
    end
  )
  into result
  from public.students s
  join public.class_members cm on cm.student_id=s.id
  join public.classes c on c.id=cm.class_id and c.teacher_id=s.teacher_id and not c.is_archived
  join public.video_response_assignments a on a.class_id=c.id and a.teacher_id=c.teacher_id and a.status='published'
  left join lateral (
    select rr.revision,rr.instructions,rr.teacher_guidance,rr.hidden_answer_indexes from video_worksheet_internal.revisions rr
    where rr.assignment_id=a.id order by rr.revision desc limit 1
  ) r on true
  where s.id=student and a.id=p_assignment_id;

  if result is null then raise exception 'Bài video này không khả dụng.' using errcode='42501'; end if;
  return result;
end;
$body$;

create function public.video_worksheet_student_submit_display_revision(
  p_assignment_id uuid,p_answers text[],p_expected_student_id uuid,p_revision integer,p_display_revision integer
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  a public.video_response_assignments := video_worksheet_internal.eligible_student_assignment(p_assignment_id,p_expected_student_id);
  v public.video_response_submissions;
  pinned integer;
  latest integer;
  mask integer[];
  answers text[];
begin
  if p_answers is null or array_ndims(p_answers) is distinct from 1 or cardinality(p_answers)<>cardinality(a.questions)
    or exists (select 1 from unnest(p_answers) x where x is null or char_length(btrim(x,E' \t\r\n\f'))>5000)
  then raise exception 'Mỗi câu tối đa 5.000 ký tự; không thay đổi số ô trả lời.' using errcode='22023'; end if;
  answers := array(select btrim(x,E' \t\r\n\f') from unnest(p_answers) x);

  -- Eligibility locked the assignment FOR SHARE, so teacher publication cannot race this snapshot.
  -- Exact acknowledged retries win even after a teacher has published a newer display.
  select * into v from public.video_response_submissions where assignment_id=a.id and student_id=p_expected_student_id;
  if not found then
    select coalesce(r.revision,1),coalesce(r.hidden_answer_indexes,'{}'::integer[])
      into latest,mask from (values (1)) anchor(i) left join lateral (
        select r0.revision,r0.hidden_answer_indexes from video_worksheet_internal.revisions r0
          where r0.assignment_id=a.id order by r0.revision desc limit 1
      ) r on true;
    if latest is distinct from p_display_revision then
      raise exception 'Bài video vừa cập nhật câu đang hiển thị. Kiểm tra lại rồi nộp.' using errcode='40001';
    end if;
    select revision into pinned from video_worksheet_internal.learner_pins
      where assignment_id=a.id and student_id=p_expected_student_id;
    if not found or coalesce(pinned,1) is distinct from p_revision then
      raise exception 'Phiên bản đã mở không còn khớp. Mở lại bài video.' using errcode='22023';
    end if;
    if exists(select 1 from unnest(answers) with ordinality x(value,idx)
      where value='' and not ((idx-1)::integer=any(mask))) then
      raise exception 'Trả lời đủ các câu đang hiển thị.' using errcode='22023';
    end if;
    if exists(select 1 from unnest(answers) with ordinality x(value,idx)
      where value<>'' and (idx-1)::integer=any(mask)) then
      raise exception 'Không gửi câu trả lời thuộc các câu đang ẩn.' using errcode='22023';
    end if;
    insert into public.video_response_submissions(assignment_id,student_id,answers,revision,display_revision,hidden_answer_indexes)
      values(a.id,p_expected_student_id,answers,pinned,latest,mask) on conflict(assignment_id,student_id) do nothing returning * into v;
    if v.id is null then
      select * into strict v from public.video_response_submissions where assignment_id=a.id and student_id=p_expected_student_id;
    end if;
  end if;
  if coalesce(v.revision,1) is distinct from p_revision or v.answers is distinct from answers
    or (v.display_revision is not null and v.display_revision is distinct from p_display_revision) then
    raise exception 'Bạn đã nộp bài này; mở lại bài để xem câu trả lời đã lưu.' using errcode='23505';
  end if;
  return to_jsonb(v)||jsonb_build_object('revision',coalesce(v.revision,1));
end;
$body$;
revoke all on function public.video_worksheet_student_submit_display_revision(uuid,text[],uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.video_worksheet_student_submit_display_revision(uuid,text[],uuid,integer,integer) to anon,authenticated;
NOTIFY pgrst, 'reload schema';
