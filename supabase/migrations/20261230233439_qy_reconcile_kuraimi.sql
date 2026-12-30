-- An administrator can add a missing reference after checking an incoming bank credit.
-- No new receipts, balance changes, bank authentication or partner credits.
create function public.qy_reconcile_historical(d jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor_id uuid:=auth.uid();
 target uuid;
 ref text;
 src text;
begin
 if actor_id is null or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true'
    or not exists(select from public.qy_admins where user_id=actor_id)
 then raise insufficient_privilege;end if;
 if d->>'confirmed' is distinct from 'yes' or d->>'currency' is distinct from 'USD'
    or not coalesce((d->>'amount') ~ '^[0-9]{1,10}([.][0-9]{1,2})?$',false)
 then raise exception using errcode='QY008',message='Check statement credit';end if;
 target:=(d->>'person')::uuid;
 ref:=qy_fees.canonical_ref(d->>'ref');
 if ref is null or length(ref) not between 4 and 90 or ref !~ '^[A-Z0-9./_-]+$' or ref !~ '[0-9]'
 then raise exception using errcode='QY009',message='Check transfer reference';end if;
 update qy_fees.collections as c set transfer_ref=ref
 from qy_billing.invoice i join public.qy_course_requests r on r.user_id=i.student and r.course=i.course
 where c.person=target and i.student=c.person and c.source_key='course/'||i.serial
   and c.historical and c.transfer_ref is null and c.kind='direct' and c.provider='kuraimi'
   and i.provider=c.provider and i.currency='USD' and c.amount_usd=i.usd and i.reported=i.usd
   and c.amount_usd=(d->>'amount')::numeric and r.status='approved'
   and not exists(select from qy_network.qualified_sales s where s.customer=c.person and s.refunded is not null)
 returning c.source_key into src;
 if not found then raise exception using errcode='QY003',message='Amount mismatch or not eligible';end if;
 insert into qy_network.audit(actor,action,subject,detail) values(actor_id,'billing.manual_reference',target::text,src);
 return jsonb_build_object('method','manual','ending',right(ref,4));
end$$;
revoke all on function public.qy_reconcile_historical(jsonb) from public,anon,authenticated;
grant execute on function public.qy_reconcile_historical(jsonb) to authenticated;
