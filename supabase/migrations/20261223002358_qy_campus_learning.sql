-- QY live teaching, separate instructor subscriptions, coursework and support.
create schema qy_campus;
revoke all on schema qy_campus from public,anon,authenticated;
grant usage on schema qy_campus to authenticated;
create table qy_campus.faculty(
 person uuid primary key references public.qy_members(user_id), kind text not null check(kind in ('teacher','trainer')),
 specialty text not null check(length(specialty) between 2 and 180), bio text not null check(length(bio) between 5 and 1600),
 dob date not null check(dob>=date '1900-01-01'), country text not null, provider text not null,
 foreign key(country,provider) references qy_billing.route(country,provider),
 receipt text not null unique, fee_usd int not null default 50 check(fee_usd=50),
 status text not null default 'pending' check(status in ('pending','approved','rejected','suspended')),
 note text, updated timestamptz not null default now());
create table qy_campus.nominations(person uuid primary key references public.qy_members(user_id), kind text not null check(kind in ('teacher','trainer')),course uuid not null references public.qy_courses);
create table qy_campus.staff(
 person uuid references qy_campus.faculty, course uuid references public.qy_courses, primary key(person,course));
create table qy_campus.enrolled(
 student uuid primary key references public.qy_course_requests(user_id) on delete cascade, since timestamptz not null default now());
insert into qy_campus.enrolled(student) select user_id from public.qy_course_requests where status='approved';
create function qy_campus.sync() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='approved' then insert into qy_campus.enrolled(student) values(new.user_id) on conflict do nothing;
 else delete from qy_campus.enrolled where student=new.user_id;end if;
 return new;
end $$;
create trigger qy_campus_enrolled after insert or update of status on public.qy_course_requests for each row execute function qy_campus.sync();
create table qy_campus.sessions(
 id uuid primary key default gen_random_uuid(),course uuid not null references public.qy_courses,
 teacher uuid not null, title text not null check(length(title) between 2 and 150),
 url text not null check(length(url)<=1200 and url ~ '^https://(meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}|([a-zA-Z0-9-]+\.)*zoom\.us/(j|my|wc/join)/[A-Za-z0-9._-]+)([?][^[:space:]<>"]*)?$'),
 starts timestamptz not null, ends timestamptz not null, cancelled boolean not null default false,
 check(ends>starts and ends<=starts+interval '8 hours'));
create index on qy_campus.sessions(course,starts);
create table qy_campus.attendance(
 session uuid references qy_campus.sessions,student uuid not null, seen_at timestamptz not null default now(),
 clicked_at timestamptz,primary key(session,student));
create table qy_campus.days(student uuid,day date default (now() at time zone 'Asia/Aden')::date, primary key(student,day));
create table qy_campus.tasks(
 id uuid primary key default gen_random_uuid(),course uuid not null references public.qy_courses,
 teacher uuid not null,title text not null check(length(title) between 2 and 150),
 body text not null check(length(body) between 2 and 4500),
 kind text not null check(kind in ('hand','word','excel','practice','material')),
 attachment text unique,due timestamptz,created timestamptz not null default now(),
 check((kind='material' and due is null) or (kind<>'material' and due is not null and due>created)));
create index on qy_campus.tasks(course,created);
create table qy_campus.work(
 task uuid references qy_campus.tasks,student uuid, body text check(length(body)<=4500),
 attachment text unique,submitted timestamptz not null default now(),feedback text check(length(feedback)<=1200),
 score int check(score between 0 and 100), primary key(task,student),
 check(attachment is not null or length(coalesce(body,''))>0));
create table qy_campus.tickets(
 id uuid primary key default gen_random_uuid(),person uuid not null references auth.users,
 subject text not null check(length(subject) between 2 and 140),
 kind text not null check(kind in ('question','report')),closed boolean not null default false, updated timestamptz not null default now());
create table qy_campus.messages(
 id bigint generated always as identity primary key,ticket uuid not null references qy_campus.tickets,
 manager boolean not null,author uuid not null,body text not null check(length(body) between 1 and 3000),
 created timestamptz default now());
create index on qy_campus.messages(ticket,id);
create index on qy_campus.tickets(person,updated);
do $$ declare t text;begin
 for t in select tablename from pg_tables where schemaname='qy_campus' loop
 execute format('alter table qy_campus.%I enable row level security',t);end loop;
end $$;
revoke all on all tables in schema qy_campus from public,anon,authenticated;
revoke all on all sequences in schema qy_campus from public,anon,authenticated;

create function qy_campus.valid() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=auth.uid() and deleted_at is null and coalesce(raw_app_meta_data->>'qy_partner_only','false')<>'true')
$$;
create function qy_campus.admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.qy_admins where user_id=auth.uid())
$$;
create function qy_campus.teaches(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select qy_campus.admin() or exists(select 1 from qy_campus.staff s join qy_campus.faculty f using(person)
 where s.person=auth.uid() and s.course=c and f.status='approved')
$$;
create function qy_campus.studies(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.qy_course_requests r join public.qy_courses t on t.specialty=r.specialty and t.title=r.course
 where r.user_id=auth.uid() and r.status='approved' and t.id=c and t.is_published)
$$;
create function qy_campus.label(p uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce(nullif(i.full_name,''),nullif(u.raw_user_meta_data->>'name_ar',''),nullif(u.raw_user_meta_data->>'name_en',''),'عضو')||' · '||coalesce(qy_network.member_code(m.member_no),'QY') from auth.users u
 left join public.qy_members m on m.user_id=u.id left join qy_billing.invoice i on i.student=u.id where u.id=p
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('qy-campus','qy-campus',false,26214400,array['image/jpeg','image/png','application/pdf','video/mp4','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create function qy_campus.upload_ok(p text) returns boolean language sql stable security definer set search_path='' as $$
 select qy_campus.valid() and split_part(p,'/',1)=auth.uid()::text
 and p ~ '^[0-9a-f-]+/(fee|task|work)/[0-9a-f-]{36}\.(jpg|png|pdf|mp4|docx|xlsx)$'
 and case split_part(p,'/',2)
 when 'fee' then exists(select from public.qy_identity_requests where user_id=auth.uid()) and p ~ '\.(jpg|png|pdf)$'
 when 'task' then qy_campus.admin() or exists(select 1 from qy_campus.staff where person=auth.uid() and qy_campus.teaches(course))
 when 'work' then exists(select 1 from qy_campus.enrolled where student=auth.uid()) else false end
$$;
create function qy_campus.read_ok(p text) returns boolean language sql stable security definer set search_path='' as $$
 select qy_campus.valid() and (qy_campus.admin() or split_part(p,'/',1)=auth.uid()::text
 or exists(select 1 from qy_campus.tasks t where t.attachment=p and (qy_campus.studies(t.course) or qy_campus.teaches(t.course)))
 or exists(select 1 from qy_campus.work w join qy_campus.tasks t on t.id=w.task where w.attachment=p and qy_campus.teaches(t.course)))
$$;
create policy campus_put on storage.objects for insert to authenticated with check(bucket_id='qy-campus' and qy_campus.upload_ok(name));
create policy campus_get on storage.objects for select to authenticated using(bucket_id='qy-campus' and qy_campus.read_ok(name));

create function qy_campus.record_visit() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select from qy_campus.enrolled where student=auth.uid()) then
 insert into qy_campus.days(student) values(auth.uid()) on conflict do nothing;
 insert into qy_campus.attendance(session,student) select s.id,auth.uid() from qy_campus.sessions s
 where not s.cancelled and s.starts<=now() and s.ends>now() and qy_campus.studies(s.course) on conflict do nothing;
 end if;
end $$;

create function qy_campus.dispatch(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare me uuid:=auth.uid(); boss boolean:=qy_campus.admin(); target uuid:=(d->>'person')::uuid;
 cid uuid:=(d->>'course')::uuid; item uuid:=(d->>'id')::uuid; ref uuid; mode text:=d->>'mode';
 file text:=nullif(d->>'file',''); slot text; body text:=nullif(trim(d->>'body'),''); title text:=trim(d->>'title');
 teacher boolean; learner boolean; state text:=d->>'status'; notice text:=nullif(trim(d->>'note'),''); result jsonb;
 ts timestamptz; finish timestamptz; sessionrow qy_campus.sessions; ticketrow qy_campus.tickets;
begin
 if not qy_campus.valid() then raise insufficient_privilege;end if;
 if op='visit' then perform qy_campus.record_visit();return jsonb_build_object('nominated',exists(select from qy_campus.nominations n where n.person=me and not exists(select from qy_campus.faculty where person=me)));end if;
 if file is not null then
  slot:=case op when 'apply' then 'fee' when 'task' then 'task' when 'submit' then 'work' end;
  if slot is null or split_part(file,'/',2)<>slot or not qy_campus.upload_ok(file)
   or not exists(select from storage.objects where bucket_id='qy-campus' and name=file) then raise insufficient_privilege;end if;
 end if;
 if op='apply' then
  if file is null or not exists(select from public.qy_identity_requests where user_id=me and status<>'rejected')
   or (d->>'dob')::date>(now() at time zone 'Asia/Aden')::date or d->>'confirmed' is distinct from 'yes' then raise insufficient_privilege;end if;
  insert into qy_campus.faculty as a(person,kind,specialty,bio,dob,country,provider,receipt)
  values(me,d->>'kind',trim(d->>'specialty'),body,(d->>'dob')::date,d->>'country',d->>'provider',file)
  on conflict(person) do update set kind=excluded.kind,specialty=excluded.specialty,bio=excluded.bio,receipt=excluded.receipt,
  dob=excluded.dob,country=excluded.country,provider=excluded.provider,status='pending',note=null,updated=now() where a.status='rejected';
  if not found then raise exception 'existing application';end if;
 elsif op='nominate' and boss then
  select m.user_id into strict ref from public.qy_members m where qy_network.member_code(m.member_no)=lower(trim(d->>'code'));
  if exists(select from qy_campus.faculty where person=ref and status<>'rejected') then raise exception 'applied';end if;
  insert into qy_campus.nominations values(ref,d->>'kind',cid) on conflict(person) do update set kind=excluded.kind,course=excluded.course;
  target:=ref;
 elsif op='faculty' then
  return jsonb_build_object('nomination',(select jsonb_build_object('title',c.title,'kind',n.kind) from qy_campus.nominations n join public.qy_courses c on c.id=n.course where n.person=me),'application',(select to_jsonb(f)-'receipt' from qy_campus.faculty f where person=me),
   'courses',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',c.title) order by c.title),'[]') from public.qy_courses c
    where exists(select 1 from qy_campus.staff s join qy_campus.faculty f using(person) where s.person=me and s.course=c.id and f.status='approved')));
 elsif op='manage' and boss then
  return jsonb_build_object('courses',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',c.title,'published',is_published) order by c.title),'[]') from public.qy_courses c),
   'nominations',(select coalesce(jsonb_agg(jsonb_build_object('person',n.person,'name',qy_campus.label(n.person),'course',n.course,'kind',n.kind)),'[]') from qy_campus.nominations n where not exists(select from qy_campus.faculty f where f.person=n.person and f.status='approved')),
  'faculty',(select coalesce(jsonb_agg(to_jsonb(f)||jsonb_build_object('name',qy_campus.label(f.person),
    'name_en',u.raw_user_meta_data->>'name_en','residence',u.raw_user_meta_data->>'country','phone',u.raw_user_meta_data->>'phone','nationality',u.raw_user_meta_data->>'nationality','email',u.email,
    'id_type',j.id_type,'id_number',j.id_number,'paths',j.latest_files,'identity_status',j.status,
    'courses',(select coalesce(jsonb_agg(course),'[]') from qy_campus.staff where person=f.person)) order by f.updated desc),'[]')
   from qy_campus.faculty f join public.qy_identity_requests j on j.user_id=f.person join auth.users u on u.id=f.person),
  'awards',(select coalesce(jsonb_agg(to_jsonb(a)-'student'-'course' order by issued desc),'[]') from qy_study.award a));
 elsif op='approve' and boss then
  if me=target or state not in ('approved','suspended','rejected') or (state<>'approved' and notice is null)
   or length(notice)>500 or (state='approved' and (d->>'paid' is distinct from 'yes' or cid is null or
   not exists(select from public.qy_identity_requests where user_id=target and status<>'rejected'))) then raise insufficient_privilege;end if;
  update qy_campus.faculty f set status=state,note=notice,updated=clock_timestamp() where person=target
  and updated=(d->>'updated')::timestamptz and ((f.status='pending' and state in ('approved','rejected')) or (f.status='approved' and state='suspended') or (f.status='suspended' and state='approved'));
  if not found then raise exception 'stale application';end if;
  if state='approved' then insert into qy_campus.staff values(target,cid) on conflict do nothing;end if;
 elsif op='assign' and boss then
  if not exists(select from qy_campus.faculty where person=target and status='approved') then raise insufficient_privilege;end if;
  if mode='remove' then delete from qy_campus.staff where person=target and course=cid;
  else insert into qy_campus.staff values(target,cid) on conflict do nothing;end if;
 elsif op='tickets' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',qy_campus.label(t.person),'subject',t.subject,'closed',t.closed,'kind',t.kind,
  'messages',(select jsonb_agg(jsonb_build_object('manager',m.manager,'body',m.body,'created',m.created) order by m.id) from qy_campus.messages m where m.ticket=t.id)) order by t.updated desc),'[]')
  from qy_campus.tickets t where case when mode='admin' then boss else t.person=me end);
 elsif op='ticket' then
  insert into qy_campus.tickets(person,subject,kind) values(me,title,d->>'kind') returning id into ref;
  insert into qy_campus.messages(ticket,author,manager,body) values(ref,me,false,body);
 elsif op in ('reply','close') then
  select * into strict ticketrow from qy_campus.tickets where id=item for update;
  if ticketrow.closed or (mode='admin' and not boss) or (coalesce(mode,'')<>'admin' and ticketrow.person<>me) then raise insufficient_privilege;end if;
  if op='reply' then insert into qy_campus.messages(ticket,author,manager,body) values(item,me,coalesce(mode='admin',false) and boss,body);end if;
  update qy_campus.tickets set closed=(op='close'),updated=clock_timestamp() where id=item;
 elsif op='mycourse' then
  return (select jsonb_build_object('id',id,'title',c.title) from public.qy_courses c where qy_campus.studies(id) limit 1);
 else
  teacher:=qy_campus.teaches(cid); learner:=qy_campus.studies(cid);
  if cid is null or not (teacher or learner) then raise insufficient_privilege;end if;
  if op='session' and teacher then
    ts:=(d->>'start')::timestamptz; finish:=(d->>'end')::timestamptz;
    if finish<=now() or ts<now()-interval '8 hours' then raise exception 'invalid time';end if;
    if item is null then
     insert into qy_campus.sessions(course,teacher,title,url,starts,ends) values(cid,me,title,trim(d->>'url'),ts,finish);
    else
     update qy_campus.sessions set title=trim(d->>'title'),url=trim(d->>'url'),starts=ts,ends=finish
     where id=item and course=cid and not cancelled and starts>now() and (boss or qy_campus.sessions.teacher=me);
     if not found then raise insufficient_privilege;end if;
    end if;
  elsif op='cancel' and teacher then
    update qy_campus.sessions set cancelled=true where id=item and course=cid and ends>now() and (boss or qy_campus.sessions.teacher=me);
    if not found then raise insufficient_privilege;end if;
  elsif op='join' then
    select * into strict sessionrow from qy_campus.sessions where id=item and course=cid and not cancelled and starts<=now() and ends>now();
    if learner and mode='student' then
     perform qy_campus.record_visit();
     update qy_campus.attendance set clicked_at=coalesce(clicked_at,now()) where session=item and student=me;
    elsif not teacher then raise insufficient_privilege;end if;
    return jsonb_build_object('url',sessionrow.url);
  elsif op='task' and teacher then
    insert into qy_campus.tasks(course,teacher,title,body,kind,attachment,due)
    values(cid,me,title,body,d->>'kind',file,(d->>'due')::timestamptz);
  elsif op='submit' and learner then
    if not exists(select from qy_campus.tasks t where t.id=item and t.course=cid and t.due>=now() and t.teacher<>me and (file is not null or t.kind='practice')) then raise insufficient_privilege;end if;
    insert into qy_campus.work as w(task,student,body,attachment) values(item,me,body,file)
    on conflict(task,student) do update set body=excluded.body,attachment=excluded.attachment,submitted=clock_timestamp() where w.score is null and w.feedback is null;
    if not found then raise exception 'graded';end if;
  elsif op='grade' and teacher and me<>target then
    update qy_campus.work w set feedback=body,score=(d->>'score')::int where w.task=item and student=target
    and exists(select from qy_campus.tasks t where t.id=item and t.course=cid) and (d->>'score') is not null;
    if not found then raise insufficient_privilege;end if;

  elsif op='room' then
    if mode='student' and learner then
      teacher:=false;perform qy_campus.record_visit();
    elsif not teacher then raise insufficient_privilege;end if;
    return jsonb_build_object('title',(select c.title from public.qy_courses c where c.id=cid),'now',now(),'staff',teacher,
     'sessions',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'starts',s.starts,'ends',s.ends,
       'owner',boss or s.teacher=me,'url',case when teacher then s.url end,'provider',case when s.url like 'https://meet.google.com/%' then 'Google Meet' else 'Zoom' end,
       'attendance',(select coalesce(jsonb_agg(jsonb_build_object('name',qy_campus.label(e.student),'seen',a.seen_at,'clicked',a.clicked_at,
         'active_day',exists(select from qy_campus.days y where y.student=e.student and y.day=(s.starts at time zone 'Asia/Aden')::date))
        order by e.student),'[]') from qy_campus.enrolled e join public.qy_course_requests r on r.user_id=e.student
        join public.qy_courses c on c.title=r.course and c.specialty=r.specialty
        left join qy_campus.attendance a on a.session=s.id and a.student=e.student
        where c.id=cid and (teacher or e.student=me) and e.since<s.ends))
       order by s.starts desc),'[]') from qy_campus.sessions s where s.course=cid and not s.cancelled),
     'tasks',(select coalesce(jsonb_agg((to_jsonb(t)-'teacher')||jsonb_build_object('work',(
       select coalesce(jsonb_agg(to_jsonb(w)||jsonb_build_object('name',qy_campus.label(w.student)) order by submitted desc),'[]')
       from qy_campus.work w where w.task=t.id and (teacher or w.student=me))) order by t.created desc),'[]')
       from qy_campus.tasks t where t.course=cid),
     'days',(select coalesce(jsonb_agg(day order by day desc),'[]') from qy_campus.days where student=me and not teacher));
  else raise insufficient_privilege;end if;
 end if;
 if op in ('nominate','approve','assign','session','cancel','task','grade','apply','submit','close') then
  insert into qy_network.audit(actor,subject,action,detail) values(me,coalesce(item,target,cid,me)::text,'campus.'||op,case when op='approve' then state else 'ok' end);
 end if;
 return jsonb_build_object('ok',true);
end $$;
create function public.qy_campus(op text,d jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select qy_campus.dispatch(op,d)
$$;
revoke all on all functions in schema qy_campus from public,anon,authenticated;
revoke all on function public.qy_campus(text,jsonb) from public,anon,authenticated;
grant execute on function qy_campus.upload_ok(text),qy_campus.read_ok(text),qy_campus.dispatch(text,jsonb),public.qy_campus(text,jsonb) to authenticated;
notify pgrst,'reload schema';
