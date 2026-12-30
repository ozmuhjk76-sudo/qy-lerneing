-- Existing international routes are preserved. Beneficiary data is managed separately.
create table qy_fees.route_before_local_launch as
 select * from qy_billing.route where country='YE';
alter table qy_fees.route_before_local_launch enable row level security;
revoke all on qy_fees.route_before_local_launch from public,anon,authenticated;
alter table qy_billing.route drop constraint route_check,
 add constraint route_check check ((country='YE' and provider in ('kuraimi','ye_wallet')) or (country<>'YE' and provider in ('wu','mg')));
insert into qy_billing.route(country,provider,enabled) values ('YE','ye_wallet',false);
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
 if d->>'currency'='USD' and (d->>'reported')::numeric is distinct from
   (case when jsonb_typeof(d->'plan')='object' then 30 else new.quoted_usd end)
   then raise exception using errcode='QY008',message='Check tuition amount';end if;
 if not found or new.payment_provider is distinct from route.provider
    or new.payment_method is distinct from (case route.provider when 'kuraimi' then 'bank' when d->>'provider'='ye_wallet' then 'wallet' else 'exchange' end)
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
end $function$;
CREATE OR REPLACE FUNCTION public.qy_submit_invoice(d jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform set_config('qy.billing_form',d::text,true);
 insert into public.qy_course_requests(user_id,specialty,course,payment_method,payment_provider)
 values(auth.uid(),d->>'specialty',d->>'course',case when d->>'provider'='kuraimi' then 'bank' when d->>'provider'='ye_wallet' then 'wallet' else 'exchange' end,d->>'provider');
 perform set_config('qy.billing_form','',true);
end $function$;
