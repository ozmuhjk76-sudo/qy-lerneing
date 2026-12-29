create schema qy_restore_dec30_program;
revoke all on schema qy_restore_dec30_program from public,anon,authenticated,service_role;
create table qy_restore_dec30_program.previous_routines as select pg_get_functiondef(oid) ddl from pg_proc where proname in ('qy_finance','qy_admin_partner_enrollment','binary_api') and pronamespace in ('public'::regnamespace,'qy_network'::regnamespace);
create table qy_restore_dec30_program.prior_approvals as table qy_network.manual_enrollments;
revoke all on all tables in schema qy_restore_dec30_program from public,anon,authenticated,service_role;
-- Applications are created only by the server after verifying the student's mailbox.
create table qy_network.applications(
 student uuid primary key references public.qy_members(user_id) on delete cascade,
 submitted timestamptz not null default now(), state text not null default 'pending' check(state in ('pending','approved','rejected')),
 reviewer uuid references public.qy_admins(user_id), decided timestamptz, reason text check(length(reason)<=240)
);
create table qy_network.payout_checks(
 actor uuid primary key references public.qy_partner_credentials(partner_auth_id) on delete cascade,
 id uuid unique not null default gen_random_uuid(), amount int not null check(amount>0), beneficiary text not null check(length(beneficiary) between 3 and 150),
 country text not null, method text not null, expires timestamptz not null
);
alter table qy_network.applications enable row level security;
alter table qy_network.payout_checks enable row level security;
revoke all on qy_network.applications,qy_network.payout_checks from public,anon,authenticated,service_role;
insert into qy_network.applications(student,submitted,state,reviewer,decided)
 select student,enrolled_at,'approved',manager,enrolled_at from qy_network.manual_enrollments;

create function public.qy_application_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('state',case when m.member_no=1 then 'root' when a.state is not null then a.state
 when r.user_id is null then 'course' else 'ready' end, 'reason',a.reason,'paid',qy_network.paid100(m.user_id))
 from public.qy_members m left join public.qy_course_requests r on r.user_id=m.user_id
 left join qy_network.applications a on a.student=m.user_id where m.user_id=auth.uid()
$$;
create function public.qy_reject_application(student_id uuid,code_in text,note text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(746321,19);
 if not exists(select from public.qy_admins a join public.qy_members m using(user_id) where a.user_id=auth.uid() and member_no=1)
 or qy_network.code(student_id) is distinct from code_in or length(trim(coalesce(note,''))) not between 3 and 240 then raise insufficient_privilege;end if;
 update qy_network.applications set state='rejected',reason=trim(note),decided=now(),reviewer=auth.uid()
 where student=student_id and state='pending';
 if not found then raise insufficient_privilege;end if;
 insert into qy_network.audit(actor,action,subject,detail) values(auth.uid(),'partner.rejected',code_in,trim(note));
 return '{"ok":true}';
end$$;
revoke all on function public.qy_application_status(), public.qy_reject_application(uuid,text,text) from public,anon;
grant execute on function public.qy_application_status(), public.qy_reject_application(uuid,text,text) to authenticated;

create function public.qy_verify_program(p_action text,p_actor uuid,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare student_id uuid; mail text; chk qy_network.payout_checks%rowtype; qty int;
begin
 perform pg_catalog.pg_advisory_xact_lock(746321,19);
 if p_action='apply' then
  if not exists(select from public.qy_members m join public.qy_course_requests r using(user_id) where m.user_id=p_actor and m.member_no>1)
    or exists(select from public.qy_admins where user_id=p_actor) then raise insufficient_privilege;end if;
  insert into qy_network.applications(student) values(p_actor)
   on conflict(student) do update set submitted=now(),state='pending',reviewer=null,reason=null,decided=null
    where qy_network.applications.state='rejected';
  if found then insert into qy_network.audit(actor,action,subject,detail) values(p_actor,'partner.applied',qy_network.code(p_actor),'Email verified');end if;
  return jsonb_build_object('state',(select state from qy_network.applications where student=p_actor));
 end if;
 select c.user_id,u.email into student_id,mail from public.qy_partner_credentials c join auth.users u on u.id=c.user_id where c.partner_auth_id=p_actor;
 if student_id is null or mail is null or not qy_network.is_partner(student_id) then raise insufficient_privilege;end if;
 if p_action='lookup' then return jsonb_build_object('student',student_id,'email',mail); end if;
 if p_action='start' then
   qty:=(p_data->>'amount')::int;
   if exists(select from qy_network.payout_checks where actor=p_actor and expires>now()+interval '4 minutes')
    or not exists(select from qy_billing.route r where r.country=p_data->>'country' and r.provider=p_data->>'method')
    then raise insufficient_privilege;end if;
 elsif p_action='finish' then
   select * into strict chk from qy_network.payout_checks where actor=p_actor and id=(p_data->>'id')::uuid and expires>now() for update;
   qty:=chk.amount;
 else raise insufficient_privilege; end if;
 if qty is null or qty<=0 or qty>coalesce((qy_network.balance(student_id)->>'available')::bigint,0)
 or exists(select from qy_network.withdrawals where owner_id=student_id and status in ('pending','approved')) then raise insufficient_privilege;end if;
 if p_action='start' then
  insert into qy_network.payout_checks(actor,amount,beneficiary,country,method,expires)
    values(p_actor,qty,trim(p_data->>'beneficiary'),p_data->>'country',p_data->>'method',now()+interval '5 minutes')
    on conflict(actor) do update set amount=excluded.amount,beneficiary=excluded.beneficiary,country=excluded.country,method=excluded.method,expires=excluded.expires,id=excluded.id
    returning * into chk;
  return jsonb_build_object('id',chk.id);
 end if;
 insert into qy_network.withdrawals(id,owner_id,amount,beneficiary,country,method) values(chk.id,student_id,qty,chk.beneficiary,chk.country,chk.method);
 delete from qy_network.payout_checks where actor=p_actor;
 insert into qy_network.audit(actor,action,subject,detail) values(p_actor,'withdrawal.request',chk.id::text,'Password and email verified');
 return '{"ok":true}';
end$$;
revoke all on function public.qy_verify_program(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.qy_verify_program(text,uuid,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.qy_admin_partner_enrollment(p_student uuid DEFAULT NULL::uuid, p_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor_id uuid:=auth.uid(); result jsonb; member_code text;
begin
 if not exists(select 1 from public.qy_admins a join public.qy_members m using(user_id)
    where a.user_id=actor_id and m.member_no=1)
    or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then
    raise insufficient_privilege;
 end if;
 if p_student is null and p_code is null then
   select coalesce(jsonb_agg(jsonb_build_object('student',m.user_id,'code',qy_network.member_code(m.member_no),
     'state',a.state,'submitted',a.submitted,'reason',a.reason,'name',i.full_name,'course',r.course,'registered',e.student is not null,
     'activated',c.user_id is not null,'eligible',qy_network.paid100(m.user_id)) order by m.member_no),'[]'::jsonb)
   into result from public.qy_members m
   join qy_network.applications a on a.student=m.user_id
   join public.qy_course_requests r on r.user_id=m.user_id
   join qy_billing.invoice i on i.student=m.user_id
   left join qy_network.manual_enrollments e on e.student=m.user_id
   left join public.qy_partner_credentials c on c.user_id=m.user_id
   where m.member_no>1;
   return result;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(746321,19);
 select qy_network.member_code(m.member_no) into member_code from public.qy_members m
 where m.user_id=p_student and m.member_no>1 for update;
 if member_code is null or p_code is distinct from member_code or not qy_network.paid100(p_student)
 or exists(select 1 from public.qy_admins where user_id=p_student)
 or exists(select 1 from qy_network.partners where person=p_student and not active)
 then raise insufficient_privilege; end if;
 update qy_network.applications set state='approved',reviewer=actor_id,decided=now(),reason=null where student=p_student and state='pending';
 if not found then
  if exists(select from qy_network.manual_enrollments where student=p_student) then return jsonb_build_object('registered',true,'created',false);end if;
  raise insufficient_privilege;
 end if;
 insert into qy_network.manual_enrollments(student,manager) values(p_student,actor_id) on conflict do nothing;
 if not found then return jsonb_build_object('registered',true,'created',false); end if;
 insert into qy_network.partners(person) values(p_student) on conflict do nothing;
 if not exists(select from qy_network.referrals where customer=p_student) and not exists(select from qy_network.branches where student_id=p_student) then
   insert into qy_network.branches(sponsor_id,side) values(actor_id,'right'),(actor_id,'left') on conflict do nothing;
   perform qy_network.place_next(p_student,actor_id);
 end if;
 insert into qy_network.audit(actor,action,subject,detail) values(actor_id,'partner.enrolled',member_code,'Verified application and approved tuition');
 return jsonb_build_object('registered',true,'created',true);
end$function$
;
CREATE OR REPLACE FUNCTION public.qy_finance(operation text, payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor_id uuid:=auth.uid(); uid uuid; manager boolean; rid uuid; req qy_network.withdrawals%rowtype;
 next_state text; ref text; amount_yer int; result jsonb; offset_rows int:=least(greatest(coalesce((payload->>'page')::int,0),0),100000)*20;
begin
 if actor_id is null then raise insufficient_privilege; end if;
 manager:=exists(select 1 from public.qy_admins where user_id=actor_id);
 if operation in ('request','review') then perform pg_catalog.pg_advisory_xact_lock(746321,19); end if;
 if operation in ('wallet','request') then
   select user_id into uid from public.qy_partner_credentials where partner_auth_id=actor_id;
   if uid is null or not qy_network.is_partner(uid) then raise insufficient_privilege; end if;
   if operation='request' then raise insufficient_privilege; end if;
 elsif not manager then raise insufficient_privilege;
 elsif operation='review' then
   rid:=(payload->>'id')::uuid; next_state:=payload->>'status';ref:=nullif(trim(payload->>'reference'),'');
   select * into req from qy_network.withdrawals where id=rid for update;
   if not found or req.owner_id=actor_id or not ((req.status='pending' and next_state in ('approved','rejected')) or (req.status='approved' and next_state in ('paid','rejected'))) then
    return '{"error":"تعذر الانتقال لهذه الحالة. حدّث السجل."}';
   end if;
   if next_state<>'rejected' and (qy_network.balance(req.owner_id)->>'available')::bigint<0 then return '{"error":"تغيّر رصيد الشريك. راجع التسويات."}';end if;
   if next_state in ('rejected','paid') and (ref is null or length(ref) not between 3 and 160) then return '{"error":"أدخل السبب أو مرجع التحويل."}';end if;
   if next_state='approved' then ref:=null;end if;
   update qy_network.withdrawals set status=next_state,reference=ref,reviewer=actor_id,reviewed_at=clock_timestamp() where id=rid;
   insert into qy_network.audit(actor,action,subject,detail) values(actor_id,'withdrawal.'||next_state,rid::text,req.amount::text||' YER');
   return '{"ok":true}';
 elsif operation='audit' then
   select coalesce(jsonb_agg(x),'[]') into result from (select a.action,a.subject,a.detail,a.at,a.actor from qy_network.audit a order by a.id desc limit 21 offset offset_rows) x;
   return jsonb_build_object('rows',result);
 elsif operation='members' then
   select coalesce(jsonb_agg(x),'[]') into result from (
    select qy_network.member_code(m.member_no) code,u.raw_user_meta_data->>'name_ar' as name,r.course,r.status,
     c.user_id is not null as partner,case when c.user_id is not null then qy_network.balance(m.user_id) end balance
    from public.qy_members m join auth.users u on u.id=m.user_id
    left join public.qy_course_requests r on r.user_id=m.user_id left join public.qy_partner_credentials c on c.user_id=m.user_id
    where coalesce(payload->>'filter','')<>'partners' or c.user_id is not null
    order by m.member_no desc limit 21 offset offset_rows) x;
   return jsonb_build_object('rows',result);
 elsif operation<>'withdrawals' then raise insufficient_privilege;end if;
 select coalesce(jsonb_agg(x),'[]') into result from (
  select w.id,qy_network.member_code(m.member_no) code,w.beneficiary,w.country,w.method,w.amount,w.status,w.reference,w.created_at
  from qy_network.withdrawals w join public.qy_members m on m.user_id=w.owner_id
  where (uid is null or w.owner_id=uid)
  order by (w.status in ('pending','approved')) desc,w.created_at desc,w.id limit 21 offset offset_rows) x;
 return jsonb_build_object('rows',result,'balance',case when uid is not null then qy_network.balance(uid) end);
end $function$
;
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
   where i.student=target and cr.status='approved' and i.serial=(d->>'invoice')::bigint and i.reported>0 and i.usd>0 and i.course=cr.course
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
end$function$
;
-- Private portrait, never reuse an ID selfie on a printable card.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('qy-portraits','qy-portraits',false,2097152,array['image/jpeg']);
create policy qy_portrait_insert on storage.objects for insert to authenticated
with check(bucket_id='qy-portraits' and name=(select auth.uid())::text||'/portrait.jpg'
and coalesce((select auth.jwt())->'app_metadata'->>'qy_partner_only','false')<>'true');
create policy qy_portrait_view on storage.objects for select to authenticated
using(bucket_id='qy-portraits' and name=(select auth.uid())::text||'/portrait.jpg');

-- Read-only USD illustration, independent of the YER settlement ledger.
create function public.qy_level_preview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare owner_id uuid; depth int;
begin
 select user_id into owner_id from public.qy_admins a join public.qy_members m using(user_id) where m.member_no=1 and a.user_id=auth.uid();
 if owner_id is null then
  select user_id into owner_id from public.qy_partner_credentials where partner_auth_id=auth.uid();
  if owner_id is null or not qy_network.is_partner(owner_id) then raise insufficient_privilege; end if;
 end if;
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
end$$;
revoke all on function public.qy_level_preview() from public,anon;
grant execute on function public.qy_level_preview() to authenticated;
notify pgrst,'reload schema';
