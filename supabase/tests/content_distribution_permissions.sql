-- Isolated database only: check real role privileges, returning rows, ownership and rollback.
begin;
insert into auth.users(id) values
 ('84000000-0000-4000-8000-000000000001'),
 ('84000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000001',true);
insert into public.content_distributions(id, teacher_id, source_kind, source_id, status)
values ('84000000-0000-4000-8000-000000000003','84000000-0000-4000-8000-000000000001',
 'worksheet','84000000-0000-4000-8000-000000000004','draft') returning id;
update public.content_distributions set label='Fixture' where id='84000000-0000-4000-8000-000000000003';
do $$ begin
 if not exists (select 1 from public.content_distributions where id='84000000-0000-4000-8000-000000000003' and label='Fixture') then
  raise exception 'Owner cannot read or update distribution';
 end if;
end $$;
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists (select 1 from public.content_distributions where id='84000000-0000-4000-8000-000000000003') then
  raise exception 'Other teacher can read distribution';
 end if;
 update public.content_distributions set label='Unauthorized' where id='84000000-0000-4000-8000-000000000003';
 if found then raise exception 'Other teacher can update distribution'; end if;
 delete from public.content_distributions where id='84000000-0000-4000-8000-000000000003';
 if found then raise exception 'Other teacher can delete distribution'; end if;
 begin
  insert into public.content_distributions(teacher_id, source_kind, source_id)
  values ('84000000-0000-4000-8000-000000000001','worksheet','84000000-0000-4000-8000-000000000004');
  raise exception 'Other teacher can create distribution under owner';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$ begin
 if has_table_privilege('anon','public.content_distributions','SELECT,INSERT,UPDATE,DELETE') then
  raise exception 'Anonymous access to distribution table';
 end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','84000000-0000-4000-8000-000000000001',true);
delete from public.content_distributions where id='84000000-0000-4000-8000-000000000003' returning id;
rollback;
