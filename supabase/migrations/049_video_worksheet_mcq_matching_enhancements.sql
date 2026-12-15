-- Support numeric thousands commas (e.g. 40,000 == 40000) and slash alternatives (e.g. 1/one, Two hundred/200)
-- in video worksheet quick-grading match helpers, matching client TypeScript normalizeVideoMcqToken & matchVideoMcqAnswer.

create or replace function video_worksheet_internal.normalize_mcq_token(raw text)
returns text language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v text;
begin
  v := lower(btrim(regexp_replace(coalesce(raw, ''), '[[:space:]]+', ' ', 'g')));
  if v = '' then
    return '';
  end if;
  v := btrim(regexp_replace(v, '[\.\,\;\:\!\?]+$', ''));
  if v ~ '^[£$€]?[0-9]{1,3}(,[0-9]{3})+(\.[0-9]+)?$' then
    v := replace(v, ',', '');
  end if;
  case v
    when 't' then return 'true';
    when 'f' then return 'false';
    when 'y' then return 'yes';
    when 'n' then return 'no';
    when 'ng' then return 'not given';
    when 'not-given' then return 'not given';
    when 'not_given' then return 'not given';
    else return v;
  end case;
end;
$$;

create or replace function video_worksheet_internal.match_mcq_answer(student_answer text, correct_answer text)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  norm_stu text;
  stu_letter text;
  token text;
  norm_key text;
  key_letter text;
begin
  if btrim(coalesce(student_answer, ''), E' \t\r\n\f') = ''
     or btrim(coalesce(correct_answer, ''), E' \t\r\n\f') = '' then
    return false;
  end if;

  norm_stu := video_worksheet_internal.normalize_mcq_token(student_answer);
  stu_letter := video_worksheet_internal.extract_mcq_choice_letter(student_answer);

  if norm_stu = video_worksheet_internal.normalize_mcq_token(correct_answer) then
    return true;
  end if;

  for token in select unnest(regexp_split_to_array(correct_answer, '[|/]')) loop
    norm_key := video_worksheet_internal.normalize_mcq_token(token);
    if norm_key = '' then
      continue;
    end if;
    if norm_stu = norm_key then
      return true;
    end if;
    if norm_key ~ '^[a-f]$' and stu_letter = norm_key then
      return true;
    end if;
    key_letter := video_worksheet_internal.extract_mcq_choice_letter(token);
    if key_letter is not null and norm_stu ~ '^[a-f]$' and key_letter = norm_stu then
      return true;
    end if;
  end loop;

  return false;
end;
$$;

notify pgrst, 'reload schema';
