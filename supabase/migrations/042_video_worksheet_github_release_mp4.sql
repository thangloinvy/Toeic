-- Open-text video worksheets may link to MP4 assets in the existing public app media repository.
-- No table, policy, row, grant, or public signature changes.
create function video_worksheet_internal.decode_release_url_segment(raw text)
returns text language plpgsql immutable strict
set search_path = pg_catalog, pg_temp
as $decode$
declare
  bytes bytea := ''::bytea;
  match text[];
  consumed integer := 0;
begin
  for match in select regexp_matches(raw, '(%[0-9a-fA-F]{2}|[^%])', 'g') loop
    consumed := consumed + char_length(match[1]);
    if left(match[1], 1) = '%' then
      bytes := bytes || decode(substring(match[1], 2), 'hex');
    else
      bytes := bytes || convert_to(match[1], 'UTF8');
    end if;
  end loop;
  if consumed <> char_length(raw) then return null; end if;
  return convert_from(bytes, 'UTF8');
exception when character_not_in_repertoire or untranslatable_character then return null;
end;
$decode$;

create function video_worksheet_internal.valid_github_release_mp4(url text)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $validate$
declare
  matched text[];
  tag_name text;
  file_name text;
begin
  if url is null or char_length(url) > 2048 or url ~ '[[:space:][:cntrl:]?#]' or strpos(url, chr(92)) > 0 then
    return false;
  end if;
  matched := regexp_match(url,
    $re$^https://github\.com/thangloinvy/toeic-vocabulary-gif/releases/download/([^/]+)/([^/]+)$$re$, 'i');
  if matched is null then return false; end if;
  tag_name := video_worksheet_internal.decode_release_url_segment(matched[1]);
  file_name := video_worksheet_internal.decode_release_url_segment(matched[2]);
  return tag_name is not null and file_name is not null
    and tag_name !~ '[[:space:][:cntrl:]%?#]' and strpos(tag_name, chr(92))=0
    and file_name !~ '[[:cntrl:]%?#/]' and strpos(file_name, chr(92))=0
    and not exists (select 1 from unnest(string_to_array(tag_name, '/')) part where part in ('', '.', '..'))
    and file_name ~* '^.+\.mp4$';
end;
$validate$;

revoke all on function video_worksheet_internal.decode_release_url_segment(text),
  video_worksheet_internal.valid_github_release_mp4(text) from public, anon, authenticated;

create or replace function public.video_worksheet_teacher_save(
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
    char_length(video_value)>2048 or (video_value !~*
      $re$^https://((www\.|m\.)?youtube\.com|youtu\.be|(www\.|player\.)?vimeo\.com|drive\.google\.com)/[^[:space:][:cntrl:]\\]+$$re$
      and not video_worksheet_internal.valid_github_release_mp4(video_value))
  ) then raise exception 'Dùng liên kết HTTPS từ YouTube, Vimeo, Google Drive hoặc file .mp4 trực tiếp trong GitHub Release của kho media.' using errcode='22023'; end if;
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
