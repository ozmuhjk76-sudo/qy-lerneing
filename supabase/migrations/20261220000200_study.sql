create schema qy_study;
revoke all on schema qy_study from public, anon, authenticated;
grant usage on schema qy_study to authenticated;
create table qy_study.program (
 id uuid primary key references public.qy_courses(id), title_en text not null,
 total int not null check(total>=1)
);
create table qy_study.unit (
 id uuid primary key references public.qy_course_lessons(id), course uuid not null references qy_study.program(id),
 pos int not null check(pos>=1), parts jsonb not null, questions jsonb not null, solution jsonb not null,
 unique(course,pos),check(jsonb_array_length(questions)=3 and jsonb_array_length(solution)=3)
);
create table qy_study.names (
 student uuid primary key references auth.users(id), ar text not null, en text not null
);
create table qy_study.progress (
 student uuid references auth.users(id), lesson uuid references qy_study.unit(id),
 attempts int not null default 0, last_try timestamptz, passed timestamptz,primary key(student,lesson)
);
create table qy_study.award (
 student uuid references auth.users(id), course uuid references qy_study.program(id),
 serial uuid not null unique default gen_random_uuid(), issued date not null default (now() at time zone 'Asia/Aden')::date,
 ar text not null,en text not null,title_ar text not null,title_en text not null,
 primary key(student,course)
);
do $$ declare t text;begin
 foreach t in array array['program','unit','names','progress','award'] loop
 execute format('alter table qy_study.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema qy_study from public,anon,authenticated;
insert into qy_study.names(student,ar,en)
select id,trim(coalesce(raw_user_meta_data->>'name_ar','')),trim(coalesce(raw_user_meta_data->>'name_en',''))
from auth.users where id in (select user_id from public.qy_course_requests where status='approved');
create function qy_study.capture_names() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='approved' then
 insert into qy_study.names(student,ar,en)
 select id,trim(coalesce(raw_user_meta_data->>'name_ar','')),trim(coalesce(raw_user_meta_data->>'name_en',''))
 from auth.users where id=new.user_id on conflict do nothing;
 end if;
 return new;
end $$;
create trigger qy_capture_names after insert or update of status on public.qy_course_requests
for each row execute function qy_study.capture_names();

create function qy_study.can_open(p_lesson uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (exists(select 1 from public.qy_admins where user_id=auth.uid()) or exists(
 select 1 from public.qy_course_lessons l join public.qy_course_sections s on s.id=l.section_id
 join public.qy_courses c on c.id=s.course_id join public.qy_course_requests r on r.specialty=c.specialty and r.course=c.title
 left join qy_study.unit u on u.id=l.id
 where l.id=p_lesson and r.user_id=auth.uid() and r.status='approved' and c.is_published
 and coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')<>'true'
 and ((u.id is null and not exists(select 1 from qy_study.program g where g.id=c.id))
 or (u.course=c.id and u.pos-1=(select count(*) from qy_study.progress p join qy_study.unit x on x.id=p.lesson where p.student=auth.uid() and p.passed is not null and x.course=u.course and x.pos<u.pos)))
 ))
$$;
create policy qy_sequential_lessons on public.qy_course_lessons as restrictive for select to authenticated using(qy_study.can_open(id));
create policy qy_sequential_files on public.qy_course_files as restrictive for select to authenticated using(qy_study.can_open(lesson_id));

create function qy_study.valid_names(a text,b text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(a) between 2 and 150 and length(b) between 2 and 150
 and a ~ '[ء-ي]' and b ~ '[A-Za-z]' and a !~ '[^ء-يً-ْ .''-]' and b !~ '[^A-Za-z .''-]',false)
$$;

create function qy_study.learn(p_course uuid,p_lesson uuid,p_answers jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); g qy_study.program; u qy_study.unit; pr qy_study.progress;
 n qy_study.names; a qy_study.award; title text; done int; score int; result text; outline jsonb;
begin
 if me is null or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege; end if;
 select c.title into title from public.qy_course_requests r join public.qy_courses c on c.specialty=r.specialty and c.title=r.course
 where r.user_id=me and r.status='approved' and c.id=p_course and c.is_published for share of r,c;
 if not found then raise insufficient_privilege; end if;
 select * into g from qy_study.program where id=p_course;
 if not found then return null;end if;
 select * into n from qy_study.names where student=me for update;
 if p_answers is not null then
  select * into u from qy_study.unit where id=p_lesson and course=p_course;
  if not found or not qy_study.can_open(p_lesson) then raise insufficient_privilege;end if;
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>3 or exists(select 1 from jsonb_array_elements(p_answers) z where z not in ('0'::jsonb,'1'::jsonb,'2'::jsonb)) then raise exception 'invalid answers';end if;
  insert into qy_study.progress(student,lesson) values(me,p_lesson) on conflict do nothing;
  select * into pr from qy_study.progress where student=me and lesson=p_lesson for update;
  if pr.passed is not null then result:='passed';
  elsif pr.last_try>clock_timestamp()-interval '10 seconds' then result:='wait';
  else
   select count(*) into score from generate_series(0,2) j where p_answers->j=u.solution->j;
   update qy_study.progress set attempts=attempts+1,last_try=clock_timestamp(),passed=case when score=3 then now() end where student=me and lesson=p_lesson;
   result:=case when score=3 then 'passed' else 'retry' end;
  end if;
 end if;
 select count(p.passed),jsonb_agg(jsonb_build_object('id',x.id,'title',l.title,'pos',x.pos,'passed',p.passed is not null) order by x.pos)
 into done,outline from qy_study.unit x join public.qy_course_lessons l on l.id=x.id
 left join qy_study.progress p on p.lesson=x.id and p.student=me where x.course=p_course;
 if done=g.total and qy_study.valid_names(n.ar,n.en) then
  insert into qy_study.award(student,course,ar,en,title_ar,title_en)
  values(me,p_course,n.ar,n.en,title,g.title_en) on conflict do nothing returning * into a;
  if found then insert into qy_network.audit(actor,subject,action,detail) values(me,a.serial::text,'course.completed',title);
  else select * into a from qy_study.award where student=me and course=p_course;end if;
 end if;
 select * into u from qy_study.unit where course=p_course and pos=least(done+1,g.total);
 return jsonb_build_object('total',g.total,'done',done,'outline',outline,'result',result,'score',score,
 'questions',case when done<g.total then u.questions end,
 'content',(select jsonb_object_agg(x.id::text,x.parts) from qy_study.unit x where x.course=p_course and x.pos<=done+1),
 'names_ok',qy_study.valid_names(n.ar,n.en),'award',case when a.serial is not null then to_jsonb(a)-'student'-'course' end);
end $$;
create function public.qy_lesson_progress(p_course uuid,p_lesson uuid default null,p_answers jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$select qy_study.learn(p_course,p_lesson,p_answers)$$;
create function qy_study.review(p_student uuid,p_ar text,p_en text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();n qy_study.names; cert qy_study.award; done int;
begin
 if me is null or not exists(select 1 from public.qy_admins where user_id=me) then raise insufficient_privilege;end if;
 select * into n from qy_study.names where student=p_student for update;
 if not found then raise exception 'no approved record';end if;
 if p_ar is not null or p_en is not null then
  if not qy_study.valid_names(trim(p_ar),trim(p_en)) then raise exception 'invalid script';end if;
  update qy_study.names set ar=trim(p_ar),en=trim(p_en) where student=p_student returning * into n;
  update qy_study.award set ar=n.ar,en=n.en where student=p_student;
  insert into qy_network.audit(actor,action,subject,detail) values(me,'certificate.names',p_student::text,'مراجعة اسم الشهادة باللغتين');
 end if;
 select a.* into cert from qy_study.award a where a.student=p_student order by issued desc limit 1;
 select count(*) into done from qy_study.progress where student=p_student and passed is not null;
 return jsonb_build_object('ar',n.ar,'en',n.en,'valid',qy_study.valid_names(n.ar,n.en),'done',done,'serial',cert.serial,'issued',cert.issued);
end $$;
create function public.qy_award_review(p_student uuid,p_ar text default null,p_en text default null)
returns jsonb language sql security invoker set search_path='' as $$select qy_study.review(p_student,p_ar,p_en)$$;
revoke execute on all functions in schema qy_study from public,anon,authenticated;
revoke execute on function public.qy_lesson_progress(uuid,uuid,jsonb),public.qy_award_review(uuid,text,text) from public,anon,authenticated;
grant execute on function qy_study.can_open(uuid),qy_study.learn(uuid,uuid,jsonb),qy_study.review(uuid,text,text),public.qy_lesson_progress(uuid,uuid,jsonb),public.qy_award_review(uuid,text,text) to authenticated;
create function qy_study.offer(p_specialty text,p_title text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.qy_courses c where c.is_published and c.specialty=p_specialty and c.title=p_title)
$$;
revoke execute on function qy_study.offer(text,text) from public,anon;
grant execute on function qy_study.offer(text,text) to authenticated;
create policy qy_available_for_purchase on public.qy_course_requests as restrictive for insert to authenticated
with check(qy_study.offer(specialty,course));
notify pgrst, 'reload schema';
