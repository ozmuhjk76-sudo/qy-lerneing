-- Keep the existing purchase and approval workflow. No credentials or account details in source.
alter table public.qy_course_requests add constraint qy_course_requests_specialty_v2
 check(specialty in ('AI','GD','BA','MK','DA','EC'));
alter table public.qy_course_requests drop constraint qy_course_requests_specialty_check;

create schema qy_billing;
revoke all on schema qy_billing from public,anon,authenticated;
grant usage on schema qy_billing to authenticated;
create table qy_billing.country(code text primary key);
insert into qy_billing.country select unnest(string_to_array('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW',' '));
create table qy_billing.route(
 country text references qy_billing.country, provider text not null,
 instructions text check(length(instructions)<=800), enabled boolean not null default false,
 changed timestamptz, primary key(country,provider),
 check((country='YE' and provider='kuraimi') or (country<>'YE' and provider in ('wu','mg'))),
 check(not enabled or (instructions is not null and length(trim(instructions))>=10))
);
insert into qy_billing.route(country,provider)
 select code,p from qy_billing.country cross join unnest(array['wu','mg']) p where code<>'YE'
 union all select 'YE','kuraimi';

create table qy_billing.invoice(
 student uuid primary key references public.qy_course_requests(user_id),
 serial bigint generated always as identity unique, issued timestamptz not null default now(),
 full_name text, dob date, country text references qy_billing.country, phone text,
 member text not null, inviter text, sponsor_name text,
 course text not null, usd numeric(10,2) check(usd>0), provider text not null,
 reported numeric(14,2) check(reported>0), currency text check(currency ~ '^[A-Z]{3}$'),
 route_checked boolean not null default false, legacy boolean not null default false
);
-- Resolve identity only when requested. Never duplicate ID numbers or include them in audit messages.
insert into qy_billing.invoice(student,full_name,country,phone,member,inviter,sponsor_name,course,usd,provider,legacy)
select r.user_id, nullif(trim(coalesce(nullif(n.ar,''),u.raw_user_meta_data->>'name_ar',u.raw_user_meta_data->>'name_en')),''),
 c.code,nullif(trim(u.raw_user_meta_data->>'phone'),''),qy_network.member_code(m.member_no),
 coalesce(qy_network.member_code(sm.member_no),m.inviter_code),nullif(sn.ar,''),r.course,r.quoted_usd,r.payment_provider,true
from public.qy_course_requests r join auth.users u on u.id=r.user_id
join public.qy_members m on m.user_id=r.user_id
left join qy_billing.country c on c.code=split_part(u.raw_user_meta_data->>'country','-',1)
left join qy_study.names n on n.student=r.user_id
left join qy_network.branches b on b.student_id=r.user_id
left join public.qy_members sm on sm.user_id=b.sponsor_id
left join qy_study.names sn on sn.student=b.sponsor_id;
do $$ begin
 if (select count(*) from qy_billing.invoice)<>(select count(*) from public.qy_course_requests) then raise exception 'billing backfill mismatch'; end if;
end $$;
alter table qy_billing.invoice enable row level security;
alter table qy_billing.country enable row level security;
alter table qy_billing.route enable row level security;
revoke all on all tables in schema qy_billing from public,anon,authenticated;
revoke all on all sequences in schema qy_billing from public,anon,authenticated;

create function qy_billing.validate_details(d jsonb) returns void language plpgsql set search_path='' as $$
begin
 if not coalesce((d->>'dob')::date between date '1900-01-01' and (now() at time zone 'Asia/Aden')::date
  and length(trim(d->>'full_name')) between 2 and 150 and length(trim(d->>'phone')) between 5 and 32
  and exists(select 1 from qy_billing.country where code=d->>'country'),false) then
   raise exception using errcode='QY001',message='Invalid billing details';
 end if;
end $$;
create function qy_billing.capture() returns trigger language plpgsql security definer set search_path='' as $$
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
 from public.qy_members m left join qy_network.branches b on b.student_id=m.user_id
 left join public.qy_members sm on sm.user_id=b.sponsor_id left join qy_study.names n on n.student=b.sponsor_id
 where m.user_id=new.user_id;
 if not found then raise exception 'Missing membership';end if;
 return new;
end $$;
create trigger qy_issue_invoice after insert on public.qy_course_requests for each row execute function qy_billing.capture();

-- Invoker keeps the existing RLS, document, catalogue and price checks. Both writes commit together.
create function public.qy_submit_invoice(d jsonb) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform set_config('qy.billing_form',d::text,true);
 insert into public.qy_course_requests(user_id,specialty,course,payment_method,payment_provider)
 values(auth.uid(),d->>'specialty',d->>'course',case when d->>'provider'='kuraimi' then 'bank' else 'exchange' end,d->>'provider');
 perform set_config('qy.billing_form','',true);
end $$;

create function qy_billing.handle(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   select (to_jsonb(i)-'student'-'dob'-'phone')||jsonb_build_object('status',r.status,'ordered',r.created_at,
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
end $$;
create function public.qy_billing(op text,d jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select qy_billing.handle(op,d)
$$;
revoke all on all functions in schema qy_billing from public,anon,authenticated;
revoke all on function public.qy_billing(text,jsonb), public.qy_submit_invoice(jsonb) from public,anon,authenticated;
grant execute on function qy_billing.handle(text,jsonb), public.qy_billing(text,jsonb),public.qy_submit_invoice(jsonb) to authenticated;
notify pgrst,'reload schema';
