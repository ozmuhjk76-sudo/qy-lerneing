-- Run as one transaction on a database containing the academy and the network migration.
-- The fixture creates no email addresses, passwords, payouts or persistent records.
begin;
do $test$
declare
  ids uuid[] := array[]::uuid[]; account uuid; ticket uuid; old_ticket uuid; spare uuid := gen_random_uuid();
  i integer; parent_idx integer; side_name text; expected bigint; office jsonb;
  member_base bigint := 800000000000 + floor(random()*10000000000)::bigint;
begin
  for i in 1..15 loop
    ids:=array_append(ids,gen_random_uuid());
    if i=1 then
      insert into auth.users(id) values(ids[i]);
    else
      parent_idx:=i/2; side_name:=case when i%2=0 then 'right' else 'left' end;
      select invite_id into strict ticket from qy_network.branches where sponsor_id=ids[parent_idx] and side=side_name;
      if public.qy_branch_invite(ticket)->>'side' is distinct from side_name then raise exception 'wrong invite side'; end if;
      insert into auth.users(id,raw_user_meta_data) values(ids[i],jsonb_build_object('qy_invite',ticket));
      if public.qy_branch_invite(ticket) is not null then raise exception 'used link still open'; end if;
    end if;
    insert into public.qy_members(user_id,member_no) overriding system value values(ids[i],member_base+i);
    insert into public.qy_course_requests(user_id,specialty,course,payment_method,payment_provider,status)
      values(ids[i],'AI','QA','bank','QA','pending');
    if i=3 then
      if (public.qy_network_office(ids[1],null,0)->>'earned')::int<>0 then raise exception 'registration or pending sale earned'; end if;
      if public.qy_renew_branch(ids[1],ticket) then raise exception 'pending purchase seat could be released'; end if;
    end if;
    update public.qy_course_requests set status='approved' where user_id=ids[i];
    if i<=7 then
      account:=gen_random_uuid();
      insert into auth.users(id,raw_app_meta_data) values(account,'{"qy_partner_only":true}');
      insert into public.qy_partner_credentials(user_id,partner_auth_id) values(ids[i],account);
    end if;
    expected:=case when i<3 then 0 when i<7 then 14000 when i<15 then 28000 else 42000 end;
    office:=public.qy_network_office(ids[1],null,0);
    if (office->>'earned')::int is distinct from expected then raise exception 'wrong total at purchase %',i; end if;
  end loop;
  if (office->'progress'->>'right')::int<>7 or (office->'progress'->>'left')::int<>7 or jsonb_array_length(office->'history')<>3 then
    raise exception 'wrong side totals or duplicate entries';
  end if;
  if public.qy_network_office(ids[2],member_base+3,0) is not null then raise exception 'foreign branch visible'; end if;
  if public.qy_network_office(ids[1],member_base+2,0)->'branches'->'right'->>'ticket' is not null then raise exception 'downline ticket visible'; end if;
  if public.qy_network_admin(ids[1],0) is not null then raise exception 'admin report visible to a partner'; end if;
  if public.qy_network_office(ids[15],null,0) is not null then raise exception 'retail student got a partner office'; end if;
  update public.qy_course_requests set status='rejected' where user_id in (ids[5],ids[7]);
  office:=public.qy_network_office(ids[1],null,0);
  if (office->>'earned')::int<>14000 or (office->'progress'->>'right')::int<3 or (office->'progress'->>'left')::int<3 then
    raise exception 'unbalanced tree incorrectly completed a level';
  end if;
  update public.qy_course_requests set status='approved' where user_id in (ids[5],ids[7]);
  update public.qy_course_requests set status='approved' where user_id=ids[5];
  office:=public.qy_network_office(ids[1],null,0);
  if (office->>'earned')::int<>42000 or (office->>'eventCount')::int<>7 then raise exception 'duplicate or missing reinstatement'; end if;
  if (public.qy_network_office(ids[1],null,1)->'history')<>'[]'::jsonb then raise exception 'ledger page overflow'; end if;
  perform set_config('request.jwt.claim.sub',(select partner_auth_id::text from public.qy_partner_credentials where user_id=ids[1]),true);
  if (public.qy_finance('wallet')->'balance'->>'available')::int<>42000 then raise exception 'balance'; end if;
  if public.qy_finance('request',jsonb_build_object('id',spare,'amount',50000))->>'error' is null then raise exception 'overdraft'; end if;
  for i in 1..2 loop
   perform public.qy_finance('request',jsonb_build_object('id',spare,'amount',14000,'country','YE','beneficiary','Test User','method','Test Bank'));
  end loop;
  if (public.qy_finance('wallet')->'balance'->>'available')::int<>28000 then raise exception 'duplicate hold'; end if;
  begin
   perform public.qy_finance('review',jsonb_build_object('id',spare,'status','approved'));
   raise exception 'partner accessed admin review';
  exception when insufficient_privilege then null;end;
  insert into public.qy_admins(user_id) values(ids[15]);
  perform set_config('request.jwt.claim.sub',ids[15]::text,true);
  if public.qy_finance('review',jsonb_build_object('id',spare,'status','paid','reference','QA'))->>'error' is null then raise exception 'skipped review';end if;
  perform public.qy_finance('review',jsonb_build_object('id',spare,'status','approved'));
  perform public.qy_finance('review',jsonb_build_object('id',spare,'status','paid','reference',spare));
  if (qy_network.balance(ids[1])->>'paid')::int<>14000 or (qy_network.balance(ids[1])->>'available')::int<>28000 then raise exception 'payout math';end if;
  if public.qy_finance('review',jsonb_build_object('id',spare,'status','paid','reference',spare))->>'error' is null then raise exception 'paid twice';end if;
  if jsonb_array_length(public.qy_finance('audit')->'rows')<2 then raise exception 'missing audit'; end if;
  if jsonb_array_length(public.qy_finance('members','{"filter":"partners"}')->'rows')<7 then raise exception 'member list';end if;
  insert into public.qy_courses(id,title,specialty,price_usd,is_published) values(ticket,'QA'||ticket,'AI',50,true);
  insert into public.qy_course_sections(id,course_id,title,sort_order) values(ticket,ticket,'QA',1);
  insert into public.qy_course_lessons(id,section_id,title,sort_order) values(ticket,ticket,'QA',1);
  insert into public.qy_course_files(id,lesson_id,file_type,file_name,file_size,object_key,storage_provider) values(ticket,ticket,'pdf','qa.pdf',1,'courses/'||ticket||'/qa.pdf','r2');
  update public.qy_course_requests set course='QA'||ticket where user_id=ids[10];
  execute 'set local role authenticated';
  update public.qy_course_requests set status='pending' where user_id=ids[14];
  if not found then raise exception 'admin cannot review order'; end if;
  begin
    update public.qy_course_requests set status='approved' where user_id=ids[14];
    raise exception 'approval without supporting documents succeeded';
  exception when raise_exception then
    if sqlerrm<>'Missing required purchase documents' then raise;end if;
  end;
  if not exists(select 1 from public.qy_course_files where id=ticket) then raise exception 'admin read';end if;
  perform set_config('request.jwt.claim.sub',ids[10]::text,true);
  if not exists(select 1 from public.qy_course_files where id=ticket) then raise exception 'student read';end if;
  perform set_config('request.jwt.claim.sub',ids[11]::text,true);
  if exists(select 1 from public.qy_course_files where id=ticket) then raise exception 'other student read';end if;
  update public.qy_course_requests set status='pending' where user_id=ids[11];
  if found then raise exception 'student changed own approval';end if;
  begin perform public.qy_finance('wallet'); raise exception 'student read wallet'; exception when insufficient_privilege then null;end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true);
  update public.qy_course_requests set status='pending' where user_id=ids[10];
  perform set_config('request.jwt.claim.sub',ids[10]::text,true);
  execute 'set local role authenticated';
  if exists(select 1 from public.qy_course_files where id=ticket) then raise exception 'pending read';end if;
  execute 'reset role';
  if has_table_privilege('anon','public.qy_course_files','select') or has_function_privilege('anon','public.qy_finance(text,jsonb)','execute') then raise exception 'guest privileges';end if;
  perform set_config('request.jwt.claim.sub','',true);
  update public.qy_course_requests set status='approved' where user_id=ids[14];
  update public.qy_course_requests set status='pending' where user_id=ids[1];
  if public.qy_network_office(ids[1],null,0) is not null or (select sum(amount_yer) from qy_network.level_entries where owner_id=ids[1])<>0 then
    raise exception 'ineligible sponsor retained new eligibility';
  end if;
  -- A new registration can claim an empty slot. A second cannot reuse its ticket.
  account:=gen_random_uuid();
  insert into auth.users(id) values(account);
  insert into public.qy_partner_credentials(user_id,partner_auth_id) values(ids[8],account);
  select invite_id into strict old_ticket from qy_network.branches where sponsor_id=ids[8] and side='left';
  insert into auth.users(id,raw_user_meta_data) values(spare,jsonb_build_object('qy_invite',old_ticket));
  begin
    insert into auth.users(id,raw_user_meta_data) values(gen_random_uuid(),jsonb_build_object('qy_invite',old_ticket));
    raise exception 'duplicate enrolment accepted';
  exception when raise_exception then
    if sqlerrm<>'QY invitation is unavailable' then raise; end if;
  end;
  if not public.qy_renew_branch(ids[8],old_ticket) or public.qy_branch_invite(old_ticket) is not null then raise exception 'rotation failed'; end if;
  if not exists(select 1 from auth.users where id=spare) then raise exception 'releasing a seat removed a student'; end if;
  if has_function_privilege('authenticated','public.qy_network_office(uuid,bigint,integer)','execute')
     or has_schema_privilege('anon','qy_network','usage') then raise exception 'client privileges are too broad'; end if;
end
$test$;
select 'passed' as partner_levels_test;
rollback;
