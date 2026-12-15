-- Compare answer bindings, not physical Markdown lines. The original source,
-- pinned revisions, ordered question array, and response rows remain immutable.
create function video_worksheet_internal.revision_markdown_cells(line text)
returns text[] language sql immutable strict set search_path=pg_catalog,pg_temp as $$
  select regexp_split_to_array(regexp_replace(regexp_replace(btrim(line), '^\|', ''), '(?<!\\)\|$', ''), '(?<!\\)\|')
$$;

create function video_worksheet_internal.revision_marker_signature(source text)
returns text[] language plpgsql immutable strict set search_path=pg_catalog,pg_temp as $body$
declare
  lines text[] := string_to_array(replace(replace(source, chr(13)||chr(10),chr(10)),chr(13),chr(10)),chr(10));
  result text[] := '{}';
  line text; cells text[]; next_cells text[]; cell text; masked text; clean text;
  i integer := 1; j integer; col integer; widths integer := 0; row_index integer := 0; table_index integer := 0;
  heading_index integer := 0; unordered_index integer := 0; text_line integer := 0;
  host_kind text; list_ordinal integer;
  blank_count integer; token_count integer; placement text; token text;
  image_src text := null; image_index integer := 0; host_group integer := 0; fence text := null; fence_match text;
  marker constant text := $rx$\[\[answer:[1-9][0-9]?(?::image)?\]\]$rx$;
  trim_chars constant text := U&' \0009\000B\000C\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
  while i <= cardinality(lines) loop
    line := btrim(lines[i],trim_chars);
    if line<>'' then text_line:=text_line+1; end if;
    fence_match := substring(line from $rx$^(```+|~~~+)$rx$);
    if fence is not null or fence_match is not null then
      if strpos(line,'[[answer')>0 then return null; end if;
      if fence is null then fence := fence_match;
      elsif fence_match is not null and left(fence_match,1)=left(fence,1) and length(fence_match)>=length(fence)
        and line=fence_match then fence := null; end if;
      widths:=0; image_src:=null; i:=i+1; continue;
    end if;
    if line='' then widths:=0; i:=i+1; continue; end if;
    if line ~ $rx$^!\[.*\]\(.*\)$rx$ then
      if strpos(line,'[[answer')>0 then return null; end if;
      widths:=0; image_index:=image_index+1; image_src:=substring(line from strpos(line,'](')+2 for length(line)-strpos(line,'](')-2); i:=i+1; continue;
    end if;
    if line ~ ('^'||marker||'$') and line like '%:image]]' then
      if image_src is null or image_src !~ '^data:image/(png|jpeg|webp);base64,' then return null; end if;
      -- A cached learner bundle expects the directive to be a standalone paragraph.
      if btrim(coalesce(lines[i+1],''),trim_chars)<>'' and
        btrim(lines[i+1],trim_chars) !~ $rx$^(?:#{1,6}[ 	]+.+|(?:-{3,}|\*{3,})|[0-9]{1,6}[.)][[:space:]]+.+|[-+*][[:space:]]+.+|!\[.*\]\(.*\))$$rx$
      then return null; end if;
      result:=array_append(result,line||':image:'||heading_index||':'||image_index||':'||encode(sha256(convert_to(image_src,'UTF8')),'hex')); widths:=0; image_src:=null; i:=i+1; continue;
    end if;
    image_src:=null;
    if widths>0 and (strpos(line,'|')=0 or cardinality(video_worksheet_internal.revision_markdown_cells(line))<>widths)
    then widths:=0; end if;
    host_kind:='text'; list_ordinal:=0;
    if widths=0 and line ~ $rx$^#{1,6}[ 	]+.+$rx$ then
      heading_index:=heading_index+1; unordered_index:=0; text_line:=0; host_kind:='heading';
    end if;
    if widths=0 and host_kind<>'heading' and strpos(line,'|')>0 and strpos(coalesce(lines[i+1],''),'|')>0
      and line !~ $rx$^#{1,6}[ \t]+$rx$ then
      cells:=video_worksheet_internal.revision_markdown_cells(line);
      next_cells:=video_worksheet_internal.revision_markdown_cells(btrim(lines[i+1],trim_chars));
      if cardinality(cells)>1 and cardinality(cells)=cardinality(next_cells)
        and not exists(select 1 from unnest(next_cells) v where btrim(v,trim_chars) !~ '^:?-{3,}:?$')
      then
        if strpos(line,'[[answer')>0 then return null; end if;
        widths:=cardinality(cells); table_index:=table_index+1; row_index:=0; text_line:=text_line+1; i:=i+2; continue;
      end if;
    end if;
    if widths>0 then row_index:=row_index+1; host_kind:='table';
    elsif host_kind='text' and line ~ $rx$^[0-9]{1,6}[.)][[:space:]]+.+$rx$ then
      host_kind:='ordered'; list_ordinal:=substring(line from '^[0-9]{1,6}')::integer;
    elsif host_kind='text' and line ~ $rx$^[-+*][[:space:]]+.+$rx$ then
      host_kind:='unordered'; unordered_index:=unordered_index+1; list_ordinal:=unordered_index;
    end if;
    if strpos(line,'[[answer')=0 then i:=i+1; continue; end if;
    if widths>0 then cells:=video_worksheet_internal.revision_markdown_cells(line);
    else
      if strpos(line,'|')>0 then return null; end if;
      cells:=array[regexp_replace(line,$rx$^(?:#{1,6}[ \t]+|[0-9]{1,6}[.)][[:space:]]+|[-+*][[:space:]]+)$rx$,'')];
    end if;
    for j in 1..cardinality(cells) loop
      cell:=btrim(cells[j],trim_chars);
      if strpos(cell,'[[answer')=0 then continue; end if;
      col:=case when widths>0 then j else 0 end;
      host_group:=host_group+1;
      -- Mask whole markers before parsing inline syntax; otherwise the
      -- marker's brackets hide a surrounding Markdown link from the check.
      masked:=regexp_replace(cell,marker,chr(1),'g');
      clean:=regexp_replace(masked,$rx$`[^`]*`|\[[^\]\n]+\]\([^\n)]+\)$rx$,'','g');
      select count(*) into token_count from regexp_matches(cell,marker,'g');
      if token_count=0 or cell ~ $rx$\\\[\[answer$rx$ or strpos(cell,':image]]')>0
        or strpos(regexp_replace(cell,marker,'','g'),'[[answer')>0
        or length(clean)-length(replace(clean,chr(1),''))<>token_count
        or char_length(regexp_replace(cell,marker,'','g'))>1500
      then return null; end if;
      select count(*) into blank_count from regexp_matches(cell,'_{3,}','g');
      if token_count=(select count(*) from regexp_matches(cell,'_{3,}'||marker,'g')) then
        if token_count<>blank_count then return null; end if;
        placement:='blank';
      elsif token_count=1 and cell ~ (('(^|['||trim_chars||'])')||marker||'$')
        and (col>0 or regexp_replace(cell,marker,'','g') ~ '[^_#*[:space:].!?,:;…-]') then placement:='after';
      else return null; end if;
      for token in select (m)[1] from regexp_matches(cell,'('||marker||')','g') m loop
        result:=array_append(result,token||':'||placement||':'||col||':'||host_group||':'||host_kind||':'||heading_index||':'||list_ordinal||':'||case when host_kind in ('text','ordered','unordered') then text_line::text when col=0 then '' else table_index||':'||row_index end);
      end loop;
    end loop;
    i:=i+1;
  end loop;
  return result;
end
$body$;

create function video_worksheet_internal.revision_flexible_shape_error(baseline text, edited text)
returns integer language plpgsql immutable set search_path=pg_catalog,pg_temp as $$
declare
  original text[] := video_worksheet_internal.revision_marker_signature(baseline);
  updated text[] := video_worksheet_internal.revision_marker_signature(edited);
begin
  if original is null or updated is null or cardinality(original)=0 or original is distinct from updated then
    return 1;
  end if;
  return null;
end
$$;

revoke execute on function video_worksheet_internal.revision_markdown_cells(text), video_worksheet_internal.revision_marker_signature(text), video_worksheet_internal.revision_flexible_shape_error(text,text) from public, anon, authenticated;

create or replace function public.video_worksheet_teacher_save_revision(
  p_assignment_id uuid,p_expected_revision integer,p_request_id uuid,p_instructions text,p_teacher_guidance text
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
  select * into existing from video_worksheet_internal.revisions where assignment_id=a.id and request_id=p_request_id;
  if found then
    if existing.revision-1<>p_expected_revision or existing.instructions is distinct from p_instructions or
      existing.teacher_guidance is distinct from guidance then raise exception 'Mã lưu đã dùng với nội dung khác.' using errcode='23505'; end if;
    return video_worksheet_internal.revision_detail(a,existing.revision);
  end if;

  select coalesce(max(revision),1) into latest from video_worksheet_internal.revisions where assignment_id=a.id;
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
  insert into video_worksheet_internal.revisions values(a.id,latest+1,p_request_id,p_instructions,guidance);
  -- Version publication does not overwrite immutable v1 or any old learner row.
  return video_worksheet_internal.revision_detail(a,latest+1);
end;
$body$;
