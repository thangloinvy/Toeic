-- Run on disposable local Supabase only. Names and PINs are fictional.
begin;
do $$
declare teacher uuid := gen_random_uuid(); learner uuid := gen_random_uuid(); peer uuid := gen_random_uuid(); mapping uuid := gen_random_uuid();
begin
  insert into auth.users(id) values (teacher);
  insert into public.students(id,teacher_id,name,pin_code)
    values (learner,teacher,'Paraphrase QA A','068001'),(peer,teacher,'Paraphrase QA B','068002');
  insert into public.paraphrase_mappings(id,teacher_id,source_phrase,target_phrase)
    values (mapping,teacher,'put off','defer');
  perform set_config('test.paraphrase_learner',learner::text,true);
  perform set_config('test.paraphrase_peer',peer::text,true);
  perform set_config('test.paraphrase_mapping',mapping::text,true);
end; $$;
set local role anon;
do $$
declare learner uuid := current_setting('test.paraphrase_learner')::uuid;
  peer uuid := current_setting('test.paraphrase_peer')::uuid;
  mapping uuid := current_setting('test.paraphrase_mapping')::uuid;
  token text; result public.student_paraphrase_srs;
begin
  perform set_config('request.headers','{}',true);
  if exists (select 1 from public.paraphrase_mappings where id=mapping) then
    raise exception 'Anonymous library read without a student session was allowed';
  end if;
  begin
    perform public.set_paraphrase_srs_pin(learner,mapping,true);
    raise exception 'Anonymous mutation without a session was allowed';
  exception when others then
    if sqlerrm not like 'UNAUTHORIZED_STUDENT_ACCESS:%' then raise; end if;
  end;
  token := public.login_student_hub('068001')->>'session_token';
  if nullif(token,'') is null then raise exception 'No valid student token issued'; end if;
  perform set_config('request.headers',jsonb_build_object('x-student-token',token)::text,true);
  if not exists (select 1 from public.paraphrase_mappings where id=mapping) then
    raise exception 'Valid student session could not read the shared library';
  end if;
  perform public.set_paraphrase_srs_pin(learner,mapping,true);
  select * into result from public.record_paraphrase_srs_review(learner,mapping,'easy',2);
  if result.interval_days<>2 or result.student_id<>learner then raise exception 'Incorrect SRS hint cap'; end if;
  begin
    perform public.record_paraphrase_srs_review(peer,mapping,'easy');
    raise exception 'Cross-student RPC was allowed';
  exception when others then
    if sqlerrm not like 'UNAUTHORIZED_STUDENT_ACCESS:%' then raise; end if;
  end;
  begin
    update public.student_paraphrase_srs set next_review_at=now() where student_id=learner;
    raise exception 'Direct SRS update was allowed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.headers','{}',true);
  token := public.login_student_hub('068002')->>'session_token';
  if nullif(token,'') is null then raise exception 'No valid peer token issued'; end if;
  perform set_config('request.headers',jsonb_build_object('x-student-token',token)::text,true);
  if exists (select 1 from public.student_paraphrase_srs where student_id=learner) then
    raise exception 'Cross-student SRS read was allowed';
  end if;
end;
$$;
rollback;
