begin;
-- Rollback-only test. Explicit test member numbers do not advance the live member sequence.
do $$
declare x uuid;i int; a uuid:=(select user_id from public.qy_admins limit 1); alias_id uuid;
begin
 perform set_config('test.boss',a::text,true);
 for i in 1..14 loop
  if i=11 then continue;end if;
  x:=gen_random_uuid();perform set_config('test.p'||i,x::text,true);
  insert into auth.users(id,raw_user_meta_data) values(x,'{}');
  insert into public.qy_members(user_id,member_no) overriding system value values(x,990000+i);
  if i<8 then
   alias_id:=gen_random_uuid();perform set_config('test.alias'||i,alias_id::text,true);
   insert into auth.users(id,raw_app_meta_data) values(alias_id,'{"qy_partner_only":true}');
   insert into public.qy_partner_credentials(user_id,partner_auth_id) values(x,alias_id);
  end if;
  if i>1 then
   insert into qy_network.referrals(customer,referrer) values(x,current_setting('test.p1')::uuid);
   if i<>8 then update qy_network.branches set student_id=x where sponsor_id=current_setting('test.p'||(i/2))::uuid and side=case when i%2=0 then 'left' else 'right' end;end if;
  end if;
  if i>=8 then
   insert into public.qy_identity_requests(user_id,id_type,id_number) values(x,'passport','qa-only');
   insert into storage.objects(bucket_id,name) values('qy-identity',x::text||'/id.jpg'),('qy-identity',x::text||'/selfie.jpg'),('qy-receipts',x::text||'/receipt.jpg');
   perform set_config('request.jwt.claim.sub',x::text,true);
   perform public.qy_submit_invoice('{"full_name":"Test Customer","dob":"2000-05-02","phone":"12345678","country":"YE","confirmation":"yes","provider":"kuraimi","specialty":"DA","course":"أساسيات تحليل البيانات","usd":100,"reported":50000,"currency":"YER"}');
   perform set_config('request.jwt.claim.sub',a::text,true);
   update public.qy_course_requests set status='approved' where user_id=x;
  end if;
 end loop;
end $$;
set local role authenticated;
do $$
declare r jsonb; data jsonb; i int; p uuid:=current_setting('test.p1')::uuid;
begin
 if has_function_privilege('anon','public.qy_binary(text,jsonb)','execute') or has_table_privilege('authenticated','qy_network.wallet_transactions','insert') then raise exception 'guest/ledger';end if;
 perform set_config('request.jwt.claim.sub',current_setting('test.p8'),true);
 begin perform public.qy_binary('desk');raise exception 'student';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('test.alias1'),true);
 r:=public.qy_binary('desk');
 if r->'wallet'->>'earned' is distinct from '0' or r->>'rank'<>'Partner' then raise exception 'signup rewards';end if;
 begin perform public.qy_binary('enable');raise exception 'partner escalation';exception when insufficient_privilege then null;end;
 perform public.qy_binary('place','{"target":"qy990008","parent":"qy990004","side":"left"}');
 begin perform public.qy_binary('place','{"target":"qy990008","parent":"qy990005","side":"right"}');raise exception 'duplicate';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('test.alias2'),true);
 begin perform public.qy_binary('desk','{"focus":"qy990003"}');raise exception 'sibling data';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('test.boss'),true);
 begin perform public.qy_binary('place','{"target":"qy990001","parent":"qy990005","side":"right","referrer":"qy990002"}');raise exception 'cycle';exception when insufficient_privilege then null;end;
 perform public.qy_binary('configure','{"first_n":1,"second_n":3,"cap_pct":90,"cadence":"week","reserve":0,"first_pay":14000,"second_pay":14000}');
 r:=public.qy_binary('admin');
 begin perform public.qy_binary('enable',jsonb_build_object('verified','yes','snapshot',r->'total','settings',r->'settings'));raise exception 'unverified activation';exception when raise_exception then if sqlerrm='unverified activation' then raise;end if;end;
 foreach i in array array[8,12,9,10,13,14] loop
  r:=public.qy_binary('admin');
  select jsonb_build_object('invoice',z->>'invoice','gross',50000,'costs',500,'target',z->>'code','external','yes') into strict data from jsonb_array_elements(r->'sales') z where z->>'code'='qy'||(990000+i)::text;
  perform public.qy_binary('qualify',data);
  begin perform public.qy_binary('qualify',data);raise exception 'duplicate sale';exception when unique_violation then null;end;
  if i=12 then
   r:=public.qy_binary('admin');
   if (r->'total'->>'liability')::int<>0 then raise exception 'off switch';end if;
   perform public.qy_binary('enable',jsonb_build_object('verified','yes','snapshot',r->'total','settings',r->'settings'));
  end if;
  if i in (12,10,14) then
   perform set_config('request.jwt.claim.sub',current_setting('test.alias1'),true);
   r:=public.qy_binary('desk');
   if (r->'wallet'->>'pending')::int<>(case when i=14 then 28000 else 14000 end) or (r->'wallet'->>'available')::int<>0 then raise exception 'wrong pairing %',i;end if;
   if i=10 and r->'legs'->'left'->>'remaining'<>'2' then raise exception 'carry';end if;
   perform set_config('request.jwt.claim.sub',current_setting('test.boss'),true);
  end if;
 end loop;
 perform public.qy_binary('report');
end$$;
reset role;
update qy_network.commissions set booked=now()-interval '10 days' where owner_id=current_setting('test.p1')::uuid;
set local role authenticated;
do $$
declare r jsonb;rid uuid:=gen_random_uuid();args jsonb;
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.boss'),true);
 perform public.qy_binary('settle','{"verified":"yes"}');
 perform set_config('request.jwt.claim.sub',current_setting('test.alias1'),true);
 args:=jsonb_build_object('id',rid,'beneficiary','Demo','country','YE','method','kuraimi','amount',20000);
 begin perform public.qy_finance('request',args||'{"method":"mg"}'::jsonb);raise exception 'incompatible domestic method';exception when sqlstate 'QY003' then null;end;
 begin perform public.qy_finance('request',args||'{"country":"SA"}'::jsonb);raise exception 'incompatible foreign method';exception when sqlstate 'QY003' then null;end;
 begin perform public.qy_finance('request',args||'{"country":"ZZ","method":"wu"}'::jsonb);raise exception 'unknown country';exception when sqlstate 'QY003' then null;end;
 begin
  if public.qy_finance('request',args||'{"country":"SA","method":"wu"}'::jsonb)->>'ok' is distinct from 'true' then raise exception 'wu';end if;
  raise exception using errcode='QT001';
 exception when sqlstate 'QT001' then null;end;
 begin
  if public.qy_finance('request',args||'{"country":"AE","method":"mg"}'::jsonb)->>'ok' is distinct from 'true' then raise exception 'mg';end if;
  raise exception using errcode='QT001';
 exception when sqlstate 'QT001' then null;end;
 if public.qy_finance('request',args)->>'ok' is distinct from 'true' or public.qy_finance('request',args)->>'ok' is distinct from 'true' then raise exception 'withdrawal';end if;
 if public.qy_finance('wallet')->'balance'->>'available'<>'8000' then raise exception 'hold';end if;
 perform set_config('request.jwt.claim.sub',current_setting('test.boss'),true);
 perform public.qy_finance('review',jsonb_build_object('id',rid,'status','approved'));
 perform public.qy_finance('review',jsonb_build_object('id',rid,'status','paid','reference','synthetic'));
 perform public.qy_binary('refund','{"target":"qy990008","reason":"synthetic"}');
 perform set_config('request.jwt.claim.sub',current_setting('test.alias1'),true);
 r:=public.qy_binary('desk');
 if r->'wallet'->>'paid'<>'20000' or (r->'wallet'->>'available')::int>=0 or (r->>'stage')::int>1 then raise exception 'refund, debt';end if;
 if public.qy_finance('request',args||jsonb_build_object('id',gen_random_uuid()))->>'error' is null then raise exception 'debt withdrawal';end if;
end$$;
reset role;
select count(*) sales,count(*) filter(where refunded is not null) refunds,
 (select count(*) from qy_network.commissions where reversed is not null) reversals,
 (select count(*) from qy_network.volume_points) points,
 bool_and(s.cap>=(select sum(charge) from qy_network.volume_points v where v.customer=s.customer)) caps_ok
 from qy_network.qualified_sales s where customer in(select user_id from public.qy_members where member_no between 990008 and 990014);
rollback;
