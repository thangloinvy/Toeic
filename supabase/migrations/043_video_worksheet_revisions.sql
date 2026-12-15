-- Published video worksheets retain immutable v1 instructions and one response per learner.
create table video_worksheet_internal.revisions (
  assignment_id uuid not null references public.video_response_assignments(id) on delete cascade,
  revision integer not null check (revision >= 2),
  request_id uuid not null,
  instructions text not null,
  teacher_guidance text not null,
  primary key (assignment_id, revision),
  unique (assignment_id, request_id)
);
create table video_worksheet_internal.learner_pins (
  assignment_id uuid not null references public.video_response_assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  revision integer,
  primary key (assignment_id, student_id),
  foreign key (assignment_id, revision) references video_worksheet_internal.revisions(assignment_id, revision) on delete cascade
);
alter table public.video_response_submissions add column revision integer;
alter table public.video_response_submissions add constraint video_submission_revision_fk
  foreign key (assignment_id, revision) references video_worksheet_internal.revisions(assignment_id, revision);
revoke all on video_worksheet_internal.revisions, video_worksheet_internal.learner_pins from public, anon, authenticated;

-- Number the exact verified legacy template or the ordinary sequential authoring syntax.
-- The legacy adapter contains only fingerprints and physical positions, no content.
create function video_worksheet_internal.numbered_template(source text, questions text[])
returns text language plpgsql immutable set search_path=pg_catalog,pg_temp as $body$
declare
  lines text[];
  result text[] := '{}';
  current_line text;
  pos integer;
  slot integer := 0;
  n integer;
  extra integer := 21;
  cells text[];
  headers text[];
  labels text[] := '{}';
  cell text;
  label text;
  row_name text;
  header_name text;
  cell_pos integer;
  row_no integer := 0;
  table_width integer := 0;
  ws constant text := E' \t';
begin
  if cardinality(questions)=38
    and encode(sha256(convert_to(source,'UTF8')),'hex')='330d79f65563b61a22e7b767f1795ae086c60c0750e3e39e30596e80bcf6ff54'
    and encode(sha256(convert_to(array_to_json(questions)::text,'UTF8')),'hex')='cd3a7a1e28bb0cea700d966767457ee4da3b9c2bace55d3e4bcb4de45c9dabaa'
  then
    lines := string_to_array(source,chr(10));
    for pos in 1..cardinality(lines) loop
      current_line := lines[pos];
      if pos in (13,15,17,19,21) then
        result := result || array[current_line, '', format('[[answer:%s:image]]', (pos-13)/2+4)];
        continue;
      elsif pos between 45 and 49 then
        -- Fixed empty Reason cell, then one or two explicit blanks in Extra Info.
        current_line := replace(current_line,' | | ',' | '||format('[[answer:%s]]',pos-29)||' | ');
        n := case when pos in (45,47,48) then 2 else 1 end;
        for slot in 1..n loop
          current_line := regexp_replace(current_line, '_{3,}(?![_\[])', format('\&[[answer:%s]]',extra));
          extra := extra+1;
        end loop;
      elsif pos between 55 and 59 then
        current_line := regexp_replace(current_line,'_{3,}',format('\&[[answer:%s]]',pos-26));
      else
        slot := case when pos between 7 and 9 then pos-6 when pos between 25 and 30 then pos-16
                     when pos=36 then 15 when pos between 65 and 68 then pos-31 when pos=70 then 38 else null end;
        if slot is not null then current_line := current_line||format(' [[answer:%s]]',slot); end if;
      end if;
      result := array_append(result,current_line);
    end loop;
    return array_to_string(result,chr(10));
  end if;

  if strpos(source,'[[answer:')>0 then return null; end if;
  if (char_length(source)-char_length(replace(source,'[[answer]]','')))/10 <> cardinality(questions) then
    return null;
  end if;
  -- Recognize only locations the supported renderer treats as direct
  -- prose/list/heading text or ordinary pipe-delimited table cells. A raw token
  -- in a link, image, code span, or malformed table is not an authored binding.
  lines:=string_to_array(replace(replace(source,chr(13)||chr(10),chr(10)),chr(13),chr(10)),chr(10));
  for pos in 1..cardinality(lines) loop
    current_line:=btrim(lines[pos],ws);
    if current_line='' or strpos(current_line,'|')=0 then table_width:=0; end if;
    if left(current_line,1)='|' and right(current_line,1)='|' then
      cells:=string_to_array(trim(both '|' from current_line),'|');
      if cardinality(cells) is distinct from table_width then table_width:=0; end if;
      if current_line ~ '^[-:| ]+$' and pos>1 and lines[pos-1] like '|%|' and
          cardinality(string_to_array(trim(both '|' from lines[pos-1]),'|'))=cardinality(cells)
          and not exists (select 1 from unnest(cells) x where btrim(x) !~ '^:?-{3,}:?$') then
        table_width:=cardinality(cells);
        headers:=string_to_array(trim(both '|' from lines[pos-1]),'|');
        row_no:=0;
      end if;
    else
      cells:=array[current_line]; table_width:=0;
    end if;
    if table_width>0 and current_line !~ '^[-:| ]+$' then row_no:=row_no+1; end if;
    if strpos(current_line,'[[answer]]')=0 then continue; end if;
    if current_line like '![%' or current_line ~ $re$[`\\]|\]\($re$ or
        (strpos(current_line,'|')>0 and (table_width<2 or current_line not like '|%|' or
          exists (select 1 from unnest(cells) as c where strpos(c,'[[answer]]')>0 and btrim(c) !~ $re$(^|[ \t])\[\[answer\]\]$$re$)))
    then return null; end if;
    for cell_pos in 1..cardinality(cells) loop
      cell:=btrim(cells[cell_pos],ws);
      if strpos(cell,'[[answer]]')=0 then continue; end if;
      if strpos(replace(substr(cell,1,greatest(length(cell)-10,0)),chr(10),''),'[[answer]]')>0
         or cell !~ $re$(^|[ \t])\[\[answer\]\]$$re$ or
         (table_width=0 and btrim(substr(cell,1,greatest(length(cell)-10,0)),ws) ~ $re$^(#{1,6}|[0-9]{1,6}[.)]|[-+*]|\*{2,})?$$re$)
      then return null; end if;
      label:=btrim(substr(cell,1,length(cell)-10),ws);
      if table_width>0 then
        select btrim(cells[k],ws) into row_name from generate_subscripts(cells,1) k
          where k<>cell_pos and btrim(cells[k],ws) <> '' and strpos(cells[k],'[[answer]]')=0
          order by k limit 1;
        header_name:=btrim(headers[cell_pos],ws);
        if coalesce(row_name,'') ~ $re$[*_`\[\]\\]$re$ or header_name ~ $re$[*_`\[\]\\]$re$ then return null; end if;
        label:=coalesce(nullif(header_name,''),'Cột '||cell_pos)||' · '||coalesce(row_name,'Dòng '||row_no)
          ||case when label<>'' then ': '||label else '' end;
      else
        label:=regexp_replace(label,$re$^(#{1,6}[ \t]+|[0-9]{1,6}[.)][ \t]+|[-+*][ \t]+)$re$,'');
      end if;
      if label='' or label ~ $re$[*_`\[\]\\]$re$ then return null; end if;
      labels:=array_append(labels,regexp_replace(normalize(label,NFC),'[[:space:]]+',' ','g'));
    end loop;
  end loop;
  if labels is distinct from questions then return null; end if;
  current_line := source;
  for n in 1..cardinality(questions) loop
    pos := strpos(current_line,'[[answer]]');
    if pos=0 then return null; end if;
    current_line := overlay(current_line placing format('[[answer:%s]]',n) from pos for 10);
  end loop;
  return case when char_length(current_line)<=700000 then current_line else null end;
end;
$body$;

-- The full textarea is editable; preserve physical line kinds and answer placements.
-- This deliberately rejects structural moves instead of guessing new bindings.
create function video_worksheet_internal.revision_shape_error(baseline text, edited text)
returns integer language plpgsql immutable set search_path=pg_catalog,pg_temp as $body$
declare
  before_lines text[] := string_to_array(replace(replace(baseline,chr(13)||chr(10),chr(10)),chr(13),chr(10)),chr(10));
  after_lines text[] := string_to_array(replace(replace(edited,chr(13)||chr(10),chr(10)),chr(13),chr(10)),chr(10));
  a text;
  b text;
  ax text[];
  bx text[];
  i integer;
  j integer;
  protected_pattern constant text := $re$(_{3,})|(\[\[answer:[1-9][0-9]?(?::image)?\]\])|(\|)$re$;
  trim_chars constant text := U&' \0009\000B\000C\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  category_pattern constant text := $re$^(#{1,6}[ \t]+|[0-9]{1,6}[.)][[:space:]]+|[-+*][[:space:]]+|$)$re$;
begin
  if edited is null or strpos(edited,'[[answer]]')>0 then return 1; end if;
  if cardinality(before_lines) is distinct from cardinality(after_lines) then return 0; end if;
  for i in 1..cardinality(before_lines) loop
    a := btrim(before_lines[i],trim_chars); b := btrim(after_lines[i],trim_chars);
    -- Bound the renderer's combined label (table header plus row context plus
    -- the changed cell), not only the text of an individual marked cell.
    if b not like '![%' and (
      (strpos(b,'[[answer:')>0 and char_length(b)>1500) or
      (strpos(b,'|')>0 and strpos(b,'[[answer:')=0 and char_length(b)>240)
    ) then return i; end if;
    if a=b then continue; end if;
    if (a='') is distinct from (b='') or
      a like '![%' or b like '![%' or strpos(a,':image]]')>0 or strpos(b,':image]]')>0 or
      a ~ $re$^(?:-{3,}|\*{3,})$$re$ or b ~ $re$^(?:-{3,}|\*{3,})$$re$ or
      regexp_match(a,category_pattern) is distinct from regexp_match(b,category_pattern) or
      strpos(b,chr(9))>0 or b ~ '[[:cntrl:]]'
    then return i; end if;

    -- Keep table delimiters, the separator, and identifying first column fixed.
    if strpos(a,'|')>0 or strpos(b,'|')>0 then
      if strpos(a,chr(92))>0 or strpos(b,chr(92))>0 or (left(a,1)='|') is distinct from (left(b,1)='|') or
        (right(a,1)='|') is distinct from (right(b,1)='|') then return i; end if;
      ax:=string_to_array(trim(both '|' from a),'|');
      bx:=string_to_array(trim(both '|' from b),'|');
      if cardinality(ax) is distinct from cardinality(bx) or ax[1]<>bx[1] or
        (a ~ '^[-:| ]+$') or (b ~ '^[-:| ]+$') then return i; end if;
    else
      ax:=array[a]; bx:=array[b];
    end if;
    for j in 1..cardinality(ax) loop
      if (select coalesce(array_agg(m[1] order by ord),'{}')
          from regexp_matches(btrim(ax[j]),'('||protected_pattern||')','g') with ordinality as r(m,ord))
        is distinct from
        (select coalesce(array_agg(m[1] order by ord),'{}')
          from regexp_matches(btrim(bx[j]),'('||protected_pattern||')','g') with ordinality as r(m,ord))
      then return i; end if;
      if strpos(bx[j],'[[answer:')>0 then
        if btrim(bx[j]) ~ $re$[~`\\]|\]\($re$
          or char_length(regexp_replace(btrim(bx[j]),$re$\[\[answer:[1-9][0-9]?\]\]$re$,'','g'))>1700
          or regexp_replace(bx[j],$re$\[\[answer:[1-9][0-9]?\]\]$re$,'','g') like '%[[answer:%'
        then return i; end if;
        if ax[j] ~ $re$_{3,}\[\[answer:$re$ then
          if (select count(*) from regexp_matches(ax[j],$re$_{3,}\[\[answer:$re$,'g')) <>
             (select count(*) from regexp_matches(bx[j],$re$_{3,}\[\[answer:$re$,'g')) then return i; end if;
        elsif btrim(bx[j]) !~ $re$(^|[[:space:]])\[\[answer:[1-9][0-9]?\]\]$$re$ or
          (cardinality(ax)=1 and not (
            regexp_replace(regexp_replace(btrim(bx[j]),$re$\[\[answer:[1-9][0-9]?\]\]$$re$,''),category_pattern,'')
              ~ $re$[^#*_[:space:]]$re$))
        then return i; end if;
      end if;
    end loop;
  end loop;
  return null;
end;
$body$;

create function video_worksheet_internal.revision_detail(a public.video_response_assignments, wanted integer)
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
      'numbered_revision',wanted>1 and baseline is not null,'teacher_guidance',coalesce(row.teacher_guidance,'')),
    'revision',wanted,'editable_source',case when baseline is not null then coalesce(row.instructions,baseline) end,
    'teacher_guidance',coalesce(row.teacher_guidance,''));
end;
$body$;

create function public.video_worksheet_teacher_get_revision(p_assignment_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $body$
  select video_worksheet_internal.revision_detail(a,coalesce(
    (select max(r.revision) from video_worksheet_internal.revisions r where r.assignment_id=a.id),1))
  from public.video_response_assignments a where a.id=p_assignment_id and a.teacher_id=auth.uid() and a.status='published'
$body$;

create function public.video_worksheet_teacher_submission_revision(p_assignment_id uuid,p_submission_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $body$
  select video_worksheet_internal.revision_detail(a,coalesce(v.revision,1))
  from public.video_response_assignments a
  join public.video_response_submissions v on v.assignment_id=a.id and v.id=p_submission_id
  join public.students s on s.id=v.student_id and s.teacher_id=a.teacher_id
  where a.id=p_assignment_id and a.teacher_id=auth.uid()
$body$;

create function public.video_worksheet_teacher_save_revision(
  p_assignment_id uuid,p_expected_revision integer,p_request_id uuid,p_instructions text,p_teacher_guidance text
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  a public.video_response_assignments;
  existing video_worksheet_internal.revisions;
  teacher uuid := auth.uid();
  owner_class uuid;
  baseline text;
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
  if baseline is null then
    if p_instructions is distinct from a.instructions then raise exception 'Không thể xác định ô của phiếu cũ; chỉ sửa ghi chú.' using errcode='22023'; end if;
  else
    if not video_worksheet_internal.valid_instructions(p_instructions) then
      raise exception 'Markdown vượt giới hạn hoặc có HTML/ảnh không hợp lệ.' using errcode='22023';
    end if;
    bad_line:=video_worksheet_internal.revision_shape_error(baseline,p_instructions);
    if bad_line=0 then raise exception 'Giữ số dòng và bố cục gốc; sửa chữ hoặc định dạng trong từng dòng.' using errcode='22023'; end if;
    if bad_line is not null then raise exception 'Dòng % làm thay đổi ô trả lời hoặc bố cục cần giữ.',bad_line using errcode='22023'; end if;
  end if;
  insert into video_worksheet_internal.revisions values(a.id,latest+1,p_request_id,p_instructions,guidance);
  -- Version publication does not overwrite immutable v1 or any old learner row.
  return video_worksheet_internal.revision_detail(a,latest+1);
end;
$body$;

-- The original v1 submit endpoint remains untouched: NULL stored revision means v1.
create function video_worksheet_internal.eligible_student_assignment(p_assignment_id uuid,p_expected_student_id uuid)
returns public.video_response_assignments language plpgsql volatile set search_path=pg_catalog,pg_temp as $body$
declare
  student uuid := public.current_student_id();
  a public.video_response_assignments;
begin
  if student is null or student is distinct from p_expected_student_id then raise exception 'UNAUTHORIZED_STUDENT_ACCESS' using errcode='42501'; end if;
  select a0.* into a from public.students s
  join public.class_members cm on cm.student_id=s.id
  join public.classes c on c.id=cm.class_id and c.teacher_id=s.teacher_id and not c.is_archived
  join public.video_response_assignments a0 on a0.class_id=c.id and a0.teacher_id=c.teacher_id and a0.status='published'
  where s.id=student and a0.id=p_assignment_id for share of s,cm,c,a0;
  if not found then raise exception 'Bài video này không khả dụng.' using errcode='42501'; end if;
  return a;
end;
$body$;

create function public.video_worksheet_student_open_revision(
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
      'teacher_guidance',coalesce(source_revision.teacher_guidance,'')),
    'submission',case when v.id is not null then to_jsonb(v)||jsonb_build_object('revision',coalesce(v.revision,1)) end);
end;
$body$;

create function public.video_worksheet_student_submit_revision(
  p_assignment_id uuid,p_answers text[],p_expected_student_id uuid,p_revision integer
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  a public.video_response_assignments := video_worksheet_internal.eligible_student_assignment(p_assignment_id,p_expected_student_id);
  v public.video_response_submissions;
  pinned integer;
  answers text[];
begin
  if p_answers is null or array_ndims(p_answers) is distinct from 1 or cardinality(p_answers)<>cardinality(a.questions)
    or exists (select 1 from unnest(p_answers) x where x is null or char_length(btrim(x,E' \t\r\n\f')) not between 1 and 5000)
  then raise exception 'Trả lời đủ các câu, mỗi câu tối đa 5.000 ký tự.' using errcode='22023'; end if;
  answers := array(select btrim(x,E' \t\r\n\f') from unnest(p_answers) x);
  select revision into pinned from video_worksheet_internal.learner_pins where assignment_id=a.id and student_id=p_expected_student_id;
  if found and coalesce(pinned,1)=p_revision then
    insert into public.video_response_submissions(assignment_id,student_id,answers,revision)
      values(a.id,p_expected_student_id,answers,pinned) on conflict(assignment_id,student_id) do nothing returning * into v;
  end if;
  if v.id is null then
    select * into v from public.video_response_submissions where assignment_id=a.id and student_id=p_expected_student_id;
    if not found then raise exception 'Phiên bản đã mở không còn khớp. Mở lại bài video.' using errcode='22023'; end if;
    if coalesce(v.revision,1) is distinct from p_revision or v.answers is distinct from answers then
      raise exception 'Bạn đã nộp bài này; mở lại bài để xem câu trả lời đã lưu.' using errcode='23505';
    end if;
  end if;
  return to_jsonb(v)||jsonb_build_object('revision',coalesce(v.revision,1));
end;
$body$;

revoke all on all functions in schema video_worksheet_internal from public,anon,authenticated;
revoke all on function public.video_worksheet_teacher_get_revision(uuid),
  public.video_worksheet_teacher_submission_revision(uuid,uuid),
  public.video_worksheet_teacher_save_revision(uuid,integer,uuid,text,text),
  public.video_worksheet_student_open_revision(uuid,uuid,integer),
  public.video_worksheet_student_submit_revision(uuid,text[],uuid,integer) from public,anon,authenticated;
grant execute on function public.video_worksheet_teacher_get_revision(uuid),
  public.video_worksheet_teacher_submission_revision(uuid,uuid),
  public.video_worksheet_teacher_save_revision(uuid,integer,uuid,text,text) to authenticated;
grant execute on function public.video_worksheet_student_open_revision(uuid,uuid,integer),
  public.video_worksheet_student_submit_revision(uuid,text[],uuid,integer) to anon,authenticated;

-- A cached legacy client may still start/submit v1, but never pair newer answers
-- with the legacy source. It must reopen in a current client in that case.
create or replace function public.video_worksheet_student_get(p_assignment_id uuid,p_expected_student_id uuid)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  result jsonb;
begin
  result:=public.video_worksheet_student_open_revision(p_assignment_id,p_expected_student_id,1);
  if (result->'assignment'->>'revision')::integer<>1 then
    raise exception 'Bài đã mở ở phiên bản mới. Tải lại ứng dụng để xem đúng nội dung.' using errcode='22023';
  end if;
  return result;
exception when insufficient_privilege then
  if SQLERRM='Bài video này không khả dụng.' then return null; end if;
  raise;
end;
$body$;

create or replace function public.video_worksheet_student_submit(p_assignment_id uuid,p_answers text[],p_expected_student_id uuid)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $body$
declare
  result jsonb;
begin
  result:=public.video_worksheet_student_open_revision(p_assignment_id,p_expected_student_id,1);
  if (result->'assignment'->>'revision')::integer<>1 then
    raise exception 'Bài đã mở ở phiên bản mới. Tải lại ứng dụng để nộp đúng phiên bản.' using errcode='22023';
  end if;
  return public.video_worksheet_student_submit_revision(p_assignment_id,p_answers,p_expected_student_id,1);
end;
$body$;
