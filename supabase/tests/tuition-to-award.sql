-- Synthetic catalog walkthrough. This file must always roll back.
begin;
do $tests$
declare viewer uuid;staff uuid;c uuid;first_id uuid;later uuid;other uuid;info jsonb;cert jsonb;item record;bad jsonb;u record;
 i int:=0; d jsonb;
begin
 select user_id into strict staff from public.qy_admins limit 1;
 if has_table_privilege('authenticated','qy_study.unit','select') or has_function_privilege('anon','public.qy_lesson_progress(uuid,uuid,jsonb)','execute') then raise exception 'grant leak';end if;
 for u in select id,title,specialty,price_usd from public.qy_courses where is_published order by specialty loop
  viewer:=gen_random_uuid(); c:=u.id; i:=i+1;
  if u.price_usd<>100 then raise exception 'unexpected tuition';end if;
  perform set_config('request.jwt.claim.sub','',true);
  insert into auth.users(id,raw_user_meta_data) values(viewer,'{}');
  insert into public.qy_members(user_id,member_no) overriding system value values(viewer,998800+i);
  insert into public.qy_identity_requests(user_id,id_type,id_number) values(viewer,'passport','test-only');
  insert into storage.objects(bucket_id,name) values('qy-identity',viewer::text||'/id.jpg'),('qy-identity',viewer::text||'/selfie.jpg'),('qy-receipts',viewer::text||'/receipt.jpg');
  d:='{"full_name":"Test Learner","dob":"2000-05-02","phone":"12345678","country":"YE","confirmation":"yes","provider":"kuraimi","usd":100,"reported":50000,"currency":"YER"}'::jsonb
     ||jsonb_build_object('specialty',u.specialty,'course',u.title);
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  execute 'set local role authenticated';
  begin perform public.qy_submit_invoice(d||'{"usd":50}'::jsonb);raise exception 'stale accepted';exception when sqlstate 'QY002' then null;end;
  perform public.qy_submit_invoice(d);
  begin perform public.qy_lesson_progress(c);raise exception 'pending access';exception when insufficient_privilege then null;end;
  execute 'reset role';
  if not exists(select from qy_billing.invoice where student=viewer and usd=100) then raise exception 'wrong amount';end if;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  update public.qy_course_requests set status='approved' where user_id=viewer;
  select id into first_id from qy_study.unit where course=c and pos=1;
  select id into later from qy_study.unit where course=c and pos=2;
  select id into other from qy_study.program where id<>c limit 1;
  
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  execute 'set local role authenticated';
  if (select count(*) from public.qy_course_lessons)<>1 or exists(select 1 from public.qy_course_files where lesson_id<>first_id) or not exists(select 1 from public.qy_course_files where lesson_id=first_id) then raise exception 'file isolation';end if;
  info:=public.qy_lesson_progress(c);
  if info->>'done'<>'0' or info->'content' ? later::text or info->>'award' is not null or info::text like '%solution%' then raise exception 'outline';end if;
  begin perform public.qy_lesson_progress(c,later,'[0,0,0]');raise exception 'skipped';exception when insufficient_privilege then null;end;
  begin perform public.qy_lesson_progress(other);raise exception 'wrong course';exception when insufficient_privilege then null;end;
  begin perform public.qy_award_review(viewer);raise exception 'not admin';exception when insufficient_privilege then null;end;
  begin perform public.qy_lesson_progress(c,first_id,'[0,1]');raise exception 'invalid accepted';exception when raise_exception then if sqlerrm<>'invalid answers' then raise;end if;end;
  execute 'reset role';

 perform set_config('request.jwt.claim.sub',staff::text,true);
 execute 'set local role authenticated';
 if (select count(*) from public.qy_course_lessons)<24 then raise exception 'manager locked';end if;
 perform public.qy_award_review(viewer,'طالب الاختبار','QA Student');
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 execute 'set local role authenticated';
 if exists(select 1 from public.qy_course_files) then raise exception 'no purchase';end if;
 begin perform public.qy_lesson_progress(c);raise exception 'unapproved';exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',viewer::text,true);
 for item in select * from qy_study.unit where course=c order by pos loop
  execute 'set local role authenticated';
  if item.pos=1 then
   bad:=jsonb_set(item.solution,'{0}',to_jsonb(((item.solution->>0)::int+1)%3));
   info:=public.qy_lesson_progress(c,item.id,bad);
   if info->>'result'<>'retry' or info->>'score'<>'2' or exists(select 1 from public.qy_course_files where lesson_id=later) then raise exception 'wrong answer';end if;
   if public.qy_lesson_progress(c,item.id,item.solution)->>'result'<>'wait' then raise exception 'cooldown';end if;
   execute 'reset role';
   update qy_study.progress set last_try=now()-interval '1 minute' where student=viewer and lesson=item.id;
   execute 'set local role authenticated';
  end if;
  info:=public.qy_lesson_progress(c,item.id,item.solution);
  if (info->>'done')::int<>item.pos or (select count(*) from public.qy_course_lessons)<>least(item.pos+1,6) then raise exception 'incorrect progression';end if;
  if item.pos<6 and info->>'award' is not null then raise exception 'awarded early';end if;
  execute 'reset role';
 end loop;
 cert:=info->'award';
 if cert->>'ar' is distinct from 'طالب الاختبار' or cert->>'en' is distinct from 'QA Student' or cert->>'serial' is null then raise exception 'certificate';end if;
 execute 'set local role authenticated';
 if public.qy_lesson_progress(c)->'award' is distinct from cert then raise exception 'duplicated';end if;
 execute 'reset role';
 if (select count(*) from qy_study.award where student=viewer and course=c)<>1 then raise exception 'not unique';end if;

 end loop;
 if i<>6 then raise exception 'course count %',i;end if;
end $tests$;
select count(*) as certificates,count(distinct course) as courses,count(distinct serial) as serials
from qy_study.award where student in(select user_id from public.qy_members where member_no between 998801 and 998806);
rollback;
