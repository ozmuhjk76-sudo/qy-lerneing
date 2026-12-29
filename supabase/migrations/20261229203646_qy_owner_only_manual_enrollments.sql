-- Only the owner can enrol a paid student. OTP sets a password for that existing enrolment.
create table qy_network.manual_enrollments (
 student uuid primary key references public.qy_members(user_id) on delete cascade,
 manager uuid not null references public.qy_admins(user_id),
 enrolled_at timestamptz not null default now(),
 check(student <> manager)
);
alter table qy_network.manual_enrollments enable row level security;
revoke all on qy_network.manual_enrollments from public, anon, authenticated, service_role;

create or replace function public.qy_paid_partner(who uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from qy_network.manual_enrollments e
 join qy_network.partners p on p.person=e.student
 where e.student=who and p.active) and qy_network.paid100(who)
$$;
revoke all on function public.qy_paid_partner(uuid) from public,anon,authenticated;
grant execute on function public.qy_paid_partner(uuid) to service_role;

create or replace function qy_network.require_tuition() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not public.qy_paid_partner(new.user_id) then raise insufficient_privilege; end if;
 return new;
end$$;
create or replace function qy_network.is_partner(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.qy_partner_credentials c where c.user_id=p_user)
 and public.qy_paid_partner(p_user)
$$;

create function public.qy_admin_partner_enrollment(p_student uuid default null, p_code text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); result jsonb; member_code text;
begin
 if not exists(select 1 from public.qy_admins a join public.qy_members m using(user_id)
    where a.user_id=actor_id and m.member_no=1)
    or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then
    raise insufficient_privilege;
 end if;
 if p_student is null and p_code is null then
   select coalesce(jsonb_agg(jsonb_build_object('student',m.user_id,'code',qy_network.member_code(m.member_no),
     'name',i.full_name,'course',r.course,'registered',e.student is not null,
     'activated',c.user_id is not null,'eligible',qy_network.paid100(m.user_id)) order by m.member_no),'[]'::jsonb)
   into result from public.qy_members m
   join public.qy_course_requests r on r.user_id=m.user_id
   join qy_billing.invoice i on i.student=m.user_id
   left join qy_network.manual_enrollments e on e.student=m.user_id
   left join public.qy_partner_credentials c on c.user_id=m.user_id
   where m.member_no>1 and (e.student is not null or qy_network.paid100(m.user_id));
   return result;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(746321,19);
 select qy_network.member_code(m.member_no) into member_code from public.qy_members m
 where m.user_id=p_student and m.member_no>1 for update;
 if member_code is null or p_code is distinct from member_code or not qy_network.paid100(p_student)
 or exists(select 1 from public.qy_admins where user_id=p_student)
 or exists(select 1 from qy_network.partners where person=p_student and not active)
 then raise insufficient_privilege; end if;
 insert into qy_network.manual_enrollments(student,manager) values(p_student,actor_id) on conflict do nothing;
 if not found then return jsonb_build_object('registered',true,'created',false); end if;
 insert into qy_network.partners(person) values(p_student) on conflict do nothing;
 insert into qy_network.audit(actor,action,subject,detail) values(actor_id,'partner.enrolled',member_code,'Manual enrollment after tuition approval');
 return jsonb_build_object('registered',true,'created',true);
end$$;
revoke all on function public.qy_admin_partner_enrollment(uuid,text) from public,anon,service_role;
grant execute on function public.qy_admin_partner_enrollment(uuid,text) to authenticated;

-- qy0001 remains an administrative referrer without partner login or commission rights.
alter table qy_network.referrals drop constraint referrals_referrer_fkey,
 add constraint referrals_referrer_fkey foreign key(referrer) references public.qy_members(user_id);
create or replace function qy_network.invites(who uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select qy_network.is_partner(who) or exists(select 1 from public.qy_admins a join public.qy_members m using(user_id)
 where a.user_id=who and m.member_no=1)
$$;
create or replace function qy_network.on_signup() returns trigger language plpgsql security definer
 set search_path=pg_catalog,qy_network,pg_temp as $$
declare inv uuid; code_in text:=lower(trim(new.raw_user_meta_data->>'inviter'));
begin
 if coalesce(new.raw_app_meta_data->>'qy_partner_only','')='true' or nullif(code_in,'') is null then return null;end if;
 perform pg_advisory_xact_lock(746321,19);
 inv:=bycode(code_in);
 if inv is null or inv=new.id or not invites(inv) then raise exception 'QY invalid member';end if;
 if exists(select 1 from public.qy_admins where user_id=inv) then
   insert into branches(sponsor_id,side) values(inv,'right'),(inv,'left') on conflict do nothing;
 end if;
 insert into referrals(customer,referrer) values(new.id,inv);
 perform place_next(new.id,inv);
 return null;
end$$;
notify pgrst,'reload schema';
