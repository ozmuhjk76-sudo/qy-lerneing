-- Run only in an isolated transaction with at least one fresh approved fixture.
begin;
do $tests$
declare viewer uuid;staff uuid;c uuid;first_id uuid;later uuid;other uuid;info jsonb;cert jsonb;item record;bad jsonb;u record;
begin
 select user_id into staff from public.qy_admins limit 1;
 if staff is null then raise exception 'no manager';end if;
 if has_table_privilege('authenticated','qy_study.unit','select') or has_function_privilege('anon','public.qy_lesson_progress(uuid,uuid,jsonb)','execute') then raise exception 'grant leak';end if;
 for u in select r.user_id, c0.id from public.qy_course_requests r join public.qy_courses c0 on c0.title=r.course and c0.specialty=r.specialty where r.status='approved' loop
  viewer:=u.user_id;c:=u.id;
  select id into first_id from qy_study.unit where course=c and pos=1;
  select id into later from qy_study.unit where course=c and pos=2;
  select id into other from qy_study.program where id<>c limit 1;
  if exists(select 1 from qy_study.progress where student=viewer) then continue;end if;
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
 end loop;
 if viewer is null then raise exception 'no fixture';end if;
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
end $tests$;
rollback;
