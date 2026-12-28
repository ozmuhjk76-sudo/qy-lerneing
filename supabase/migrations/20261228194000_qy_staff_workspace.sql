create schema qy_team;
revoke all on schema qy_team from public,anon,authenticated;
create table qy_team.items(id bigint generated always as identity primary key, created timestamptz default now(),updated timestamptz default now(), actor uuid,src text,dest text,kind text,body text not null,state text,ref bigint);
create index items_updated on qy_team.items(updated desc);
create table qy_team.chat(id bigint generated always as identity primary key, person uuid references auth.users on delete cascade, agent text,question text,answer text,at timestamptz default now());
create index person_chat on qy_team.chat(person,agent,id desc);
create table qy_team.quota(bucket text primary key,n int,t timestamptz);
create table qy_team.pulse(day date,route text,hits bigint,ms bigint,errors bigint,primary key(day,route));
alter table qy_team.items enable row level security;
alter table qy_team.chat enable row level security;
alter table qy_team.quota enable row level security;
alter table qy_team.pulse enable row level security;
revoke all on all tables in schema qy_team from public,anon,authenticated;
create function qy_team.allow_call(k text,period_s int,lim int) returns boolean language plpgsql set search_path='' as $$
declare hits int;
begin
 insert into qy_team.quota as q values(k,1,now()) on conflict(bucket) do update set
 n=case when q.t<=now()-make_interval(secs=>period_s) then 1 else q.n+1 end,
 t=case when q.t<=now()-make_interval(secs=>period_s) then now() else q.t end returning n into hits;
 return hits<=lim;
end$$;
create function public.qy_staff(op text,d jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();boss boolean:=exists(select from public.qy_admins where user_id=me);
 a text:=coalesce(d->>'agent','host');b text:=coalesce(d->>'target','dev');k text:=d->>'kind';
 who text:=coalesce(me::text,'guest');note text:=left(trim(d->>'body'),3000);
 training jsonb;info jsonb;evt qy_team.items;rid bigint;st text:=d->>'state';
begin
 if a not in ('host','coach','dev','guard') or b not in ('host','coach','dev','guard') then raise insufficient_privilege;end if;
 if op='pulse' and d->>'route' in ('home','catalog','classroom','partner','login','student','register','other') then
  insert into qy_team.pulse as v values(current_date,d->>'route',1,greatest(0,least(120000,(d->>'ms')::int)),case when d->>'fault'='yes' then 1 else 0 end)
  on conflict(day,route) do update set hits=v.hits+1,ms=v.ms+excluded.ms,errors=v.errors+excluded.errors;
  return 'true';
 end if;
 if op='forget' and me is not null then delete from qy_team.chat where person=me;return 'true';end if;
 if not boss and a in ('dev','guard') then raise insufficient_privilege;end if;
 if a='coach' then
  select jsonb_build_object('course',c.title,'done',s.n,'lesson',l.title,'attempts',coalesce(p.attempts,0),'content',left(u.parts::text,1600)) into training
  from public.qy_course_requests r join public.qy_courses c on c.specialty=r.specialty and c.title=r.course
  cross join lateral(select count(*) n from qy_study.unit ax join qy_study.progress z on ax.id=z.lesson where ax.course=c.id and z.student=me and z.passed is not null) s
  join qy_study.unit u on u.course=c.id and u.pos=least(s.n+1,(select max(pos) from qy_study.unit where course=c.id))
  join public.qy_course_lessons l on l.id=u.id left join qy_study.progress p on p.lesson=u.id and p.student=me
  where r.user_id=me and r.status='approved' and c.is_published limit 1;
  if not boss and training is null then raise insufficient_privilege;end if;
 end if;
 if op='context' then
  if not qy_team.allow_call('chat:'||who,60,20) or not qy_team.allow_call('daily',86400,180) then return '{"limited":true}';end if;
  info:=jsonb_build_object('admin',boss,'training',training,'catalog',(select jsonb_agg(jsonb_build_array(title,price_usd)) from public.qy_courses where is_published));
  if boss and a in ('dev','guard') then info:=info||public.qy_staff('health');end if;
  return info;
 elsif op='history' and me is not null then
  return coalesce((select jsonb_agg(to_jsonb(z) order by z.id) from (select id,question,answer from qy_team.chat where person=me and agent=a and at>now()-interval '30 days' order by id desc limit 20) z),'[]');
 elsif op='remember' and me is not null and d->>'consent'='yes' then
  if not qy_team.allow_call('save:'||who,60,20) then raise insufficient_privilege;end if;
  insert into qy_team.chat(person,agent,question,answer) values(me,a,left(note,1200),left(d->>'answer',3000));
  delete from qy_team.chat where person=me and (at<now()-interval '30 days' or id in (select id from qy_team.chat where person=me order by id desc offset 100));
  return 'true';
 elsif op='send' then
  if coalesce(length(note),0)<2 or not qy_team.allow_call('send:'||who,600,case when boss then 180 when me is null then 10 else 6 end) then raise insufficient_privilege;end if;
  if not boss then
   if b not in ('dev','guard') or d->>'consent' is distinct from 'yes' then raise insufficient_privilege;end if;
   insert into qy_team.items(actor,src,dest,kind,body,state) values(me,a,b,'handoff',left(note,800),'open') returning id into rid;
  else
   if coalesce(k,'') not in ('task','handoff','report','review','incident') then raise insufficient_privilege;end if;
   insert into qy_team.items(actor,src,dest,kind,body,state) values(me,case when k='task' then 'admin' else a end,b,k,note,case when k='review' then 'waiting' when k='report' then 'done' else 'open' end) returning id into rid;
  end if;
  return jsonb_build_object('id',rid);
 end if;
 if not boss then raise insufficient_privilege;end if;
 if op='health' then
  return jsonb_build_object('checked',now(),'admins',(select count(*) from public.qy_admins),
   'unprotected',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname in ('qy_network','qy_billing','qy_campus','qy_team','qy_study') or (n.nspname='public' and left(c.relname,3)='qy_')) and not c.relrowsecurity),
   'publicBuckets',(select count(*) from storage.buckets where id in ('qy-identity','qy-receipts','qy-campus') and public),
   'failedLogins',(select count(*) from auth.audit_log_entries where created_at>now()-interval '1 day' and payload->>'action' in ('login_failed','failed_login')),
   'fileAlerts',(select count(*) from public.qy_course_files where file_name ~* '[.](exe|bat|cmd|scr|vbs|ps1|js|html?)$'),
   'lessons',(select count(*) from qy_study.unit),
   'performance',coalesce((select jsonb_agg(jsonb_build_object('page',route,'avgMs',ms/greatest(hits,1),'hits',hits,'errors',errors)) from qy_team.pulse where day=current_date),'[]'));
 elsif op='desk' then
  return jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(i) order by updated desc) from (select id,created,updated,src,dest,kind,body,state,ref from qy_team.items order by updated desc limit 100)i),'[]'),
  'stats',(select jsonb_object_agg(z.dest,to_jsonb(z)) from (select dest,count(*) filter(where state in ('open','busy','approved','waiting')) pending,count(*) filter(where state='done' and kind<>'decision') done from qy_team.items group by dest)z));
 elsif op='decide' then
  select * into strict evt from qy_team.items where id=(d->>'id')::bigint for update;
  if not coalesce((evt.state='waiting' and st in ('approved','rejected')) or (evt.state in ('approved','open') and st in ('busy','rejected')) or (evt.state='busy' and st in ('done','rejected')),false) then raise exception 'transition';end if;
  update qy_team.items set state=st,updated=now() where id=evt.id;
  insert into qy_team.items(actor,src,dest,kind,body,state,ref) values(me,'admin',evt.dest,'decision',st,'done',evt.id);
  return 'true';
 end if;
 raise insufficient_privilege;
end$$;
revoke all on function qy_team.allow_call(text,int,int) from public,anon,authenticated;
revoke all on function public.qy_staff(text,jsonb) from public;
grant execute on function public.qy_staff(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';