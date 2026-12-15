-- Dedicated TOEIC video worksheets. No exam, score, or reading records.
-- The frontend is not an authorization boundary. Public tables have no client grants.
create schema if not exists video_worksheet_internal;
revoke all on schema video_worksheet_internal from public, anon, authenticated;

create table public.video_response_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  instructions text not null default '' check (char_length(instructions) <= 700000),
  video_url text,
  questions text[] not null check (cardinality(questions) between 1 and 60),
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.video_response_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.video_response_assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  answers text[] not null check (cardinality(answers) between 1 and 60),
  submitted_at timestamptz not null default now(),
  feedback text check (char_length(feedback) between 1 and 5000),
  reviewed_at timestamptz,
  unique (assignment_id, student_id)
);
create index video_response_assignments_owner_idx on public.video_response_assignments (teacher_id, updated_at desc);
create index video_response_assignments_class_idx on public.video_response_assignments (class_id) where status = 'published';
create index video_response_submissions_student_idx on public.video_response_submissions (student_id);

alter table public.video_response_assignments enable row level security;
alter table public.video_response_submissions enable row level security;
revoke all on public.video_response_assignments, public.video_response_submissions from public, anon, authenticated;

-- Keep the accepted syntax narrow enough that a source can be written using the
-- safe Markdown renderer, and never accept a remote or HTML image in its place.
create function video_worksheet_internal.valid_instructions(source text)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  image text[];
  header text;
  images integer := 0;
begin
  if source is null or btrim(source, E' \t\n\r\f') = '' or char_length(source) > 700000 or
    source ~* $re$<(?:[a-z][a-z0-9-]*(?:[[:space:]]|/?>)|/[a-z][a-z0-9-]*[[:space:]]*>|!--|!doctype)$re$
  then return false; end if;
  for image in select regexp_matches(source,
    $re$!\[[^\]\r\n]{0,240}\]\(data:image/(webp|png|jpeg);base64,([a-zA-Z0-9+/]+={0,2})\)$re$, 'g')
  loop
    images := images + 1;
    if images > 5 or char_length(image[2]) % 4 <> 0 or char_length(image[2]) < 16
    then return false; end if;
    header := encode(decode(left(image[2], 24), 'base64'), 'hex');
    if not (case image[1]
      when 'webp' then left(header,8)='52494646' and substring(header,17,8)='57454250'
      when 'png' then left(header,16)='89504e470d0a1a0a'
      when 'jpeg' then left(header,6)='ffd8ff'
      else false end)
    then return false; end if;
  end loop;
  return images = (char_length(source) - char_length(replace(source, '![', ''))) / 2;
exception when invalid_parameter_value or invalid_text_representation then return false;
end;
$$;

create function public.video_worksheet_teacher_list()
returns jsonb language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(jsonb_agg(
    to_jsonb(a) - array['teacher_id','instructions','questions']
      || jsonb_build_object('question_count', cardinality(a.questions))
      order by a.updated_at desc, a.id), '[]'::jsonb)
  from public.video_response_assignments a
  where a.teacher_id = auth.uid()
$$;

create function public.video_worksheet_teacher_get(p_assignment_id uuid)
returns jsonb language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select to_jsonb(a) - 'teacher_id'
  from public.video_response_assignments a
  where a.teacher_id = auth.uid() and a.id = p_assignment_id
$$;

create function public.video_worksheet_teacher_save(
  p_class_id uuid, p_title text, p_instructions text, p_video_url text,
  p_questions text[], p_status text, p_id uuid default null, p_create_key uuid default null
)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  teacher uuid := auth.uid();
  assignment public.video_response_assignments%rowtype;
  title_value text := btrim(p_title, E' \t\n\r\f');
  video_value text := nullif(btrim(p_video_url, E' \t\n\r\f'), '');
  question_values text[];
begin
  if teacher is null then
    raise exception 'Cần đăng nhập giáo viên.' using errcode='42501';
  end if;
  perform 1 from public.classes c
  where c.id=p_class_id and c.teacher_id=teacher and not c.is_archived
  for share;
  if not found then raise exception 'Chọn lớp đang hoạt động của bạn.' using errcode='42501'; end if;
  if title_value is null or char_length(title_value) not between 1 and 160
    or p_status is null or p_status not in ('draft','published') then
    raise exception 'Tên bài video hoặc trạng thái không hợp lệ.' using errcode='22023';
  end if;
  if not video_worksheet_internal.valid_instructions(p_instructions) then
    raise exception 'Nội dung chỉ hỗ trợ tối đa 700.000 ký tự và 5 ảnh WebP/PNG/JPEG nhúng hợp lệ, không dùng HTML hay ảnh từ xa.' using errcode='22023';
  end if;
  if video_value is not null and (
    char_length(video_value)>2048 or video_value !~*
      $re$^https://((www\.|m\.)?youtube\.com|youtu\.be|(www\.|player\.)?vimeo\.com|drive\.google\.com)/[^[:space:][:cntrl:]\\]+$$re$
  ) then raise exception 'Dùng liên kết video HTTPS từ YouTube, Vimeo hoặc Google Drive.' using errcode='22023'; end if;
  if p_questions is null or array_ndims(p_questions) is distinct from 1
    or cardinality(p_questions) not between 1 and 60
    or exists (select 1 from unnest(p_questions) q where q is null or char_length(btrim(q, E' \t\n\r\f')) not between 1 and 2000)
  then raise exception 'Cần từ 1 đến 60 câu hỏi không trống, mỗi câu tối đa 2.000 ký tự.' using errcode='22023'; end if;
  question_values := array(select btrim(q, E' \t\n\r\f') from unnest(p_questions) q);
  if p_id is null then
    if p_create_key is null then
      raise exception 'Thiếu mã lưu bài mới; mở lại màn hình tạo bài.' using errcode='22023';
    end if;
    insert into public.video_response_assignments(id,teacher_id,class_id,title,instructions,video_url,questions,status)
    values (p_create_key,teacher,p_class_id,title_value,p_instructions,video_value,question_values,p_status)
    on conflict (id) do nothing returning * into assignment;
    if not found then
      select * into assignment from public.video_response_assignments where id=p_create_key and teacher_id=teacher;
      if assignment.id is null or assignment.class_id is distinct from p_class_id
        or assignment.title is distinct from title_value or assignment.instructions is distinct from p_instructions
        or assignment.video_url is distinct from video_value or assignment.questions is distinct from question_values
        or assignment.status is distinct from p_status
      then raise exception 'Bài mới có thể đã được lưu. Mở lại danh sách để kiểm tra trước khi tạo thêm.' using errcode='23505'; end if;
    end if;
  else
    select * into assignment from public.video_response_assignments
    where id=p_id and teacher_id=teacher for update;
    if not found then raise exception 'Không tìm thấy bài video của bạn.' using errcode='42501'; end if;
    if assignment.status='published' and
      (p_status <> 'published' or p_class_id <> assignment.class_id or question_values <> assignment.questions or p_instructions <> assignment.instructions)
    then raise exception 'Bài đã giao không thể đổi lớp, nội dung worksheet, trạng thái hoặc câu hỏi.' using errcode='22023'; end if;
    update public.video_response_assignments
    set class_id=p_class_id,title=title_value,instructions=p_instructions,video_url=video_value,
        questions=question_values,status=p_status,updated_at=now()
    where id=p_id returning * into assignment;
  end if;
  return to_jsonb(assignment) - 'teacher_id';
end;
$function$;

create function public.video_worksheet_teacher_submissions(p_assignment_id uuid)
returns jsonb language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object('student_name',s.name)
      order by v.submitted_at desc, v.id), '[]'::jsonb)
  from public.video_response_submissions v
  join public.video_response_assignments a on a.id=v.assignment_id and a.teacher_id=auth.uid()
  join public.students s on s.id=v.student_id and s.teacher_id=a.teacher_id
  where a.id=p_assignment_id
$$;

create function public.video_worksheet_teacher_feedback(p_submission_id uuid, p_feedback text)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  submission public.video_response_submissions%rowtype;
  feedback_value text := btrim(p_feedback, E' \t\n\r\f');
begin
  if feedback_value is null or char_length(feedback_value) not between 1 and 5000 then
    raise exception 'Nhập nhận xét không trống, tối đa 5.000 ký tự.' using errcode='22023';
  end if;
  update public.video_response_submissions v
  set feedback=feedback_value,reviewed_at=now()
  from public.video_response_assignments a,public.students s
  where v.id=p_submission_id and v.assignment_id=a.id and a.teacher_id=auth.uid()
    and s.id=v.student_id and s.teacher_id=a.teacher_id
  returning v.* into submission;
  if not found then raise exception 'Không tìm thấy bài nộp của bạn.' using errcode='42501'; end if;
  return to_jsonb(submission);
end;
$$;

create function public.video_worksheet_student_list(p_expected_student_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  student uuid := public.current_student_id();
begin
  if student is null or student is distinct from p_expected_student_id then raise exception 'UNAUTHORIZED_STUDENT_ACCESS' using errcode='42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'assignment', to_jsonb(a) - array['teacher_id','instructions','questions']
          || jsonb_build_object('question_count',cardinality(a.questions)),
        'submission', to_jsonb(v) - array['answers','feedback'])
      order by a.created_at desc, a.id), '[]'::jsonb)
    from public.students s
    join public.class_members cm on cm.student_id=s.id
    join public.classes c on c.id=cm.class_id and c.teacher_id=s.teacher_id and not c.is_archived
    join public.video_response_assignments a on a.class_id=c.id and a.teacher_id=c.teacher_id and a.status='published'
    left join public.video_response_submissions v on v.assignment_id=a.id and v.student_id=s.id
    where s.id=student
  );
end;
$$;

create function public.video_worksheet_student_get(p_assignment_id uuid, p_expected_student_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  student uuid := public.current_student_id();
begin
  if student is null or student is distinct from p_expected_student_id then raise exception 'UNAUTHORIZED_STUDENT_ACCESS' using errcode='42501'; end if;
  return (
    select jsonb_build_object('assignment',to_jsonb(a)-'teacher_id','submission',to_jsonb(v))
    from public.students s
    join public.class_members cm on cm.student_id=s.id
    join public.classes c on c.id=cm.class_id and c.teacher_id=s.teacher_id and not c.is_archived
    join public.video_response_assignments a on a.class_id=c.id and a.teacher_id=c.teacher_id and a.status='published'
    left join public.video_response_submissions v on v.assignment_id=a.id and v.student_id=s.id
    where s.id=student and a.id=p_assignment_id
  );
end;
$$;

create function public.video_worksheet_student_submit(p_assignment_id uuid, p_answers text[], p_expected_student_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  student uuid := public.current_student_id();
  answer_values text[];
  expected_count integer;
  submission public.video_response_submissions%rowtype;
begin
  if student is null or student is distinct from p_expected_student_id then raise exception 'UNAUTHORIZED_STUDENT_ACCESS' using errcode='42501'; end if;
  select cardinality(a.questions) into expected_count
  from public.students s
  join public.class_members cm on cm.student_id=s.id
  join public.classes c on c.id=cm.class_id and c.teacher_id=s.teacher_id and not c.is_archived
  join public.video_response_assignments a on a.class_id=c.id and a.teacher_id=c.teacher_id and a.status='published'
  where s.id=student and a.id=p_assignment_id
  for share of s,cm,c,a;
  if not found then raise exception 'Bài video này không khả dụng.' using errcode='42501'; end if;
  if p_answers is null or array_ndims(p_answers) is distinct from 1
    or cardinality(p_answers) <> expected_count
    or exists (select 1 from unnest(p_answers) v where v is null or char_length(btrim(v, E' \t\n\r\f')) not between 1 and 5000)
  then raise exception 'Trả lời đủ các câu, mỗi câu tối đa 5.000 ký tự.' using errcode='22023'; end if;
  answer_values := array(select btrim(v, E' \t\n\r\f') from unnest(p_answers) v);
  insert into public.video_response_submissions (assignment_id,student_id,answers)
    values (p_assignment_id,student,answer_values)
  on conflict (assignment_id,student_id) do nothing
  returning * into submission;
  if not found then
    select * into submission from public.video_response_submissions
    where assignment_id=p_assignment_id and student_id=student;
    if submission.id is null or submission.answers is distinct from answer_values then
      raise exception 'Bạn đã nộp bài này; mở lại bài để xem câu trả lời đã lưu.' using errcode='23505';
    end if;
  end if;
  return to_jsonb(submission);
end;
$$;

revoke all on function public.video_worksheet_teacher_list(),
  public.video_worksheet_teacher_get(uuid),public.video_worksheet_teacher_save(uuid,text,text,text,text[],text,uuid,uuid),
  public.video_worksheet_teacher_submissions(uuid),public.video_worksheet_teacher_feedback(uuid,text)
  from public,anon,authenticated;
grant execute on function public.video_worksheet_teacher_list(),
  public.video_worksheet_teacher_get(uuid),public.video_worksheet_teacher_save(uuid,text,text,text,text[],text,uuid,uuid),
  public.video_worksheet_teacher_submissions(uuid),public.video_worksheet_teacher_feedback(uuid,text)
  to authenticated;

revoke all on function public.video_worksheet_student_list(uuid),public.video_worksheet_student_get(uuid,uuid),
  public.video_worksheet_student_submit(uuid,text[],uuid) from public,anon,authenticated;
grant execute on function public.video_worksheet_student_list(uuid),public.video_worksheet_student_get(uuid,uuid),
  public.video_worksheet_student_submit(uuid,text[],uuid) to anon,authenticated;
