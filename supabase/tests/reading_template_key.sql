-- Exercise the same masked projection the reader receives before submitting.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  pupil uuid := gen_random_uuid();
  book_id uuid := gen_random_uuid();
  chapter uuid := gen_random_uuid();
  pairs jsonb := '{"left_items":[{"id":"x"},{"id":"y"}],"right_items":[{"id":"a"},{"id":"b"}]}';
  events jsonb := '{"items":[{"id":"a"},{"id":"b"}]}';
  bank jsonb := events || '{"word_bank":["When","because"],"variant":"sentence_list"}'::jsonb;
  result jsonb;
  kinds text[];
begin
  insert into auth.users(id) values(owner_id);
  insert into public.students(id,teacher_id,name,pin_code,is_test_student)
    values(pupil,owner_id,'Test reader','091001',true);
  insert into public.reading_books(id,teacher_id,title,status,show_answers_after_submit)
    values(book_id,owner_id,'Reading templates','published',false);
  insert into public.reading_sections(id,book_id,category,title,sort_order,is_unlocked)
    values(chapter,book_id,'chapter_check','Chapter',1,true);
  insert into public.reading_activities(section_id,sort_order,instruction,activity_type,payload,answer_key)
    values (chapter,1,'Match','matching',pairs,'{"x":"(B)","y":"a"}'),
           (chapter,2,'Match','matching',pairs,'{"x":"b","y":"b"}'),
           (chapter,3,'Match','matching',pairs,'{"x":"a","y":"c"}'),
           (chapter,4,'Order','ordering',events,'["b","a"]'),
           (chapter,5,'Order','ordering',events,'["b","b"]'),
           (chapter,6,'Fill','fill_word_bank',bank,'{"a":"when | if","b":"because"}'),
           (chapter,7,'Fill','fill_word_bank',bank,'{"a":"when","b":"When."}'),
           (chapter,8,'Fill','fill_word_bank',bank,'{"a":"when","b":"although"}'),
           (chapter,9,'Fill','fill_word_bank',bank,null),
           (chapter,10,'Fill','fill_word_bank',bank,'{"a":"when"}');
  result := public.get_reading_book_detail('091001',book_id)->'activities';
  select array_agg(act->>'template_key_kind' order by (act->>'sort_order')::int) into kinds
    from jsonb_array_elements(result) act;
  if kinds is distinct from array['one_to_one','reusable','incompatible','permutation','incompatible',
    'bank','reusable','open_gap',null,'incompatible'] then raise exception 'Wrong template hints %',kinds; end if;
  if exists (select from jsonb_array_elements(result) act
    where act->'answer_key' is distinct from 'null'::jsonb or act->'item_explanations' <> '{}')
    or result::text like '%although%' then raise exception 'Leaked a solution'; end if;
  if has_function_privilege('anon','delivery_internal.reading_template_key_kind(text,jsonb,jsonb)','execute')
    then raise exception 'Internal helper is public'; end if;
end;
$$;
rollback;
