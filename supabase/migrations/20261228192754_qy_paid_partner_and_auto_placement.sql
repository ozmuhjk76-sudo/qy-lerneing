create function qy_network.paid100(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.qy_course_requests o join qy_billing.invoice i on i.student=o.user_id and i.course=o.course
 where o.user_id=who and o.status='approved' and o.quoted_usd=100 and i.usd=100 and i.reported>0
 and exists(select from storage.objects where bucket_id=case when o.fee_object is null then 'qy-receipts' else 'qy-campus' end and name=coalesce(o.fee_object,who::text||'/receipt.jpg'))
 and not exists(select from qy_network.qualified_sales where customer=who and refunded is not null))
$$;
create function public.qy_paid_partner(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select qy_network.paid100(who) and not exists(select from qy_network.partners where person=who and not active)
$$;
revoke all on function public.qy_paid_partner(uuid) from public, anon,authenticated;
grant execute on function public.qy_paid_partner(uuid) to service_role;
create or replace function qy_network.is_partner(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.qy_partner_credentials c join qy_network.partners p on p.person=c.user_id where c.user_id=p_user and p.active) and qy_network.paid100(p_user)
$$;
create function qy_network.invites(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select qy_network.is_partner(who) or exists(select from public.qy_admins a join public.qy_members m using(user_id) join qy_network.partners p on p.person=a.user_id where user_id=who and m.member_no=1 and p.active)
$$;
create function qy_network.place_next(who uuid,root uuid) returns boolean language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
declare parent_id uuid; leg text;
begin
 perform pg_advisory_xact_lock(746321,19);
 if not invites(root) or exists(select from branches where student_id=who) then return false;end if;
 with recursive team(pid,path) as (
  select root,array[]::int[]
  union all select b.student_id,t.path||case b.side when 'right' then 0 else 1 end
  from team t join branches b on b.sponsor_id=t.pid where b.student_id is not null and is_partner(b.student_id)
 ) select pid,b.side into parent_id,leg from team join branches b on b.sponsor_id=pid
 where b.student_id is null order by cardinality(path),path,case b.side when 'right' then 0 else 1 end limit 1;
 if parent_id is null then return false;end if;
 update branches set student_id=who where sponsor_id=parent_id and side=leg and student_id is null;
 return found;
end$$;
create or replace function qy_network.on_signup() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
declare inv uuid; code_in text:=lower(trim(new.raw_user_meta_data->>'inviter'));
begin
 if coalesce(new.raw_app_meta_data->>'qy_partner_only','')='true' then return null;end if;
 if nullif(code_in,'') is null then return null;end if;
 perform pg_advisory_xact_lock(746321,19);
 inv:=bycode(code_in);
 if inv is null or inv=new.id or not invites(inv) then raise exception 'QY invalid member';end if;
 insert into referrals(customer,referrer) values(new.id,inv);
 perform place_next(new.id,inv);return null;
end$$;
create function qy_network.sync_referrer() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
begin
 new.inviter_code:=(select code(referrer) from referrals where customer=new.user_id);
 return new;
end$$;
create trigger trusted_sponsor before insert or update of inviter_code on public.qy_members for each row execute function qy_network.sync_referrer();
create function qy_network.require_tuition() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not qy_network.paid100(new.user_id) then raise insufficient_privilege;end if;
 return new;
end$$;
create trigger tuition_gate before insert or update on public.qy_partner_credentials for each row execute function qy_network.require_tuition();
create function qy_network.fill_waiting() returns trigger language plpgsql security definer set search_path=pg_catalog,qy_network,pg_temp as $$
declare r record;
begin
 for r in select customer,referrer from referrals f where not exists(select from branches where student_id=f.customer)
 and (referrer=new.user_id or referrer in(select person from ancestors(new.user_id))) order by created,customer
 loop perform place_next(r.customer,r.referrer);end loop;
 return null;
end$$;
create trigger z_fill_queue after insert on public.qy_partner_credentials for each row execute function qy_network.fill_waiting();
revoke all on function qy_network.paid100(uuid),qy_network.invites(uuid),qy_network.place_next(uuid,uuid),qy_network.require_tuition(),qy_network.fill_waiting(),qy_network.sync_referrer() from public,anon,authenticated;
notify pgrst,'reload schema';