-- Validate final submissions on every RPC path. Incomplete drafts remain editable.
create or replace function public.check_reading_false_corrections()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  act record;
  item jsonb;
  rewrite jsonb;
  clean text;
begin
  if new.status <> 'submitted' then return new; end if;
  for act in
    select id::text as id, payload
    from public.reading_activities
    where section_id = new.section_id and activity_type = 'true_false'
      and coalesce(payload->'require_false_reason' = 'true'::jsonb,
        instruction ~* $legacy$\m(correct|rewrite|change|fix)\s+((all|the|any|each|these|those)\s+)*(false|wrong|incorrect|untrue)\M|\mmake (the )?false (sentences|statements) true\M|\m(if (it is |they are )?false|false statements?)[, :–-]+(please )?(correct|rewrite)\M|(sửa|viết lại)\s+(các |những )?câu (trả lời )?sai$legacy$)
  loop
    for item in select value from jsonb_array_elements(act.payload->'items')
    loop
      if lower(new.answers->act.id->>(item->>'id')) = 'false' then
        rewrite := new.answers->('__tf_reason__' || act.id)->(item->>'id');
        clean := regexp_replace(rewrite #>> '{}', '^\s+|\s+$', '', 'g');
        if jsonb_typeof(rewrite) is distinct from 'string' or coalesce(clean,'') = ''
           or clean = regexp_replace(item->>'text', '^\s+|\s+$', '', 'g') then
          raise exception 'Em cần viết lại các câu đã chọn False trước khi nộp bài.' using errcode='23514';
        end if;
      end if;
    end loop;
  end loop;
  return new;
end;
$$;
revoke all on function public.check_reading_false_corrections() from public, anon, authenticated;

create trigger check_reading_false_corrections
before insert or update of status, answers on public.reading_submissions
for each row execute function public.check_reading_false_corrections();

-- Video prompts are immutable across revisions. Each answer occupies one text slot:
-- True, False, or False followed by a newline and the student's correction.
create or replace function video_worksheet_internal.check_true_false_answers()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  questions text[];
  i integer;
  reply text;
  rewrite text;
begin
  select a.questions into questions from public.video_response_assignments a where a.id = new.assignment_id;
  for i in 1..cardinality(questions) loop
    if i - 1 = any(new.hidden_answer_indexes) then continue; end if;
    if questions[i] !~* '^\[type:\s*true_false(_correction)?\]' then continue; end if;
    reply := coalesce(new.answers[i], '');
    if reply = 'True' then continue; end if;
    if questions[i] ~* '^\[type:\s*true_false_correction\]' then
      rewrite := regexp_replace(substr(reply, 7), '^\s+|\s+$', '', 'g');
      if left(reply, 6) = E'False\n' and rewrite <> ''
         and rewrite <> regexp_replace(questions[i], '^\[type:\s*true_false_correction\]\s*|\s+$', '', 'ig') then
        continue;
      end if;
    elsif reply = 'False' then
      continue;
    end if;
    raise exception 'Kiểm tra lựa chọn và câu sửa ở câu %.', i using errcode='23514';
  end loop;
  return new;
end;
$$;
revoke all on function video_worksheet_internal.check_true_false_answers() from public, anon, authenticated;
create trigger check_video_true_false_answers
before insert or update of answers on public.video_response_submissions
for each row execute function video_worksheet_internal.check_true_false_answers();

-- Preserve migration 080 matching for all other video questions.
create or replace function video_worksheet_internal.match_mcq_answer_with_context(
  student_answer text,
  correct_answer text,
  question_prompt text default null,
  accepted_variants jsonb default null
)
returns boolean language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  norm_stu text;
  variant_val text;
  derived text[];
  tok text;
begin
  if question_prompt ~* '^\[type:\s*true_false(_correction)?\]' then
    return case split_part(student_answer, E'\n', 1)
      when 'True' then lower(btrim(correct_answer)) in ('true', 't', 'đúng')
      when 'False' then lower(btrim(correct_answer)) in ('false', 'f', 'sai')
      else false end;
  end if;

  if video_worksheet_internal.match_mcq_answer(student_answer, correct_answer) then
    return true;
  end if;

  norm_stu := video_worksheet_internal.normalize_mcq_token(student_answer);
  if norm_stu = '' then
    return false;
  end if;

  if accepted_variants is not null and jsonb_typeof(accepted_variants) = 'array' then
    for variant_val in select jsonb_array_elements_text(accepted_variants) loop
      if video_worksheet_internal.normalize_mcq_token(variant_val) = norm_stu then
        return true;
      end if;
    end loop;
  end if;

  if question_prompt is not null and btrim(question_prompt) <> '' then
    for tok in select unnest(regexp_split_to_array(coalesce(correct_answer, ''), '[|/]')) loop
      if btrim(tok) = '' then
        continue;
      end if;
      derived := video_worksheet_internal.derive_prompt_collocation_variants(question_prompt, tok);
      if norm_stu = any(derived) then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;
