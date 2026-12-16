-- ============================================================================
-- Migration 059: Chuẩn hóa token chấm điểm tự động cho dạng bài Matching
-- Đồng bộ logic với normalizeMatchingToken & evaluateReadingActivity ở client.
-- Idempotent 100%, giữ nguyên chữ ký _compute_reading_section_evaluation(uuid, jsonb)
-- và quyền EXECUTE chỉ dành cho service_role.
-- ============================================================================

create or replace function public._compute_reading_section_evaluation(
  p_section_id uuid,
  p_answers jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_act record;
  v_student_ans jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_has_manual boolean := false;
  v_hits int;
  v_misses int;
  v_idx int;
  v_len int;
  v_kv record;
  v_norm_actual text;
  v_norm_variant text;
  v_norm_key text;
  v_raw_actual text;
  v_matched boolean;
begin
  for v_act in
    select id, activity_type, grading_mode, answer_key
    from public.reading_activities
    where section_id = p_section_id
  loop
    if v_act.grading_mode in ('manual', 'teacher_review') then
      v_has_manual := true;
      continue;
    end if;

    if v_act.grading_mode <> 'auto' or v_act.answer_key is null then
      continue;
    end if;

    v_student_ans := coalesce(p_answers -> (v_act.id::text), 'null'::jsonb);

    if v_act.activity_type in ('multi_select', 'text_highlight')
       and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        select count(*)::int into v_hits
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        select count(*)::int into v_misses
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where not exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        v_auto_score := v_auto_score + greatest(0, v_hits - v_misses);
      end if;

    elsif v_act.activity_type = 'ordering'
          and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        for v_idx in 0 .. (v_len - 1) loop
          if lower(trim(coalesce(v_student_ans ->> v_idx, ''))) = lower(trim(coalesce(v_act.answer_key ->> v_idx, '__none__'))) then
            v_auto_score := v_auto_score + 1;
          end if;
        end loop;
      end if;

    elsif v_act.activity_type = 'true_false'
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' and (v_student_ans -> v_kv.key) = v_kv.value then
          v_auto_score := v_auto_score + 1;
        end if;
      end loop;

    elsif v_act.activity_type = 'multiple_choice'
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each_text(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' then
          v_norm_actual := lower(trim(coalesce(v_student_ans ->> v_kv.key, '')));
          if v_norm_actual <> '' and v_norm_actual = lower(trim(coalesce(v_kv.value, ''))) then
            v_auto_score := v_auto_score + 1;
          end if;
        end if;
      end loop;

    elsif v_act.activity_type = 'matching'
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each_text(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' then
          v_raw_actual := v_student_ans ->> v_kv.key;
          if coalesce(trim(v_raw_actual), '') = '' then
            v_norm_key := lower(trim(regexp_replace(regexp_replace(trim(coalesce(v_kv.key, '')), '^[\(\[]+', ''), '[\)\]\.:]+$', '')));
            select s.value into v_raw_actual
            from jsonb_each_text(v_student_ans) as s(key, value)
            where lower(trim(regexp_replace(regexp_replace(trim(coalesce(s.key, '')), '^[\(\[]+', ''), '[\)\]\.:]+$', ''))) = v_norm_key
              and coalesce(trim(s.value), '') <> ''
            limit 1;
          end if;

          v_norm_actual := lower(trim(regexp_replace(regexp_replace(trim(coalesce(v_raw_actual, '')), '^[\(\[]+', ''), '[\)\]\.:]+$', '')));
          if v_norm_actual <> '' then
            v_matched := false;
            for v_norm_variant in
              select lower(trim(regexp_replace(regexp_replace(trim(coalesce(part, '')), '^[\(\[]+', ''), '[\)\]\.:]+$', '')))
              from regexp_split_to_table(coalesce(v_kv.value, ''), '\|') as part
            loop
              if v_norm_variant <> '' and v_norm_actual = v_norm_variant then
                v_matched := true;
                exit;
              end if;
            end loop;
            if v_matched then
              v_auto_score := v_auto_score + 1;
            end if;
          end if;
        end if;
      end loop;

    elsif v_act.activity_type in ('fill_word_bank', 'inline_choice')
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each_text(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' then
          v_norm_actual := regexp_replace(
            regexp_replace(
              replace(replace(lower(trim(coalesce(v_student_ans ->> v_kv.key, ''))), '’', ''''), '‘', ''''),
              '\s+',
              ' ',
              'g'
            ),
            '[.!]+$',
            ''
          );
          if v_norm_actual <> '' then
            v_matched := false;
            for v_norm_variant in
              select regexp_replace(
                regexp_replace(
                  replace(replace(lower(trim(part)), '’', ''''), '‘', ''''),
                  '\s+',
                  ' ',
                  'g'
                ),
                '[.!]+$',
                ''
              )
              from regexp_split_to_table(coalesce(v_kv.value, ''), '\|') as part
            loop
              if v_norm_variant <> '' and v_norm_actual = v_norm_variant then
                v_matched := true;
                exit;
              end if;
            end loop;
            if v_matched then
              v_auto_score := v_auto_score + 1;
            end if;
          end if;
        end if;
      end loop;
    end if;
  end loop;

  return jsonb_build_object(
    'auto_score', v_auto_score,
    'auto_total', v_auto_total,
    'has_manual', v_has_manual
  );
end;
$$;

revoke all on function public._compute_reading_section_evaluation(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._compute_reading_section_evaluation(uuid, jsonb) to service_role;

notify pgrst, 'reload schema';
