lock table public.qy_courses in share row exclusive mode;
do $guard$
begin
 if exists(select 1 from public.qy_courses c full join qy_before_price_1228.courses b using(id)
           where c.id is null or b.id is null or c.price_usd is distinct from b.price_usd)
 or (select ddl from qy_before_price_1228.routine) is distinct from pg_get_functiondef('qy_network.validate_order()'::regprocedure)
 then raise exception 'Catalog or invoice rule changed after snapshot'; end if;
end $guard$;
alter table public.qy_courses alter column price_usd set default 100;
update public.qy_courses set price_usd=100 where price_usd is distinct from 100;
-- An unpublished, ambiguous or missing course must never receive a fallback quote.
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
   select c.price_usd into strict new.quoted_usd from public.qy_courses c
    where c.specialty=new.specialty and c.title=new.course and c.is_published and c.price_usd>0;
 end if;
 if auth.uid() is not null and (tg_op='INSERT' or new.status='approved') then
   if not exists(select 1 from storage.objects where bucket_id=case when new.fee_object is null then 'qy-receipts' else 'qy-campus' end and name=coalesce(new.fee_object,new.user_id::text||'/receipt.jpg'))
     or (select count(*) from storage.objects where bucket_id='qy-identity' and name in (new.user_id::text||'/id.jpg',new.user_id::text||'/selfie.jpg'))<>2 then
     raise exception 'Missing required purchase documents';
   end if;
 end if;
 return new;
end $function$;
insert into qy_network.audit(actor,action,subject,detail)
 values (null,'course_price_update','catalog','USD 100 per course for new orders. Snapshot qy_before_price_1228.');
