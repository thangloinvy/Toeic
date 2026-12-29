-- Merge "The Call of the Wild" Chapter 3 Part A (true_false) and Part B (short_answer)
-- into a single True / False & Correction activity using the new template.
-- Preserves the existing answer_key, items, and sample corrections.
-- Guarded to be 100% idempotent and a safe no-op on databases without this seed data.

do $$
declare
  v_section_id constant uuid := 'fe857255-2e34-406e-80fb-0a287dad2bd2';
  v_part_a_id  constant uuid := 'f2098040-4fb6-45dd-b418-ce202dfa5ae8';
  v_part_b_id  constant uuid := '8cd16d77-2a83-4bc5-a26d-78b40e5f9b0e';
  v_sample     text;
  v_line       text;
  v_match      text[];
  v_explanations jsonb := '{}'::jsonb;
  v_submission_count integer := 0;
begin
  -- Verify Part A exists in the expected section and is still true_false.
  if not exists (
    select 1
    from public.reading_activities
    where id = v_part_a_id
      and section_id = v_section_id
      and activity_type = 'true_false'
  ) then
    return;
  end if;

  -- Pull sample corrections from Part B if it still exists.
  select nullif(btrim(payload -> 'questions' -> 0 ->> 'sample_answer'), '')
    into v_sample
  from public.reading_activities
  where id = v_part_b_id
    and section_id = v_section_id
    and activity_type = 'short_answer';

  if found then
    -- Refuse to delete Part B if any student submission already exists for this section.
    select count(*)
      into v_submission_count
    from public.reading_submissions
    where section_id = v_section_id;

    if v_submission_count > 0 then
      raise exception 'Cannot merge Chapter 3 Part B automatically: % existing reading_submissions found for section %.',
        v_submission_count, v_section_id;
    end if;

    -- Parse numbered correction lines (e.g. "2. ...") into item_explanations keyed by item id.
    if v_sample is not null then
      foreach v_line in array regexp_split_to_array(v_sample, E'\r?\n') loop
        v_match := regexp_match(btrim(v_line), '^(\d+)\.\s*(.+)$');
        if v_match is not null and btrim(v_match[2]) <> '' then
          v_explanations := jsonb_set(
            v_explanations,
            array[v_match[1]],
            to_jsonb(btrim(v_match[2])),
            true
          );
        end if;
      end loop;
    end if;
  end if;

  -- Enable the True / False & Correction template on Part A while keeping answer_key intact.
  update public.reading_activities
     set title = 'Chapter 3',
         instruction = 'Read Chapter 3. Are these sentences true (T) or false (F)? Correct the false sentences.',
         payload = jsonb_set(
           coalesce(payload, '{}'::jsonb),
           '{require_false_reason}',
           'true'::jsonb,
           true
         ),
         item_explanations = v_explanations || coalesce(item_explanations, '{}'::jsonb),
         teacher_reference = coalesce(nullif(btrim(teacher_reference), ''), v_sample)
   where id = v_part_a_id
     and section_id = v_section_id;

  -- Remove the legacy split Part B activity.
  delete from public.reading_activities
   where id = v_part_b_id
     and section_id = v_section_id
     and activity_type = 'short_answer';
end;
$$;

notify pgrst, 'reload schema';
