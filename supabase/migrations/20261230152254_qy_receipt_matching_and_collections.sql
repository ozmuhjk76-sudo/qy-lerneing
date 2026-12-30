-- The payment source is the bank evidence reviewed by the manager. No partner credits.
create table qy_fees.collections (
 source_key text primary key,
 person uuid not null references public.qy_members(user_id),
 kind text not null check(kind in ('direct','installment','teaching')),
 provider text not null,
 amount_usd numeric(12,2) not null check(amount_usd>0),
 verifier_usd numeric(12,2) not null default 0 check(verifier_usd in (0,20)),
 transfer_ref text unique,
 reviewer uuid not null, accepted_at timestamptz not null,
 historical boolean not null default false,
 check(historical or (transfer_ref is not null and length(transfer_ref) between 4 and 90))
);
alter table qy_fees.collections enable row level security;
revoke all on qy_fees.collections from public,anon,authenticated;
create index collections_owner on qy_fees.collections(person,accepted_at desc);
create function qy_fees.canonical_ref(v text) returns text language sql immutable set search_path='' as $$
 select nullif(upper(regexp_replace(translate(btrim(v),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[[:space:]]+','','g')),'')
$$;

-- Historical approvals must be tied to an admin decision, a course, a full amount and a receipt.
insert into qy_fees.collections(source_key,person,kind,provider,amount_usd,reviewer,accepted_at,historical)
 select 'course/'||i.serial,i.student,'direct',i.provider,i.usd,last_review.actor,last_review.at,true
 from qy_billing.invoice i join public.qy_course_requests r on i.student=r.user_id and i.course=r.course
 join public.qy_identity_requests j using(user_id)
 cross join lateral (select h.actor,h.at from qy_billing.review_history h join public.qy_admins a on a.user_id=h.actor
   where h.student=i.student and h.event='approved' and h.at>=r.created_at order by h.at desc limit 1) last_review
 where r.status='approved' and j.status='approved' and not i.legacy and i.usd=r.quoted_usd and i.reported>0
 and (i.currency<>'USD' or i.usd=i.reported)
 and not exists(select from public.qy_admins where user_id=i.student)
 and not exists(select from qy_fees.plans where student=i.student)
 and exists(select from storage.objects where bucket_id=case when j.latest_files->>'receipt' is not null or r.fee_object is null then 'qy-receipts' else 'qy-campus' end
  and name=coalesce(j.latest_files->>'receipt',r.fee_object,i.student::text||'/receipt.jpg'));
insert into qy_fees.collections(source_key,person,kind,provider,amount_usd,verifier_usd,transfer_ref,reviewer,accepted_at,historical)
 select 'part/'||p.id,p.student,'installment',i.provider,p.tuition,p.verification,qy_fees.canonical_ref(p.transfer_ref),p.actor,p.reviewed,true
 from qy_fees.proofs p join qy_billing.invoice i on i.student=p.student where p.state='approved';

create function qy_fees.post_collection() returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid; k text; src text; method text; amt numeric; fee numeric:=0;
 ref text:=qy_fees.canonical_ref(current_setting('qy.confirmed_ref',true));
begin
 if tg_table_schema='public' then
  if new.status<>'approved' or old.status='approved' then return new;end if;
  uid:=new.user_id;
  if exists(select from qy_fees.plans where student=uid) or exists(select from public.qy_admins where user_id=uid) then return new;end if;
  select 'course/'||i.serial,i.provider,i.usd into strict src,method,amt from qy_billing.invoice i
   join public.qy_identity_requests j on j.user_id=i.student and j.status='approved'
   where i.student=uid and i.usd=new.quoted_usd and i.reported>0 and i.course=new.course;
  k:='direct';
 elsif tg_table_schema='qy_campus' then
  if new.status<>'approved' or old.status='approved' then return new;end if;
  uid:=new.person; k:='teaching';src:='faculty/'||uid;method:=new.provider;amt:=new.fee_usd;
 else
  if new.state<>'approved' or old.state='approved' then return new;end if;
  uid:=new.student; k:='installment';src:='part/'||new.id;amt:=new.tuition;fee:=new.verification;
  ref:=qy_fees.canonical_ref(new.transfer_ref);
  select provider into strict method from qy_billing.invoice where student=uid;
 end if;
 if not exists(select from public.qy_admins where user_id=auth.uid()) then raise insufficient_privilege;end if;
 if exists(select from qy_fees.collections where source_key=src) then return new;end if;
 if ref is null or length(ref) not between 4 and 90 then raise exception using errcode='QY009',message='Check transfer reference';end if;
 insert into qy_fees.collections(source_key,person,kind,provider,amount_usd,verifier_usd,transfer_ref,reviewer,accepted_at)
 values(src,uid,k,method,amt,fee,ref,auth.uid(),now());
 insert into qy_network.audit(actor,action,subject,detail) values(auth.uid(),'billing.collected',uid::text,src);
 return new;
end$$;
revoke all on function qy_fees.canonical_ref(text), qy_fees.post_collection() from public,anon,authenticated;
create trigger qy_collected_direct after update of status on public.qy_course_requests for each row execute function qy_fees.post_collection();
create trigger qy_collected_teacher after update of status on qy_campus.faculty for each row execute function qy_fees.post_collection();
create trigger qy_collected_part after update of state on qy_fees.proofs for each row execute function qy_fees.post_collection();

create or replace function public.qy_review(d jsonb) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
 perform set_config('qy.confirmed_ref',coalesce(d->>'payment_ref',''),true);
 result:=qy_billing.review(d);
 perform set_config('qy.confirmed_ref','',true);
 return result;
end$$;
create or replace function public.qy_campus(op text,d jsonb default '{}') returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
 perform set_config('qy.confirmed_ref',coalesce(d->>'payment_ref',''),true);
 result:=qy_campus.dispatch(op,d);
 perform set_config('qy.confirmed_ref','',true);
 return result;
end$$;
create function qy_fees.receipts(who uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('kind',e.kind,'usd',e.amount_usd,'provider',e.provider,'verification',e.verifier_usd,
  'confirmed',e.accepted_at,'historical',e.historical,'reference',case when e.transfer_ref is not null then right(e.transfer_ref,4) end,
  'active',case when e.kind='teaching' then true else coalesce(r.status='approved',false) and not exists(select from qy_network.qualified_sales s where s.customer=who and s.refunded is not null) end)
  order by e.accepted_at desc),'[]') from qy_fees.collections e left join public.qy_course_requests r on r.user_id=e.person where e.person=who
$$;
revoke all on function qy_fees.receipts(uuid) from public,anon,authenticated;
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
  'split_plan',exists(select from qy_fees.plans where student=m.user_id),
  'has_charge',exists(select from qy_fees.collections e where e.person=m.user_id and e.kind='direct'),
  'reported',i.reported,'currency',i.currency,'installments',exists(select from qy_fees.plans where student=m.user_id and started is null),'portrait',exists(select from storage.objects o where o.bucket_id='qy-portraits' and o.name=m.user_id::text||'/portrait.jpg'),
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
CREATE OR REPLACE FUNCTION public.qy_payments(op text, d jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'collections',qy_fees.receipts(m.user_id),
    'inviter',(select qy_network.code(f.referrer) from qy_network.referrals f where f.customer=m.user_id),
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
end$function$;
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
   'verifier_usd',(select count(*)*20 from qy_fees.plans where started is not null),'teaching_usd',(select coalesce(sum(amount_usd),0) from qy_fees.collections where kind='teaching'),
   'financial',qy_network.summary(),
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

do $test$
declare owner_id uuid; before_sub text:=current_setting('request.jwt.claim.sub',true); results jsonb;
begin
 select user_id into strict owner_id from public.qy_admins a join public.qy_members m using(user_id) where m.member_no=1;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 results:=public.qy_payments('list');
 if jsonb_array_length(results)<1 or qy_fees.canonical_ref(' ٠١A 2 ')<>'01A2' then raise exception 'collection smoke test'; end if;
 perform qy_billing.roster();perform public.qy_management('overview');perform public.qy_campus('manage');
 if exists(select from qy_fees.collections where person=owner_id and historical and kind='direct') then raise exception 'owner invoice';end if;
 perform set_config('request.jwt.claim.sub',coalesce(before_sub,''),true);
end $test$;
notify pgrst,'reload schema';
