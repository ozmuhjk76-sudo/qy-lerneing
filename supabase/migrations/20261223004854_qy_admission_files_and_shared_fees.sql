-- Additional admission documents are opt-in. Previous IDs, payments and approvals stay intact.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('qy-qualifications','qy-qualifications',false,5242880,array['image/jpeg','image/png','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
create table qy_campus.credentials(
 id uuid primary key default gen_random_uuid(),person uuid not null references public.qy_members(user_id) on delete cascade,
 kind text not null check(kind in ('school','cv','certificate')),path text not null unique,
 consent_at timestamptz not null default now(),current_file boolean not null default true,
 ticket uuid, leased_until timestamptz, sent_at timestamptz, attempts int not null default 0);
alter table qy_campus.credentials enable row level security;
revoke all on qy_campus.credentials from public,anon,authenticated;
create index credential_owner on qy_campus.credentials(person,current_file,kind);
create function qy_campus.valid_path(p text,k text) returns boolean language sql stable security definer set search_path='' as $$
 select qy_campus.valid() and split_part(p,'/',1)=auth.uid()::text and split_part(p,'/',2)=k
 and p ~ '^[0-9a-f-]{36}/(cv|school|certificate)/[0-9a-f-]{36}\.(jpg|png|pdf|docx)$' and (k='cv' or p !~ '\.docx$')
$$;
create policy qualifications_put on storage.objects for insert to authenticated with check
 (bucket_id='qy-qualifications' and qy_campus.valid_path(name,split_part(name,'/',2)));
create policy qualifications_get on storage.objects for select to authenticated using
 (bucket_id='qy-qualifications' and qy_campus.read_ok(name));
create function qy_campus.portfolio(who uuid,mode text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'path',path,'sent',sent_at is not null) order by kind desc,path),'[]'::jsonb)
 from qy_campus.credentials where person=who and current_file and (kind='school')=(mode='school')
$$;
create function qy_campus.documents(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();who uuid:=coalesce((d->>'person')::uuid,me);mode text:=d->>'mode'; files jsonb:=d->'files';it jsonb; k text;p text; item qy_campus.credentials; code text;
begin
 if not qy_campus.valid() or (who<>me and not qy_campus.admin()) then raise insufficient_privilege;end if;
 select qy_network.member_code(member_no) into strict code from public.qy_members where user_id=who;
 if op in ('get','save') and mode in ('school','faculty') then
  if op='save' then
   if who<>me or d->>'consent' is distinct from 'yes' or jsonb_typeof(files) is distinct from 'array'
    or (case when mode='school' then jsonb_array_length(files)=1 and files->0->>'kind'='school'
     else jsonb_array_length(files) between 2 and 6 and files->0->>'kind'='cv' and not exists(
       select 1 from jsonb_array_elements(files) with ordinality as a(v,n) where n>1 and v->>'kind' is distinct from 'certificate') end) is not true then raise insufficient_privilege; end if;
   perform 1 from public.qy_members where user_id=me for update;
   if exists(select from qy_campus.credentials where person=me and current_file and (kind='school')=(mode='school')) then
    if (mode='school' and not exists(select from public.qy_identity_requests where user_id=me and status='rejected'))
     or (mode='faculty' and not exists(select from qy_campus.faculty where person=me and status='rejected'))
     or exists(select from qy_campus.credentials where person=me and current_file and (kind='school')=(mode='school') and consent_at>=
       case when mode='faculty' then (select updated from qy_campus.faculty where person=me) else coalesce((select max(at) from qy_billing.review_history where student=me),'-infinity'::timestamptz) end)
    then raise insufficient_privilege;end if;
    update qy_campus.credentials set current_file=false where person=me and (kind='school')=(mode='school');
   end if;
   for it in select value from jsonb_array_elements(files) loop
    k:=it->>'kind';p:=it->>'path';
    if qy_campus.valid_path(p,k) is not true or not exists(select from storage.objects where bucket_id='qy-qualifications' and name=p)
    then raise insufficient_privilege;end if;
    insert into qy_campus.credentials(person,kind,path) values(me,k,p);
   end loop;
  end if;
  return qy_campus.portfolio(who,mode);
 elsif op='claim' then
  select * into item from qy_campus.credentials where person=who and current_file and sent_at is null
   and (leased_until is null or leased_until<now()) order by consent_at,kind desc,path limit 1 for update skip locked;
  if not found then return '{}'::jsonb;end if;
  update qy_campus.credentials set ticket=gen_random_uuid(),leased_until=now()+interval '2 minutes',attempts=attempts+1
   where id=item.id returning * into item;
  return jsonb_build_object('ticket',item.ticket,'path',item.path,'kind',item.kind,'code',code);
 elsif op='delivered' then
  update qy_campus.credentials set sent_at=now(),ticket=null where person=who and ticket=(d->>'ticket')::uuid and sent_at is null;
  if not found then raise insufficient_privilege;end if;
  return '{"ok":true}';
 else raise insufficient_privilege;end if;
end $$;
create function public.qy_documents(op text,d jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select qy_campus.documents(op,d)
$$;
revoke all on function public.qy_documents(text,jsonb),qy_campus.documents(text,jsonb),qy_campus.portfolio(uuid,text),qy_campus.valid_path(text,text) from public,anon,authenticated;
grant execute on function public.qy_documents(text,jsonb),qy_campus.documents(text,jsonb),qy_campus.valid_path(text,text) to authenticated;

alter table qy_campus.faculty add column full_name text,add column phone text,add column reported numeric(14,2) check(reported>0 and reported<='999999999999.99'::numeric),add column currency text check(currency ~ '^[A-Z]{3}$');
alter table public.qy_course_requests add column fee_object text unique;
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
CREATE OR REPLACE FUNCTION qy_network.validate_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if tg_op='INSERT' then
   new.fee_object:=nullif(current_setting('qy.billing_form',true),'')::jsonb->>'fee_object';
   if new.fee_object is not null and (split_part(new.fee_object,'/',2)<>'fee' or not qy_campus.upload_ok(new.fee_object)
       or exists(select from qy_campus.faculty where receipt=new.fee_object)) then raise insufficient_privilege;end if;
   select coalesce((select c.price_usd from public.qy_courses c where c.specialty=new.specialty and c.title=new.course and c.is_published),50) into new.quoted_usd;
 end if;
 if auth.uid() is not null and (tg_op='INSERT' or new.status='approved') then
   if not exists(select 1 from storage.objects where bucket_id=case when new.fee_object is null then 'qy-receipts' else 'qy-campus' end and name=coalesce(new.fee_object,new.user_id::text||'/receipt.jpg'))
     or (select count(*) from storage.objects where bucket_id='qy-identity' and name in (new.user_id::text||'/id.jpg',new.user_id::text||'/selfie.jpg'))<>2 then
     raise exception 'Missing required purchase documents';
   end if;
 end if;
 return new;
end $function$
;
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
  'documents',qy_campus.portfolio(m.user_id,'school'),'fee_object',r.fee_object,'user_id',m.user_id,'member',qy_network.member_code(m.member_no),
  'name',coalesce(nullif(i.full_name,''),nullif(u.raw_user_meta_data->>'name_ar',''),nullif(u.raw_user_meta_data->>'name_en',''),'عضو الأكاديمية'),
  'partner',p.user_id is not null,'sponsor',coalesce(qy_network.member_code(s.member_no),m.inviter_code),
  'side',b.side,'course',r.course,'status',r.status,'registered',m.created_at,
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
 left join qy_network.branches b on b.student_id=m.user_id
 left join public.qy_members s on s.user_id=b.sponsor_id;
 return result;
end $function$
;
