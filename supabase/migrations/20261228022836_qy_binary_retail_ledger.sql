-- Private sales ledger. Reuse qy_members, partner_credentials, branches, withdrawals and audit.
do $$begin
 if exists(select from qy_network.level_entries) or exists(select from qy_network.withdrawals) then raise exception 'Reconcile legacy obligations before rollout'; end if;
end$$;
set local search_path=pg_catalog,qy_network,pg_temp;
create table qy_network.partners(
 person uuid primary key references public.qy_members(user_id), handle uuid not null unique default gen_random_uuid(),
 active boolean not null default true, joined timestamptz not null default now());
insert into partners(person,joined) select user_id,created_at from public.qy_partner_credentials;
create table qy_network.referrals(
 customer uuid primary key references auth.users(id), referrer uuid not null references partners, created timestamptz default now(),
 check(customer<>referrer));
insert into referrals(customer,referrer) select student_id,sponsor_id from branches where student_id is not null;
create index referral_owner on referrals(referrer);
create view qy_network.binary_tree with (security_invoker=true) as select sponsor_id as parent,side,student_id as child from branches;
create view qy_network.audit_logs with (security_invoker=true) as select * from audit;
create view qy_network.withdrawal_requests with (security_invoker=true) as select * from withdrawals;
create table qy_network.commission_settings(
 id boolean primary key default true check(id), live boolean not null default false,
 first_n int not null default 1 check(first_n between 1 and 100),
 second_n int not null default 3 check(second_n>first_n and second_n<=500),
 first_pay int not null default 14000 check(first_pay between 1 and 10000000),
 second_pay int not null default 14000 check(second_pay between 1 and 10000000),
 cap_pct int not null default 0 check(cap_pct between 0 and 100),
 cadence text not null default 'week' check(cadence in ('week','month')),
 reserve bigint not null default 0 check(reserve>=0), authorized_by uuid, verified_at timestamptz,
 check(first_pay%(2*first_n)=0 and second_pay%(2*(second_n-first_n))=0));
insert into commission_settings default values;
create table qy_network.partner_ranks(tier int primary key check(tier between 1 and 7),label text unique not null check(length(label) between 2 and 36),minimum bigint not null check(minimum>=0),direct int not null check(direct>=0));
insert into partner_ranks values (1,'Partner',0,0),(2,'Bronze',50000,1),(3,'Silver',150000,2),(4,'Gold',350000,3),(5,'Platinum',750000,5),(6,'Diamond',1500000,8),(7,'Ambassador',3000000,12);
create table qy_network.qualified_sales(
 customer uuid primary key references public.qy_members(user_id),invoice bigint unique not null, gross bigint not null check(gross between 1 and 1000000000000),
 costs bigint not null check(costs>=0 and costs<gross),cap bigint not null check(cap>=0 and cap<=gross-costs),
 approved_by uuid not null, booked timestamptz not null default now(), refunded timestamptz,reason text);
create table qy_network.commission_cycles(id bigint generated always as identity primary key,cutoff timestamptz not null unique,closed timestamptz default now(),admin_id uuid not null,terms jsonb not null);
create table qy_network.commissions(
 id bigint generated always as identity primary key, owner_id uuid not null references partners,stage int not null check(stage in(1,2)),
 amount int not null check(amount>0), booked timestamptz not null default now(),cycle bigint references commission_cycles,reversed timestamptz);
create unique index active_milestone on commissions(owner_id,stage) where reversed is null;
create table qy_network.volume_points(
 owner_id uuid references partners,customer uuid references qualified_sales,side text not null check(side in ('left','right')),
 depth int not null check(depth>0),award bigint references commissions,charge int not null default 0,
 check((charge>0 and award is not null) or (charge=0 and award is null)),primary key(owner_id,customer),check(owner_id<>customer));
create index point_budgets on volume_points(customer);
create index point_award on volume_points(award) where award is not null;
create table qy_network.wallet_transactions(
 id bigint generated always as identity primary key,owner_id uuid not null references partners,kind text not null,amount bigint not null,
 reference text not null,posted timestamptz not null default clock_timestamp(),unique(kind,reference));
create index wallet_by_partner on wallet_transactions(owner_id,id desc);
create view qy_network.wallets with (security_invoker=true) as
 select p.person,coalesce(sum(c.amount) filter(where c.cycle is null),0) pending,
 coalesce(sum(c.amount) filter(where c.cycle is not null),0) approved from partners p left join commissions c on c.owner_id=p.person and c.reversed is null group by p.person;
do $$ declare t text;begin
 foreach t in array array['partners','referrals','commission_settings','partner_ranks','qualified_sales','commission_cycles','commissions','volume_points','wallet_transactions'] loop
 execute format('alter table qy_network.%I enable row level security',t);
 end loop;
end $$;
create or replace function qy_network.is_partner(p_user uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.qy_partner_credentials c join qy_network.partners p on p.person=c.user_id where c.user_id=p_user and p.active)
$$;
-- Retire the prior headcount accrual, including branch callbacks.
create or replace function qy_network.sync_up(p_start uuid) returns void language plpgsql set search_path='' as $$begin return;end$$;
create or replace function qy_network.on_partner_change() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
begin
 if tg_op='INSERT' then
 insert into partners(person) values(new.user_id) on conflict do nothing;
 insert into branches(sponsor_id,side) values(new.user_id,'left'),(new.user_id,'right') on conflict do nothing;
 else update partners set active=false where person=old.user_id;end if;return null;
end$$;
create or replace function public.qy_branch_invite(p_ticket uuid) returns jsonb language sql stable security definer set search_path=pg_catalog,qy_network,pg_temp as $$
 select jsonb_build_object('member',member_code(m.member_no),'side',b.side)
 from partners p join public.qy_members m on m.user_id=p.person left join branches b on b.sponsor_id=p.person and b.invite_id=p_ticket and b.student_id is null
 where (p.handle=p_ticket or b.invite_id=p_ticket) and is_partner(p.person) limit 1
$$;
create or replace function qy_network.on_signup() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
declare ticket uuid;inv uuid;
begin
 if coalesce(new.raw_app_meta_data->>'qy_partner_only','')='true' then return null;end if;
 ticket:=nullif(new.raw_user_meta_data->>'qy_invite','')::uuid;if ticket is null then return null;end if;
 perform pg_advisory_xact_lock(746321,19);
 select person into inv from partners where handle=ticket and is_partner(person);
 if not found then
 update branches set student_id=new.id where invite_id=ticket and student_id is null and is_partner(sponsor_id) returning sponsor_id into inv;
 end if;
 if inv is null then raise exception 'QY invitation unavailable';end if;
 insert into referrals(customer,referrer) values(new.id,inv);return null;
end$$;
create function qy_network.ancestors(child uuid) returns table(person uuid,leg text,hops int) language sql stable set search_path=pg_catalog,qy_network,pg_temp as $$
 with recursive a as (
 select sponsor_id,side,1 n from branches where student_id=child
 union all select b.sponsor_id,b.side,a.n+1 from branches b join a on b.student_id=a.sponsor_id
 ) select * from a
$$;
create function qy_network.guard_slot() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
begin
 perform pg_advisory_xact_lock(746321,19);
 if new.student_id is not null and (new.student_id=new.sponsor_id or exists(select from ancestors(new.sponsor_id) where person=new.student_id)) then raise exception 'cycle';end if;
 if tg_op='UPDATE' and old.student_id is not null and old.student_id is distinct from new.student_id then raise exception 'occupied';end if;
 return new;
end$$;
create trigger protect_binary before insert or update of student_id,sponsor_id,side on branches for each row execute function guard_slot();
create or replace function qy_network.balance(uid uuid) returns jsonb language sql stable set search_path=pg_catalog,qy_network,pg_temp as $$
 with c as (select coalesce(sum(amount) filter(where cycle is null),0) p,coalesce(sum(amount) filter(where cycle is not null),0) a from commissions where owner_id=uid and reversed is null),
 w as (select coalesce(sum(amount) filter(where status in ('pending','approved')),0) held,coalesce(sum(amount) filter(where status='paid'),0) paid from withdrawals where owner_id=uid)
 select jsonb_build_object('earned',p+a,'pending',p,'approved',a,'held',held,'paid',paid,'available',a-held-paid) from c,w
$$;
create function qy_network.guard_payout() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
begin
 if new.status in ('approved','paid') and not is_partner(new.owner_id) then raise exception 'Inactive partner';end if;
 return new;
end$$;
create trigger active_payee before update of status on withdrawals for each row execute function guard_payout();
create function qy_network.log_cash() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
begin
 insert into wallet_transactions(owner_id,kind,amount,reference) values(new.owner_id,'withdrawal.'||new.status,case when new.status='pending' then -new.amount when new.status='rejected' then new.amount else 0 end,new.id::text);
 return null;
end$$;
create trigger record_cash after insert or update of status on withdrawals for each row execute function log_cash();
create function qy_network.immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'append only';end$$;
create trigger lock_ledger before update or delete on wallet_transactions for each row execute function immutable();
create trigger lock_audit before update or delete on audit for each row execute function immutable();
create function qy_network.limit_sale() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
declare limit_y bigint;
begin
 select cap into strict limit_y from qualified_sales where customer=new.customer for update;
 if (select sum(charge) from volume_points where customer=new.customer)>limit_y then raise exception 'Over budget';end if;
 return null;
end$$;
create trigger enforce_sale_cap after insert or update of charge on volume_points for each row execute function limit_sale();
create function qy_network.compute(who uuid) returns void language plpgsql set search_path=pg_catalog,qy_network,pg_temp as $$
declare cfg commission_settings;n int;reward int;unit int;lvl int;ids uuid[];cid bigint;
begin
 select * into cfg from commission_settings;
 if not cfg.live or not is_partner(who) then return; end if;

 for lvl in 1..2 loop
  if exists(select from commissions where owner_id=who and stage=lvl and reversed is null) then continue;end if;
  n:=case when lvl=1 then cfg.first_n else cfg.second_n-cfg.first_n end;
  reward:=case when lvl=1 then cfg.first_pay else cfg.second_pay end;
  unit:=reward/(2*n);
  select array_agg(z.customer) into ids from (
   select v.customer,row_number() over(partition by v.side order by s.booked,s.invoice) rn
   from volume_points v join qualified_sales s using(customer)
   where v.owner_id=who and v.award is null and s.refunded is null
    and s.cap-coalesce((select sum(x.charge) from volume_points x where x.customer=s.customer),0)>=unit
  ) z where z.rn<=n;
  if coalesce(cardinality(ids),0)<>2*n then return;end if;
  insert into commissions(owner_id,stage,amount) values(who,lvl,reward) returning id into cid;
  update volume_points set charge=unit,award=cid where owner_id=who and customer=any(ids);
  insert into wallet_transactions(owner_id,kind,amount,reference) values(who,'pending',reward,cid::text);
 end loop;
end$$;
create function qy_network.undo_sale(buyer uuid,why text) returns void language plpgsql set search_path=pg_catalog,qy_network,pg_temp as $$
declare item record;
begin
 perform pg_advisory_xact_lock(746321,19);
 update qualified_sales set refunded=now(),reason=why where customer=buyer and refunded is null;
 if not found then return;end if;
 for item in
  select c.* from commissions c join volume_points v on v.owner_id=c.owner_id join commissions orig on orig.id=v.award
  where v.customer=buyer and c.stage>=orig.stage and c.reversed is null order by c.stage desc
 loop
  update commissions set reversed=now() where id=item.id;
  update volume_points set award=null,charge=0 where award=item.id;
  insert into wallet_transactions(owner_id,kind,amount,reference) values(item.owner_id,case when item.cycle is null then 'void' else 'reversal' end,-item.amount,item.id::text);
 end loop;
 insert into audit(actor,subject,action,detail) values(auth.uid(),buyer::text,'binary.reversal',why);
end$$;
create or replace function qy_network.on_course_change() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
begin
 if tg_op='DELETE' or (tg_op='UPDATE' and old.status='approved' and new.status<>'approved') then
 perform undo_sale(old.user_id,'Approval revoked');end if;return null;
end$$;
create function qy_network.summary() returns jsonb language sql stable set search_path=pg_catalog,qy_network,pg_temp as $$
 with s as(select coalesce(sum(gross),0) gross,coalesce(sum(costs),0) costs,coalesce(sum(cap),0) budget,count(*) sales from qualified_sales where refunded is null),
 c as(select coalesce(sum(amount),0) liability,coalesce(sum(amount) filter(where cycle is null),0) pending from commissions where reversed is null),
 w as(select coalesce(sum(amount) filter(where status='paid'),0) paid,coalesce(sum(amount) filter(where status in ('pending','approved')),0) held from withdrawals),
 debt as(select coalesce(sum(greatest(0, -(balance(person)->>'available')::bigint)),0) total from partners)
 select to_jsonb(s)||to_jsonb(c)||to_jsonb(w)||jsonb_build_object('debt',debt.total,'net',s.gross-s.costs,'retained',s.gross-s.costs-c.liability-debt.total-cfg.reserve)
 from s,c,w,debt,commission_settings cfg
$$;
create function qy_network.code(who uuid) returns text language sql stable set search_path=pg_catalog,qy_network,pg_temp as $$select member_code(member_no) from public.qy_members where user_id=who$$;
create function qy_network.bycode(val text) returns uuid language sql stable set search_path=pg_catalog,qy_network,pg_temp as $$
 select user_id from public.qy_members where member_no=case when lower(trim(val))~'^qy[0-9]{4,12}$' then substr(trim(val),3)::bigint end
$$;
create function qy_network.inspect_tree(root uuid) returns jsonb language sql stable set search_path=pg_catalog,qy_network,pg_temp as $$
 with recursive tree as (select root as pid,0 as depth union all select b.student_id,t.depth+1 from tree t join branches b on b.sponsor_id=t.pid where t.depth<2 and b.student_id is not null)
 select jsonb_agg(jsonb_build_object('code',code(t.pid),'depth',depth,'status',case when is_partner(t.pid) then 'partner' else 'member' end,
 'left',code(l.student_id),'right',code(r.student_id)) order by depth) from tree t left join branches l on l.sponsor_id=t.pid and l.side='left' left join branches r on r.sponsor_id=t.pid and r.side='right'
$$;
create function qy_network.binary_api(op text,d jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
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
  'tree',inspect_tree(coalesce(focus,(select person from partners order by joined limit 1))),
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
end$$;
create function public.qy_binary(op text,d jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select qy_network.binary_api(op,d)$$;
revoke all on all tables in schema qy_network from public,anon,authenticated;
revoke all on all sequences in schema qy_network from public,anon,authenticated;
revoke all on all functions in schema qy_network from public,anon,authenticated;
grant usage on schema qy_network to authenticated;
grant execute on function qy_network.binary_api(text,jsonb) to authenticated;
revoke all on function public.qy_binary(text,jsonb) from public,anon;
grant execute on function public.qy_binary(text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION qy_billing.capture()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d jsonb:=nullif(current_setting('qy.billing_form',true),'')::jsonb; route qy_billing.route;
begin
 if auth.uid() is distinct from new.user_id or d is null then raise insufficient_privilege; end if;
 perform qy_billing.validate_details(d);
 select * into route from qy_billing.route where country=d->>'country' and provider=d->>'provider' for share;
 if not found or new.payment_provider is distinct from route.provider
    or new.payment_method is distinct from (case route.provider when 'kuraimi' then 'bank' else 'exchange' end)
    or new.quoted_usd is null or new.quoted_usd is distinct from (d->>'usd')::numeric
    or not coalesce((d->>'reported')::numeric(14,2)>0 and d->>'currency' ~ '^[A-Z]{3}$'
      and d->>'confirmation'='yes',false) then
   raise exception using errcode='QY002',message='Check payment and quote';
 end if;
 insert into qy_billing.invoice(student,full_name,dob,country,phone,member,inviter,sponsor_name,course,usd,provider,reported,currency,route_checked)
 select new.user_id,trim(d->>'full_name'),(d->>'dob')::date,route.country,trim(d->>'phone'),qy_network.member_code(m.member_no),
 coalesce(qy_network.member_code(sm.member_no),m.inviter_code),nullif(n.ar,''),new.course,new.quoted_usd,route.provider,
 (d->>'reported')::numeric,d->>'currency',route.enabled
 from public.qy_members m left join qy_network.branches b on b.student_id=m.user_id left join qy_network.referrals rr on rr.customer=m.user_id
 left join public.qy_members sm on sm.user_id=coalesce(rr.referrer,b.sponsor_id) left join qy_study.names n on n.student=coalesce(rr.referrer,b.sponsor_id)
 where m.user_id=new.user_id;
 if not found then raise exception 'Missing membership';end if;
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
end $function$
;
reset search_path;
notify pgrst, 'reload schema';
