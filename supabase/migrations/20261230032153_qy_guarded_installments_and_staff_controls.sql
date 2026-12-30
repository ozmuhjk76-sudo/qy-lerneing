-- Separate private ledger. No historical balances or account states are rewritten.
create schema qy_fees;
revoke all on schema qy_fees from public,anon,authenticated;
create table qy_fees.holds (
 person uuid references public.qy_members(user_id), scope text check(scope in ('student','teacher','partner','all')),
 reason text not null check(length(reason) between 3 and 250), actor uuid not null, changed timestamptz default now(),
 active boolean not null, primary key(person,scope));
create table qy_fees.plans (
 student uuid primary key references public.qy_course_requests(user_id), place text not null check(length(place) between 5 and 300),
 guarantee text not null, guarantor_id text not null, location_file text not null, consent_at timestamptz not null default now(),
 started timestamptz, last_paid timestamptz, paid numeric(6,2) not null default 0 check(paid between 0 and 100),
 restart boolean not null default false,
 check((paid=0 and started is null and last_paid is null) or (paid>=10 and started is not null and last_paid is not null)));
create table qy_fees.proofs (
 id uuid primary key default gen_random_uuid(), student uuid not null references qy_fees.plans(student),
 initial boolean not null, tuition numeric(6,2) not null, verification integer not null,
 receipt text not null, bucket text not null, submitted timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','approved','rejected')),
 reviewed timestamptz, actor uuid, note text, transfer_ref text unique,
 check((initial and tuition=10 and verification=20) or (not initial and tuition>0 and tuition<=15 and verification=0)));
create unique index qy_one_proof on qy_fees.proofs(student) where state='pending';
create unique index qy_no_repeat on qy_fees.proofs(bucket,receipt) where state<>'rejected';
create index qy_proofs_history on qy_fees.proofs(student,submitted desc);
alter table qy_fees.holds enable row level security;
alter table qy_fees.plans enable row level security;
alter table qy_fees.proofs enable row level security;
revoke all on all tables in schema qy_fees from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('qy-installments','qy-installments',false,8388608,array['image/jpeg','image/png','application/pdf']);
create policy fee_doc_add on storage.objects for insert to authenticated with check (
 bucket_id='qy-installments' and coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')<>'true'
 and split_part(name,'/',1)=(select auth.uid())::text and name ~ '^[0-9a-f-]{36}/(guarantee|guarantor_id|location_file|payment)/[0-9a-f-]{36}[.](png|jpg|pdf)$'
 and exists(select from public.qy_identity_requests j where j.user_id=(select auth.uid()) and status<>'rejected'));
create policy fee_doc_view on storage.objects for select to authenticated using (
 bucket_id='qy-installments' and coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')<>'true'
 and (split_part(name,'/',1)=(select auth.uid())::text or exists(select from public.qy_admins a where a.user_id=(select auth.uid()))));

create function qy_fees.blocked(who uuid, kind text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from qy_fees.holds where person=who and active and scope in (kind,'all'))
$$;
create function qy_fees.expired(p qy_fees.plans) returns boolean language sql stable set search_path='' as $$
 select p.started is not null and p.paid<100 and now()>=least(p.last_paid+interval '336 hours',p.started+interval '1080 hours')
$$;
create function qy_fees.allowed(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not qy_fees.blocked(who,'student')
 and not exists(select from qy_fees.plans p where p.student=who and (p.started is null or p.restart or qy_fees.expired(p)))
 and not exists(select from qy_network.qualified_sales where customer=who and refunded is not null)
 and exists(select from public.qy_course_requests r join public.qy_identity_requests j using(user_id)
  join qy_billing.invoice i on i.student=r.user_id and i.course=r.course
  where r.user_id=who and j.status='approved' and r.status='approved' and i.reported>0 and i.usd=r.quoted_usd)
 or exists(select from public.qy_admins where user_id=who)
$$;
create function qy_fees.check_file(who uuid,slot text,path text) returns void language plpgsql set search_path='' as $$
begin
 if not exists(select from storage.objects where bucket_id='qy-installments' and name=path and split_part(name,'/',1)=who::text and split_part(name,'/',2)=slot)
 then raise exception 'Invalid proof';end if;
end$$;
create function qy_fees.apply_plan(who uuid, d jsonb) returns void language plpgsql security definer set search_path='' as $$
declare slot text; r public.qy_course_requests; receipt_path text; receipt_bucket text;
begin
 select * into strict r from public.qy_course_requests where user_id=who for update;
 if who is distinct from auth.uid() or d->>'agreed' is distinct from 'yes' or r.status<>'pending' or r.quoted_usd is distinct from 100
 or qy_fees.blocked(who,'student') or not exists(select from public.qy_identity_requests where user_id=who and status<>'rejected')
 or not exists(select from qy_billing.invoice where student=who and usd=100 and reported>0 and (currency<>'USD' or reported=30))
 then raise exception using errcode='QY006',message='Check initial amount';end if;
 foreach slot in array array['guarantee','guarantor_id','location_file'] loop
  perform qy_fees.check_file(who,slot,d->>slot);
 end loop;
 receipt_bucket:=case when r.fee_object is null then 'qy-receipts' else 'qy-campus' end;
 receipt_path:=coalesce(r.fee_object,who::text||'/receipt.jpg');
 if d->>'payment' is not null then
  perform qy_fees.check_file(who,'payment',d->>'payment');
  receipt_bucket:='qy-installments';receipt_path:=d->>'payment';
 end if;
 insert into qy_fees.plans(student,place,guarantee,guarantor_id,location_file)
 values(who,trim(d->>'place'),d->>'guarantee',d->>'guarantor_id',d->>'location_file')
 on conflict(student) do update set place=excluded.place,guarantee=excluded.guarantee,guarantor_id=excluded.guarantor_id,
 location_file=excluded.location_file,consent_at=now() where qy_fees.plans.started is null;
 if not found then raise insufficient_privilege;end if;
 insert into qy_fees.proofs(student,initial,tuition,verification,receipt,bucket) values(who,true,10,20,receipt_path,receipt_bucket);
 insert into qy_network.audit(actor,subject,action,detail) values(who,who::text,'fees.request','10 tuition + 20 verification');
end$$;
create function qy_fees.after_order() returns trigger language plpgsql security definer set search_path='' as $$
declare part jsonb:=nullif(current_setting('qy.billing_form',true),'')::jsonb->'plan';
begin
 if qy_fees.blocked(new.user_id,'student') then raise insufficient_privilege;end if;
 if jsonb_typeof(part)='object' then perform qy_fees.apply_plan(new.user_id,part);end if;
 return new;
end$$;
create trigger qy_plan_after_invoice after insert on public.qy_course_requests for each row execute function qy_fees.after_order();
create function qy_fees.guard_approval() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='approved' and (qy_fees.blocked(new.user_id,'student')
  or exists(select from qy_fees.plans where student=new.user_id and started is null)
  or (not exists(select from public.qy_admins where user_id=new.user_id) and not exists(
   select from qy_billing.invoice i where i.student=new.user_id and i.usd=new.quoted_usd and i.reported>0 and i.course=new.course
    and (i.currency<>'USD' or i.reported=i.usd or exists(select from qy_fees.plans where student=new.user_id and started is not null)))))
 then raise exception using errcode='QY007',message='Review payment or plan first';end if;
 return new;
end$$;
create trigger qy_guard_approval before update of status on public.qy_course_requests for each row execute function qy_fees.guard_approval();
CREATE OR REPLACE FUNCTION qy_study.can_open(p_lesson uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and (exists(select 1 from public.qy_admins where user_id=auth.uid()) or exists(
 select 1 from public.qy_course_lessons l join public.qy_course_sections s on s.id=l.section_id
 join public.qy_courses c on c.id=s.course_id join public.qy_course_requests r on r.specialty=c.specialty and r.course=c.title
 left join qy_study.unit u on u.id=l.id
 where l.id=p_lesson and r.user_id=auth.uid() and r.status='approved' and c.is_published and qy_fees.allowed(auth.uid())
 and coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')<>'true'
 and ((u.id is null and not exists(select 1 from qy_study.program g where g.id=c.id))
 or (u.course=c.id and u.pos-1=(select count(*) from qy_study.progress p join qy_study.unit x on x.id=p.lesson where p.student=auth.uid() and p.passed is not null and x.course=u.course and x.pos<u.pos)))
 ))
$function$;
CREATE OR REPLACE FUNCTION qy_campus.studies(c uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.qy_course_requests r join public.qy_courses t on t.specialty=r.specialty and t.title=r.course
 where r.user_id=auth.uid() and r.status='approved' and qy_fees.allowed(auth.uid()) and t.id=c and t.is_published)
$function$;
CREATE OR REPLACE FUNCTION qy_study.learn(p_course uuid, p_lesson uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid:=auth.uid(); g qy_study.program; u qy_study.unit; pr qy_study.progress;
 n qy_study.names; a qy_study.award; title text; done int; score int; result text; outline jsonb;
begin
 if me is null or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege; end if;
 select c.title into title from public.qy_course_requests r join public.qy_courses c on c.specialty=r.specialty and c.title=r.course
 where r.user_id=me and r.status='approved' and qy_fees.allowed(auth.uid()) and c.id=p_course and c.is_published for share of r,c;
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
end $function$;
CREATE OR REPLACE FUNCTION public.qy_coach_now()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid();training jsonb;
begin
 select jsonb_build_object('course',c.title,'done',s.n,'lesson',l.title,'attempts',coalesce(p.attempts,0),'content',left(u.parts::text,1750)) into training
 from public.qy_course_requests r join public.qy_courses c on c.specialty=r.specialty and c.title=r.course
 cross join lateral(select count(*) n from qy_study.unit ax join qy_study.progress z on ax.id=z.lesson where ax.course=c.id and z.student=me and z.passed is not null) s
 join qy_study.unit u on u.course=c.id and u.pos=least(s.n+1,(select max(pos) from qy_study.unit where course=c.id))
 join public.qy_course_lessons l on l.id=u.id left join qy_study.progress p on p.lesson=u.id and p.student=me
 where r.user_id=me and r.status='approved' and qy_fees.allowed(auth.uid()) and c.is_published limit 1;
 if training is null and not exists(select from public.qy_admins where user_id=me) then raise insufficient_privilege;end if;
 return coalesce(training,'{"course":"تدريب إداري"}'::jsonb);
end$function$;
CREATE OR REPLACE FUNCTION qy_campus.teaches(c uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select qy_campus.admin() or exists(select 1 from qy_campus.staff s join qy_campus.faculty f using(person)
 where s.person=auth.uid() and not qy_fees.blocked(auth.uid(),'teacher') and s.course=c and f.status='approved')
$function$;
CREATE OR REPLACE FUNCTION qy_campus.dispatch(op text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare me uuid:=auth.uid(); boss boolean:=qy_campus.admin(); target uuid:=(d->>'person')::uuid;
 cid uuid:=(d->>'course')::uuid; item uuid:=(d->>'id')::uuid; ref uuid; mode text:=d->>'mode';
 file text:=nullif(d->>'file',''); slot text; body text:=nullif(trim(d->>'body'),''); title text:=trim(d->>'title');
 teacher boolean; learner boolean; state text:=d->>'status'; notice text:=nullif(trim(d->>'note'),''); result jsonb;
 ts timestamptz; finish timestamptz; sessionrow qy_campus.sessions; ticketrow qy_campus.tickets;
begin
 if not qy_campus.valid() then raise insufficient_privilege;end if;
 if op in ('apply','faculty') and qy_fees.blocked(me,'teacher') then raise insufficient_privilege; end if;
 if op='approve' and state='approved' and (qy_fees.blocked(target,'teacher') or not exists(
   select from qy_campus.faculty f join storage.objects o on o.name=f.receipt and o.bucket_id='qy-campus'
   where f.person=target and f.reported>0 and (f.currency<>'USD' or f.reported=f.fee_usd))) then raise insufficient_privilege;end if;
 if op='visit' then perform qy_campus.record_visit();return jsonb_build_object('nominated',exists(select from qy_campus.nominations n where n.person=me and not exists(select from qy_campus.faculty where person=me)));end if;
 if file is not null then
  slot:=case op when 'apply' then 'fee' when 'task' then 'task' when 'submit' then 'work' end;
  if slot is null or split_part(file,'/',2)<>slot or not qy_campus.upload_ok(file)
   or not exists(select from storage.objects where bucket_id='qy-campus' and name=file) then raise insufficient_privilege;end if;
 end if;
 if op='apply' then
  if file is null or not exists(select from public.qy_identity_requests where user_id=me and status<>'rejected')
   or (d->>'dob')::date>(now() at time zone 'Asia/Aden')::date or d->>'confirmation' is distinct from 'yes' then raise insufficient_privilege;end if;
  perform qy_billing.validate_details(d);
  if not coalesce((d->>'reported')::numeric(14,2)>0 and d->>'currency' ~ '^[A-Z]{3}$',false)
    or jsonb_array_length(qy_campus.portfolio(me,'faculty'))<2
    or exists(select from public.qy_course_requests r where r.fee_object=file)
  then raise insufficient_privilege;end if;
  insert into qy_campus.faculty as a(person,kind,specialty,bio,dob,country,provider,receipt,full_name,phone,reported,currency)
  values(me,d->>'kind',trim(d->>'specialty'),body,(d->>'dob')::date,d->>'country',d->>'provider',file,trim(d->>'full_name'),trim(d->>'phone'),(d->>'reported')::numeric,d->>'currency')
  on conflict(person) do update set full_name=excluded.full_name,phone=excluded.phone,reported=excluded.reported,currency=excluded.currency,kind=excluded.kind,specialty=excluded.specialty,bio=excluded.bio,receipt=excluded.receipt,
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
  'faculty',(select coalesce(jsonb_agg(to_jsonb(f)||jsonb_build_object('documents',qy_campus.portfolio(f.person,'faculty'),'billing_phone',f.phone,'name',qy_campus.label(f.person),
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
end $function$;
CREATE OR REPLACE FUNCTION qy_network.paid100(who uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select from public.qy_course_requests o join qy_billing.invoice i on i.student=o.user_id and i.course=o.course
 where o.user_id=who and qy_fees.allowed(who)
 and not exists(select from qy_fees.plans where student=who and paid<100) and o.status='approved' and o.quoted_usd=100 and i.usd=100 and i.reported>0
 and exists(select from storage.objects where bucket_id=case when o.fee_object is null then 'qy-receipts' else 'qy-campus' end and name=coalesce(o.fee_object,who::text||'/receipt.jpg'))
 and not exists(select from qy_network.qualified_sales where customer=who and refunded is not null))
$function$;
CREATE OR REPLACE FUNCTION public.qy_paid_partner(who uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from qy_network.manual_enrollments e
 join qy_network.partners p on p.person=e.student
 where e.student=who and p.active and not qy_fees.blocked(who,'partner')) and qy_network.paid100(who)
$function$;
CREATE OR REPLACE FUNCTION qy_network.is_approved(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.qy_course_requests where user_id=p_user and qy_network.paid100(p_user) and status='approved')
$function$;
CREATE OR REPLACE FUNCTION qy_network.binary_api(op text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'qy_network', 'pg_temp'
AS $function$
declare actor uuid:=auth.uid();boss boolean:=exists(select from public.qy_admins where user_id=actor);
 me uuid;target uuid:=bycode(d->>'target'); parent_id uuid:=bycode(d->>'parent');focus uuid:=bycode(d->>'focus');ref uuid;
 cfg commission_settings; rec record; sales jsonb;total jsonb;cutoff timestamptz;cid bigint;g bigint;k bigint;rv bigint;
 amount_y bigint;direct_sales bigint; rank_name text;depths jsonb; page_n int:=least(greatest((d->>'page')::int,0),100000);
begin
 if actor is null then raise insufficient_privilege;end if;
 if not boss then
 select user_id into me from public.qy_partner_credentials where partner_auth_id=actor;
 if me is null or not is_partner(me) or op not in ('desk','place') then raise insufficient_privilege;end if;
 end if;
 if op not in ('desk','admin','report') then perform pg_advisory_xact_lock(746321,19);end if;
 select * into strict cfg from commission_settings;
 if op='place' then
  select referrer into ref from referrals where customer=target;
  if target is null or not is_partner(parent_id) or target=parent_id or (not boss and (ref is distinct from me or me=target or
    (parent_id<>me and not exists(select from ancestors(parent_id) where person=me))))
    or exists(select from branches where student_id=target)
    or exists(select from ancestors(parent_id) where person=target)
    or exists(select from branches where sponsor_id=target and student_id is not null)
   then raise insufficient_privilege;end if;
  if ref is null then
   ref:=bycode(d->>'referrer');
   if not boss or not is_partner(ref) or ref=target or exists(select from ancestors(ref) where person=target) then raise insufficient_privilege;end if;
   insert into referrals(customer,referrer) values(target,ref);
  end if;
  update branches set student_id=target where sponsor_id=parent_id and side=d->>'side' and student_id is null;
  if not found then raise exception 'Seat unavailable';end if;
 elsif op='desk' and not boss then
  focus:=coalesce(focus,me);
  if focus<>me and not exists(select from ancestors(focus) where person=me) then raise insufficient_privilege;end if;
  select coalesce(sum(gross),0),count(*) filter(where r.referrer=me) into amount_y,direct_sales from volume_points v join qualified_sales s using(customer) join referrals r using(customer) where v.owner_id=me and s.refunded is null;
  select label into rank_name from partner_ranks where minimum<=amount_y and direct<=direct_sales order by tier desc limit 1;
  select jsonb_object_agg(leg,x) into depths from (select side leg,jsonb_build_object('count',count(*),'gross',sum(s.gross),'used',count(award),'remaining',count(*)-count(award)) x
   from volume_points v join qualified_sales s using(customer) where owner_id=me and s.refunded is null group by side) z;
  return jsonb_build_object('code',code(me),'ticket',(select handle from partners where person=me),'focus',code(focus),'parent',case when focus<>me then (select code(sponsor_id) from branches where student_id=focus) end,
   'tree',inspect_tree(focus),'rank',rank_name,'direct',direct_sales,'amount',amount_y,'legs',depths,'wallet',balance(me),
   'live',cfg.live,'cadence',cfg.cadence,'targets',array[cfg.first_n,cfg.second_n],'rates',array[cfg.first_pay,cfg.second_pay],
   'stage',(select count(*) from commissions where owner_id=me and reversed is null),
   'links',(select jsonb_object_agg(side,invite_id) from branches where sponsor_id=me and student_id is null),
   'referrals',(select coalesce(jsonb_agg(jsonb_build_object('code',code(r.customer),'parent',code(b.sponsor_id),'side',b.side) order by r.created desc),'[]') from referrals r left join branches b on b.student_id=r.customer where r.referrer=me and code(r.customer) is not null),
   'ledger',(select coalesce(jsonb_agg(x),'[]') from (select kind,amount,posted,reference from wallet_transactions where owner_id=me order by id desc limit 21 offset page_n*20) x));
 elsif not boss then raise insufficient_privilege;
 elsif op='admin' then
  return jsonb_build_object('settings',to_jsonb(cfg),'total',summary(),'ranks',(select jsonb_agg(r order by tier) from partner_ranks r),
  'tree',inspect_tree(coalesce(focus,(select user_id from public.qy_members where member_no=1))),
  'partners',(select coalesce(jsonb_agg(jsonb_build_object('code',code(person),'active',active,'parent',code(b.sponsor_id),'referrer',code(r.referrer)) order by joined),'[]') from partners p left join branches b on b.student_id=p.person left join referrals r on r.customer=p.person),
  'sales',(select coalesce(jsonb_agg(jsonb_build_object('code',code(i.student),'invoice',i.serial,'course',i.course,'reported',i.reported,'currency',i.currency,
    'eligible',not exists(select from partners pp where pp.person=i.student) and r.created<=cr.created_at and i.reported>0 and i.student<>actor,'gross',s.gross,'costs',s.costs,'cap',s.cap,'refunded',s.refunded,'parent',code(b.sponsor_id),'side',b.side,'referrer',code(r.referrer),
    'spent',(select coalesce(sum(charge),0) from volume_points where customer=i.student)) order by i.serial desc),'[]')
    from qy_billing.invoice i join public.qy_course_requests cr on cr.user_id=i.student left join qualified_sales s on s.customer=i.student
    left join branches b on b.student_id=i.student left join referrals r on r.customer=i.student where cr.status='approved' or s.customer is not null),
  'cycles',(select coalesce(jsonb_agg(y),'[]') from (select id,commission_cycles.cutoff,closed from commission_cycles order by id desc limit 12)y));
 elsif op='report' then
  return (select coalesce(jsonb_agg(t),'[]') from (select code(p.person) member,code(r.referrer) referrer,code(b.sponsor_id) parent,b.side,p.active, coalesce(v.gross,0) volume, v.l,v.r,v.used, balance(p.person) wallet
   from partners p left join referrals r on r.customer=p.person left join branches b on b.student_id=p.person left join lateral(
    select sum(s.gross) gross,count(*) filter(where vp.side='left') l,count(*) filter(where vp.side='right') r,count(vp.award) used from volume_points vp join qualified_sales s using(customer) where vp.owner_id=p.person and s.refunded is null)v on true order by p.person limit 500 offset page_n*500)t);
 elsif op='status' then
  if target=actor then raise insufficient_privilege;end if;
  update partners set active=(d->>'active')::boolean where person=target;
  if not found then raise insufficient_privilege;end if;
 elsif op='rank' then
  update partner_ranks set minimum=(d->>'minimum')::bigint,direct=(d->>'direct')::int,label=trim(d->>'label') where tier=(d->>'tier')::int and tier>1;
  if not found or exists(select from partner_ranks a join partner_ranks b on a.tier+1=b.tier where a.minimum>=b.minimum or a.direct>b.direct) then raise exception 'Check rank order';end if;
 elsif op='configure' then
  if cfg.live then raise exception 'Pause first';end if;
  if exists(select from commissions) and (cfg.first_n,cfg.second_n) is distinct from ((d->>'first_n')::int,(d->>'second_n')::int) then raise exception 'Fixed thresholds after first accrual';end if;
  update commission_settings set first_n=(d->>'first_n')::int,second_n=(d->>'second_n')::int,first_pay=(d->>'first_pay')::int,second_pay=(d->>'second_pay')::int,
    cadence=d->>'cadence',cap_pct=(d->>'cap_pct')::int,reserve=(d->>'reserve')::bigint,verified_at=null,authorized_by=null;
  if exists(select from qualified_sales s where s.refunded is null and (select sum(v.charge) from volume_points v where v.customer=s.customer)>floor((s.gross-s.costs)*(d->>'cap_pct')::numeric/100)) then raise exception 'Cap below allocated costs';end if;
  update qualified_sales set cap=floor((gross-costs)*(d->>'cap_pct')::numeric/100) where refunded is null;
 elsif op='qualify' then
  g:=(d->>'gross')::bigint;k:=(d->>'costs')::bigint;
  if target=actor or d->>'external' is distinct from 'yes' or not exists(select from branches where student_id=target)
    or exists(select from partners where person=target) or exists(select from public.qy_admins where user_id=target) then raise insufficient_privilege;end if;
  insert into qualified_sales(customer,invoice,gross,costs,cap,approved_by)
   select target,i.serial,g,k,floor((g-k)*cfg.cap_pct::numeric/100),actor from qy_billing.invoice i join public.qy_course_requests cr on cr.user_id=i.student
   where i.student=target and qy_network.paid100(target) and cr.status='approved' and i.serial=(d->>'invoice')::bigint and i.reported>0 and i.usd>0 and i.course=cr.course
    and (i.currency<>'YER' or g<=i.reported) and exists(select from referrals where customer=target and created<=cr.created_at)
    and (not cfg.live or floor((g-k)*cfg.cap_pct::numeric/100)>=greatest(cfg.first_pay/(2*cfg.first_n),cfg.second_pay/(2*(cfg.second_n-cfg.first_n))));
  if not found then raise exception 'Verify sale, margin and invoice';end if;
  for rec in select * from ancestors(target) order by hops loop
   if is_partner(rec.person) then
    insert into volume_points(owner_id,customer,side,depth) values(rec.person,target,rec.leg,rec.hops);
    perform compute(rec.person);
   end if;
  end loop;
  if not exists(select from volume_points where customer=target) then raise exception 'No eligible path';end if;
 elsif op='refund' then
  if length(coalesce(trim(d->>'reason'),'')) not between 3 and 240 or not exists(select from qualified_sales where customer=target and refunded is null) then raise insufficient_privilege;end if;
  perform undo_sale(target,d->>'reason');
 elsif op='pause' then update commission_settings set live=false;
 elsif op='enable' then
  total:=summary();
  if cfg.live or cfg.cap_pct=0 or cfg.cap_pct>=100 or d->>'verified' is distinct from 'yes' or (total->>'sales')::int<2
   or (total->>'debt')::numeric>0 or (total->>'net')::numeric<=(total->>'budget')::numeric+cfg.reserve
   or (d->'snapshot') is distinct from total or d->'settings' is distinct from to_jsonb(cfg)
   or exists(select from qualified_sales where refunded is null and cap<greatest(cfg.first_pay/(2*cfg.first_n),cfg.second_pay/(2*(cfg.second_n-cfg.first_n))))
  then raise exception 'Margin and liability verification required';end if;
  update commission_settings set live=true,authorized_by=actor,verified_at=now();
 elsif op='settle' then
  if not cfg.live or d->>'verified' is distinct from 'yes' or (summary()->>'debt')::numeric>0 then raise insufficient_privilege;end if;
  cutoff:=date_trunc(cfg.cadence,now() at time zone 'Asia/Aden') at time zone 'Asia/Aden';
  insert into commission_cycles(cutoff,admin_id,terms) values(cutoff,actor,to_jsonb(cfg)) returning id into cid;
  with cleared as (update commissions c set cycle=cid where c.cycle is null and c.reversed is null and c.booked<cutoff and is_partner(c.owner_id) returning *)
   insert into wallet_transactions(owner_id,kind,amount,reference) select owner_id,'approved',amount,id::text from cleared;
 else raise insufficient_privilege;end if;
 if op in ('enable','settle','refund') then
  for rec in select owner_id,min(depth) h from volume_points where award is null group by owner_id order by h,owner_id loop perform compute(rec.owner_id);end loop;
 end if;
 insert into audit(actor,action,subject,detail) values(actor,'binary.'||op,coalesce(target::text,op),left((d-'snapshot'-'settings')::text,1000));
 return '{"ok":true}';
end$function$;
CREATE OR REPLACE FUNCTION qy_billing.roster()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' or not exists(select from public.qy_admins where user_id=auth.uid()) then raise insufficient_privilege;end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'installments',exists(select from qy_fees.plans where student=m.user_id and started is null),'portrait',exists(select from storage.objects o where o.bucket_id='qy-portraits' and o.name=m.user_id::text||'/portrait.jpg'),
  'documents',qy_campus.portfolio(m.user_id,'school'),'fee_object',r.fee_object,'user_id',m.user_id,'member',qy_network.member_code(m.member_no),
  'name',coalesce(nullif(i.full_name,''),nullif(u.raw_user_meta_data->>'name_ar',''),nullif(u.raw_user_meta_data->>'name_en',''),'عضو الأكاديمية'),
  'partner',p.user_id is not null,'sponsor',coalesce(qy_network.member_code(s.member_no),m.inviter_code),
  'placement',qy_network.member_code(pm.member_no),'side',b.side,'course',r.course,'status',r.status,'registered',m.created_at,
  'identity',case when j.user_id is not null then jsonb_build_object('id_type',j.id_type,'status',j.status,
   'review_id',j.review_id,'reason',j.reason,'review_note',j.review_note,'latest_files',j.latest_files,
   'created_at',j.created_at,'revised_at',j.revised_at) end,
  'payment_provider',r.payment_provider,'quoted_usd',coalesce(r.quoted_usd,i.usd)
 ) order by m.member_no desc),'[]'::jsonb) into result
 from public.qy_members m join auth.users u on u.id=m.user_id
 left join public.qy_course_requests r using(user_id)
 left join public.qy_identity_requests j using(user_id)
 left join qy_billing.invoice i on i.student=m.user_id
 left join public.qy_partner_credentials p using(user_id)
 left join qy_network.branches b on b.student_id=m.user_id left join qy_network.referrals rr on rr.customer=m.user_id
 left join public.qy_members pm on pm.user_id=b.sponsor_id left join public.qy_members s on s.user_id=coalesce(rr.referrer,b.sponsor_id);
 return result;
end $function$;
CREATE OR REPLACE FUNCTION qy_billing.handle(op text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid(); target uuid:=coalesce((d->>'student')::uuid,me); manager boolean;
 bill qy_billing.invoice; result jsonb; details jsonb; reveal boolean:=coalesce(d->>'reveal'='yes',false);
begin
 if me is null or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege;end if;
 select exists(select 1 from public.qy_admins where user_id=me) into manager;
 if target<>me and not manager then raise insufficient_privilege;end if;
 if op='routes' then
   if not manager and not exists(select 1 from public.qy_identity_requests where user_id=me and status<>'rejected') then raise insufficient_privilege;end if;
   select jsonb_agg(jsonb_build_object('provider',provider,'enabled',enabled,
     'instructions',case when manager or enabled then instructions end) order by provider desc) into result
    from qy_billing.route where country=d->>'country';
   return coalesce(result,'[]'::jsonb);
 elsif op='configure' and manager then
   update qy_billing.route set instructions=nullif(trim(d->>'instructions'),''),enabled=d->>'enabled'='yes',changed=now()
    where country=d->>'country' and provider=d->>'provider';
   if not found then raise exception 'Invalid route';end if;
   insert into qy_network.audit(actor,action,subject,detail) values(me,'billing.route',(d->>'country')||'/'||(d->>'provider'),case when d->>'enabled'='yes' then 'enabled' else 'disabled' end);
   return jsonb_build_object('ok',true);
 elsif op='complete' and target=me then
   select * into strict bill from qy_billing.invoice where student=me for update;
   if not bill.legacy or bill.dob is not null then raise insufficient_privilege;end if;
   details:=jsonb_build_object('dob',d->>'dob','full_name',coalesce(bill.full_name,d->>'full_name'),
       'country',coalesce(bill.country,d->>'country'),'phone',coalesce(bill.phone,d->>'phone'));
   perform qy_billing.validate_details(details);
   update qy_billing.invoice set dob=(details->>'dob')::date,full_name=trim(details->>'full_name'),
       country=details->>'country',phone=trim(details->>'phone') where student=me;
   insert into qy_network.audit(actor,action,subject,detail) values(me,'billing.complete',me::text,'legacy');
   return jsonb_build_object('ok',true);
 elsif op='amount' and manager then
   update qy_billing.invoice set usd=(d->>'usd')::numeric where student=target and legacy and usd is null and (d->>'usd')::numeric between 0.01 and 99999;
   if not found then raise exception 'Amount not eligible';end if;
   insert into qy_network.audit(actor,action,subject,detail) values(me,'billing.amount',target::text,'legacy quote verified');
   return jsonb_build_object('ok',true);
 elsif op='invoice' then
   select (to_jsonb(i)-'student'-'dob'-'phone')||jsonb_build_object('plan_paid',(select paid from qy_fees.plans where student=target),'status',r.status,'ordered',r.created_at,
     'has_dob',i.dob is not null,'has_phone',i.phone is not null,'id_type',j.id_type,
     'dob',case when reveal then i.dob::text end,
     'phone',case when reveal then i.phone when i.phone is not null then '••••'||right(i.phone,2) end,
     'id_number',case when reveal then j.id_number when j.id_number is not null then '••••'||right(j.id_number,2) end,
     'inviter',coalesce(qy_network.member_code(sm.member_no),i.inviter),
     'sponsor_name',coalesce(i.sponsor_name,nullif(n.ar,'')))
   into result from qy_billing.invoice i join public.qy_course_requests r on r.user_id=i.student
   left join public.qy_identity_requests j on j.user_id=i.student
   left join qy_network.branches b on b.student_id=i.student
   left join public.qy_members sm on sm.user_id=b.sponsor_id
   left join qy_study.names n on n.student=b.sponsor_id where i.student=target;
   if result is null then raise insufficient_privilege;end if;
   if manager and target<>me then
    insert into qy_network.audit(actor,action,subject,detail) values(me,'billing.read',target::text,case when reveal then 'full' else 'masked' end);
   end if;
   return result;
 end if;
 raise insufficient_privilege;
end $function$;
CREATE OR REPLACE FUNCTION public.qy_management(op text, d jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists(select from public.qy_admins where user_id=auth.uid()) or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege;end if;
 if op='overview' then
  return jsonb_build_object(
   'students',(select count(*) from public.qy_members m where not exists(select from public.qy_admins where user_id=m.user_id)),
   'applications',(select count(*) from qy_network.applications where state='pending'),
   'tickets',(select count(*) from qy_campus.tickets where not closed),
   'reports',(select count(*) from qy_campus.tickets where not closed and kind='report'),
   'requests',(select count(*) from public.qy_course_requests where status='pending'),
   'teachers',(select count(*) from qy_campus.faculty where status='pending'),
   'certificates',(select count(*) from qy_study.award),
   'lessons',(select count(*) from public.qy_course_lessons),
   'files',(select count(*) from public.qy_course_files),
   'courses',(select count(*) from public.qy_courses),
   'meetings',(select count(*) from qy_team.meetings where ends>now() and closed is null and not coalesce(cancelled,false)),
   'approved',(select count(*) from public.qy_course_requests where status='approved'),
   'receipts',(select coalesce(jsonb_agg(x),'[]') from (
      select i.currency,sum(i.reported) amount,count(*) sales from qy_billing.invoice i
      join public.qy_course_requests r on r.user_id=i.student and r.course=i.course
      where r.status='approved' and not exists(select from qy_fees.plans where student=i.student) and i.reported>0 and not exists(select from qy_network.qualified_sales s where s.customer=i.student and s.refunded is not null)
      group by i.currency order by i.currency) x),
   'installment_usd',(select coalesce(sum(p.paid),0) from qy_fees.plans p join public.qy_course_requests r on p.student=r.user_id where r.status='approved' and not exists(select from qy_network.qualified_sales s where s.customer=p.student and s.refunded is not null)),
   'verifier_usd',(select count(*)*20 from qy_fees.plans where started is not null),'financial',qy_network.summary(),
   'teaching',(select coalesce(jsonb_agg(x),'[]') from (
    select f.full_name name,qy_network.code(f.person) code,f.kind,f.specialty,
    (select count(*) from qy_campus.staff where person=f.person) assigned,
    (select count(*) from qy_campus.sessions z where z.teacher=f.person and not z.cancelled and z.ends<=now()) ended,
    (select count(*) from qy_campus.sessions z where z.teacher=f.person and not z.cancelled and z.starts>now()) upcoming,
    (select count(*) from qy_campus.attendance a join qy_campus.sessions z on z.id=a.session where z.teacher=f.person and not z.cancelled and a.clicked_at is not null) visits,
    (select count(*) from qy_campus.tasks where teacher=f.person) tasks,
    (select count(*) from qy_campus.work w join qy_campus.tasks z on z.id=w.task where z.teacher=f.person) submissions,
    (select count(*) from qy_campus.work w join qy_campus.tasks z on z.id=w.task where z.teacher=f.person and w.score is not null) graded
    from qy_campus.faculty f where f.status='approved' order by f.full_name) x));
 elsif op='catalog' then
  return jsonb_build_object(
   'courses',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('tracked',p.id is not null) order by c.title),'[]') from public.qy_courses c left join qy_study.program p on p.id=c.id),
   'sections',(select coalesce(jsonb_agg(s order by s.sort_order,s.title),'[]') from public.qy_course_sections s),
   'lessons',(select coalesce(jsonb_agg(to_jsonb(l)||jsonb_build_object('position',u.pos,'attempted',(select count(*) from qy_study.progress g where g.lesson=l.id),'passed',(select count(*) from qy_study.progress g where g.lesson=l.id and g.passed is not null)) order by coalesce(u.pos,l.sort_order),l.title),'[]') from public.qy_course_lessons l left join qy_study.unit u on l.id=u.id),
   'files',(select coalesce(jsonb_agg(f order by f.file_name),'[]') from public.qy_course_files f));
 elsif op='unit' then return (select to_jsonb(u) from qy_study.unit u where id=(d->>'id')::uuid);
 else raise insufficient_privilege; end if;
end $function$;
create function qy_fees.preview(owner_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare depth int;
begin
 with recursive tree(pid,d) as (
   select owner_id,0
   union all
   select b.student_id,t.d+1 from tree t join qy_network.branches b on b.sponsor_id=t.pid
    join qy_network.referrals f on f.customer=b.student_id
    where b.student_id is not null and qy_network.paid100(b.student_id)
     and (t.d=0 or qy_network.is_partner(t.pid))
 ), levels as (select d from tree where d>0 group by d having count(*)=power(2::numeric,d))
 select count(*)::int into depth from levels;
 return jsonb_build_object('depth',depth,'preview_usd',depth*30,'live',false,'member',qy_network.code(owner_id));
end$function$;
create function qy_fees.snapshot(who uuid, boss boolean) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('allowed',qy_fees.allowed(who),
 'holds',(select coalesce(jsonb_object_agg(scope,reason),'{}') from qy_fees.holds where person=who and active),
 'plan',(select jsonb_build_object('paid',p.paid,'started',p.started,'last',p.last_paid,'restart',p.restart,'expired',qy_fees.expired(p),
 'until',case when p.paid<100 and p.started is not null then least(p.started+interval '1080 hours',p.last_paid+interval '336 hours') end,
 'proofs',(select jsonb_agg((to_jsonb(z)-'student'-'actor'-'transfer_ref'-'receipt'-'bucket')||
  case when boss then jsonb_build_object('bucket',z.bucket,'receipt',z.receipt) else '{}'::jsonb end order by submitted desc)
  from qy_fees.proofs z where z.student=who))
 || case when boss then jsonb_build_object('place',p.place,'guarantee',p.guarantee,'guarantor_id',p.guarantor_id,'location_file',p.location_file) else '{}'::jsonb end
 from qy_fees.plans p where p.student=who))
$$;
create function public.qy_payments(op text,d jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); boss boolean:=exists(select from public.qy_admins where user_id=me);
 target uuid:=coalesce((d->>'person')::uuid,me); kind text:=d->>'scope'; reason text:=nullif(trim(d->>'reason'),'');
 plan qy_fees.plans; proof qy_fees.proofs; due numeric:=(d->>'amount')::numeric; ref text:=upper(trim(d->>'ref'));
 result jsonb; admin_target boolean:=exists(select from public.qy_admins where user_id=target);
begin
 if me is null or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege;end if;
 if op='mine' then return qy_fees.snapshot(me,false);end if;
 if op in ('apply','pay') then
  if target<>me or qy_fees.blocked(me,'student') then raise insufficient_privilege;end if;
 elsif not boss then raise insufficient_privilege;
 elsif op='list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('person',m.user_id,'code',qy_network.code(m.user_id),'name',qy_campus.label(m.user_id),
    'manager',a.user_id is not null,'course',r.course,'status',r.status,'teacher',f.status,'partner',qy_network.is_partner(m.user_id),
    'review',j.review_id,'document',coalesce(j.latest_files->>'id',m.user_id::text||'/id.jpg'),
    'reported',i.reported,'currency',i.currency,'provider',i.provider)
    || qy_fees.snapshot(m.user_id,true) order by exists(select from qy_fees.proofs where student=m.user_id and state='pending') desc,m.member_no),'[]')
    from public.qy_members m left join public.qy_admins a using(user_id) left join public.qy_course_requests r using(user_id)
    left join public.qy_identity_requests j using(user_id) left join qy_campus.faculty f on f.person=m.user_id left join qy_billing.invoice i on i.student=m.user_id);
 elsif not exists(select from public.qy_members where user_id=target) then raise insufficient_privilege;
 elsif op='preview' then
  if qy_network.invites(target) then result:=qy_fees.preview(target);
  else result:=jsonb_build_object('depth',0,'preview_usd',0,'eligible',false,'live',false);end if;
  insert into qy_network.audit(actor,action,subject,detail) values(me,'fees.preview',target::text,result->>'depth');
  return result;
 elsif admin_target or me=target then raise insufficient_privilege;
 end if;
 perform pg_advisory_xact_lock(746321,19);
 select * into plan from qy_fees.plans where student=target for update;
 if op='apply' then
  perform qy_fees.apply_plan(me,d);return jsonb_build_object('ok',true);
 elsif op='pay' then
  if plan.started is null or due is null or due<=0 or due<>round(due,2) or due>least(15,100-plan.paid)
    or not exists(select from public.qy_course_requests where user_id=target and status='approved') then raise insufficient_privilege;end if;
  perform qy_fees.check_file(me,'payment',d->>'payment');
  insert into qy_fees.proofs(student,initial,tuition,verification,receipt,bucket)
   values(me,false,due,0,d->>'payment','qy-installments') returning * into proof;
 elsif op in ('approve','reject') then
  select * into strict proof from qy_fees.proofs where id=(d->>'id')::uuid and student=target and state='pending' for update;
  if op='approve' then
   if qy_fees.blocked(target,'student') or coalesce(length(ref),0) not between 4 and 90 or d->>'confirmed' is distinct from 'yes'
     or not exists(select from storage.objects where bucket_id=proof.bucket and name=proof.receipt)
     or (proof.initial and (plan.started is not null or not exists(select from public.qy_identity_requests where user_id=target and review_id=(d->>'review')::uuid and status<>'rejected')))
     or (not proof.initial and (plan.started is null or not exists(select from public.qy_course_requests where user_id=target and status='approved')))
    then raise insufficient_privilege;end if;
   update qy_fees.plans set paid=paid+proof.tuition,started=coalesce(started,now()),last_paid=now(),
      restart=restart or qy_fees.expired(plan) where student=target;
   if proof.initial then
    perform qy_billing.review(jsonb_build_object('op','decision','student',target,'review_id',d->>'review','previous','pending','has_course',true,'decision','approved'));
   end if;
  elsif reason is null or length(reason)>250 then raise insufficient_privilege;end if;
  update qy_fees.proofs set state=case when op='approve' then 'approved' else 'rejected' end,reviewed=now(),actor=me,
   note=case when op='reject' then reason end,transfer_ref=case when op='approve' then ref end where id=proof.id;
 elsif op='restart' then
  if not coalesce(plan.restart,false) or qy_fees.expired(plan) or qy_fees.blocked(target,'student') or plan.last_paid is distinct from (d->>'last')::timestamptz
  then raise insufficient_privilege;end if;
  update qy_fees.plans set restart=false where student=target;
 elsif op in ('hold','resume') then
  if reason is null or kind is null or kind not in ('student','teacher','partner','all') then raise insufficient_privilege;end if;
  insert into qy_fees.holds(person,scope,actor,reason,active) values(target,kind,me,reason,op='hold')
   on conflict(person,scope) do update set actor=me,reason=excluded.reason,active=excluded.active,changed=now()
    where qy_fees.holds.active<>excluded.active;
  if not found or (op='resume' and not exists(select from qy_fees.holds where person=target and scope=kind and not active)) then raise insufficient_privilege;end if;
 else raise insufficient_privilege;end if;
 insert into qy_network.audit(actor,action,subject,detail) values(me,'fees.'||op,target::text,
  case when op in ('hold','resume') then kind||' / '||reason else coalesce(proof.id::text,'restart') end);
 return jsonb_build_object('ok',true);
end$$;
revoke all on all functions in schema qy_fees from public,anon,authenticated;
revoke all on function public.qy_payments(text,jsonb) from public,anon,authenticated;
grant execute on function public.qy_payments(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
-- Abort the migration if the existing admin, payments inbox, or role checks fail.
do $check$
declare adm uuid:=(select user_id from public.qy_admins limit 1);
 sub text:=current_setting('request.jwt.claim.sub',true); items jsonb;
begin
 if adm is null then raise exception 'Missing manager';end if;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 items:=public.qy_payments('list');
 if coalesce(jsonb_array_length(items),0)<1 then raise exception 'missing list';end if;
 perform qy_fees.preview(adm);
 perform public.qy_management('overview');
 perform qy_billing.roster();
 perform public.qy_payments('mine');
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin
  perform public.qy_payments('list');raise exception 'exposed list';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',coalesce(sub,''),true);
end $check$;
