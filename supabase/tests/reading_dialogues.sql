begin;
do $$
declare
  owner_id uuid:=gen_random_uuid(); pupil uuid:=gen_random_uuid(); book uuid:=gen_random_uuid();
  chapter uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  data jsonb;
begin
  insert into auth.users(id) values(owner_id);
  insert into public.students(id,teacher_id,name,pin_code,is_test_student)
    values(pupil,owner_id,'Test reader','092001',true);
  insert into public.reading_books(id,teacher_id,title,status,show_answers_after_submit)
    values(book,owner_id,'The Call of the Wild','published',true);
  insert into public.reading_sections(id,book_id,category,title,sort_order,is_unlocked)
    values(chapter,book,'chapter_check','After Reading',1,true);
  insert into public.reading_activities(id,section_id,sort_order,title,instruction,activity_type,payload,answer_key,teacher_reference)
    values(a,chapter,6,'Activity 4 — Part A','Order the conversation','ordering',
      '{"items":[{"id":"1","speaker":"Hal","text":"Hal: Hello"},{"id":"2","text":"[Mercedes] Hi"}]}','["2","1"]','secret'),
      (b,chapter,7,'Activity 4 — Part B','Name the speakers','multiple_choice',
      '{"items":[{"id":"a","prompt":"Hello","options":[{"id":"h","text":"Hal","hint":"secret"},{"id":"m","text":"Mercedes"}]},{"id":"b","prompt":"Hi","options":[{"id":"h","text":"Hal"},{"id":"m","text":"Mercedes"}]}]}',
      '{"a":"h","b":"m"}','secret'),
      (other,chapter,8,'Activity 5','Other','ordering','{"items":[{"id":"a"},{"id":"b"}]}','["a","b"]',null);
  data:=public.get_reading_book_detail('092001',book)->'activities';
  if data::text like '%secret%' or data#>>'{0,payload,items,0,text}' is distinct from 'Hello'
    or data#>>'{0,dialogue_solved}' is not null then raise exception 'Leaked before submission'; end if;
  if delivery_internal.dialogue_prompt('{"items":[{"id":"q","text":"Wait here: I will be back."}]}','text')
    #>>'{items,0,text}' is distinct from 'Wait here: I will be back.' then raise exception 'Line truncated'; end if;
  for i in 1..12 loop
    if public.check_reading_dialogue(book,a,'["1","2"]','{"a":"h","b":"m"}','092001') or
       public.check_reading_dialogue(book,a,'["2","1"]','{"a":"h"}','092001') or
       not public.check_reading_dialogue(book,a,'["2","1"]','{"b":"m","a":"h"}','092001')
       then raise exception 'Unexpected verdict'; end if;
  end loop;
  if exists(select from public.reading_submissions where student_id=pupil) then raise exception 'Trial became submission'; end if;
  perform public.save_student_reading_section('092001',book,chapter,
    jsonb_build_object(a::text,'["2","1"]'::jsonb,b::text,'{"b":"h","a":"h"}'::jsonb),'submitted');
  data:=public.get_reading_book_detail('092001',book)->'activities';
  if data::text like '%secret%' or data#>>'{0,payload,items,0,text}' is distinct from 'Hello'
    or data#>>'{0,payload,items,1,text}' is distinct from 'Hi' or data#>'{0,payload,items,0}'?'speaker'
    or data#>'{0,dialogue_solved}' is distinct from 'false'::jsonb
    or data#>'{0,answer_key}' is distinct from 'null'::jsonb or data#>'{1,answer_key}' is distinct from 'null'::jsonb
    or data#>'{2,answer_key}' is distinct from '["a","b"]'::jsonb then raise exception 'Unexpected detail %',data; end if;
  if not public.check_reading_dialogue(book,a,'["2","1"]','{"a":"h","b":"m"}','092001') or
    (select answers->b::text->>'b' from public.reading_submissions where student_id=pupil) is distinct from 'h'
    then raise exception 'Practice changed submitted work'; end if;
  update public.reading_books set show_answers_after_submit=false where id=book;
  data:=public.get_reading_book_detail('092001',book)->'activities';
  if data#>>'{0,dialogue_solved}' is not null or data#>>'{0,answer_key}' is not null
    or data#>>'{1,answer_key}' is not null then raise exception 'Hidden review exposed'; end if;
  update public.reading_sections set is_unlocked=false where id=chapter;
  begin
    perform public.check_reading_dialogue(book,a,'[]','{}','092001');
    raise exception 'Locked exercise was checked';
  exception when others then if sqlerrm<>'Không thể kiểm tra hội thoại này.' then raise; end if; end;
  if has_function_privilege('anon','delivery_internal.reading_dialogues(uuid)','execute') then raise exception 'Public helper'; end if;
end;
$$;
rollback;
