-- Keep academic files private and retain the existing provider for older rows.
alter table public.qy_course_files add column storage_provider text not null default 'supabase'
 check (storage_provider in ('supabase','r2'));
revoke all on public.qy_course_files,public.qy_course_lessons,public.qy_course_sections,public.qy_courses from anon;
revoke delete,truncate,references,trigger on public.qy_course_files,public.qy_course_lessons,public.qy_course_sections,public.qy_courses from authenticated;
create unique index qy_unique_course on public.qy_courses(specialty,title);
create index qy_section_course on public.qy_course_sections(course_id);
create index qy_lesson_section on public.qy_course_lessons(section_id);
create index qy_file_lesson on public.qy_course_files(lesson_id);
alter table public.qy_courses add constraint qy_price_positive check(price_usd>0 and price_usd<=99999);
alter table public.qy_course_requests add column quoted_usd numeric(10,2);
create function public.qy_published_catalog() returns table(specialty text,title text,price_usd numeric)
language sql security definer stable set search_path='' as $$
 select c.specialty::text,c.title::text,c.price_usd from public.qy_courses c where c.is_published
$$;
revoke all on function public.qy_published_catalog() from public;
grant execute on function public.qy_published_catalog() to anon,authenticated;

create table qy_network.audit (
 id bigint generated always as identity primary key,
 actor uuid, action text not null, subject text not null, detail text,
 at timestamptz not null default clock_timestamp()
);
alter table qy_network.audit enable row level security;
create function qy_network.track_admin() returns trigger
language plpgsql security definer set search_path='' as $$
declare row_data jsonb:=to_jsonb(new);
begin
 if exists(select 1 from public.qy_admins where user_id=auth.uid()) then
 insert into qy_network.audit(actor,action,subject,detail)
 values(auth.uid(),tg_table_name||'.'||tg_op,coalesce(row_data->>'id',row_data->>'user_id'),
 case when tg_table_name='qy_course_requests' then old.status||' → '||new.status
      when tg_table_name='qy_courses' then concat_ws(' · ',row_data->>'title',row_data->>'price_usd',row_data->>'is_published')
      else coalesce(row_data->>'title',row_data->>'file_name') end);
 end if;
 return null;
end $$;
create trigger qy_log_admission after update of status on public.qy_course_requests for each row execute function qy_network.track_admin();
create trigger qy_log_course after insert or update on public.qy_courses for each row execute function qy_network.track_admin();
create trigger qy_log_section after insert or update on public.qy_course_sections for each row execute function qy_network.track_admin();
create trigger qy_log_lesson after insert or update on public.qy_course_lessons for each row execute function qy_network.track_admin();
create trigger qy_log_file after insert or update on public.qy_course_files for each row execute function qy_network.track_admin();

create function qy_network.validate_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   select coalesce((select c.price_usd from public.qy_courses c where c.specialty=new.specialty and c.title=new.course and c.is_published),50) into new.quoted_usd;
 end if;
 if auth.uid() is not null and (tg_op='INSERT' or new.status='approved') then
   if not exists(select 1 from storage.objects where bucket_id='qy-receipts' and name=new.user_id::text||'/receipt.jpg')
     or (select count(*) from storage.objects where bucket_id='qy-identity' and name in (new.user_id::text||'/id.jpg',new.user_id::text||'/selfie.jpg'))<>2 then
     raise exception 'Missing required purchase documents';
   end if;
 end if;
 return new;
end $$;
create trigger qy_order_review before insert or update of status on public.qy_course_requests for each row execute function qy_network.validate_order();

create table qy_network.withdrawals (
 id uuid primary key,
 owner_id uuid not null references public.qy_members(user_id),
 amount integer not null check (amount>0),
 beneficiary text not null check(length(beneficiary) between 3 and 150),
 country text not null check(length(country) between 2 and 80),
 method text not null check(length(method) between 2 and 120),
 status text not null default 'pending' check(status in ('pending','approved','rejected','paid')),
 reference text,reviewer uuid,created_at timestamptz not null default clock_timestamp(),reviewed_at timestamptz
);
alter table qy_network.withdrawals enable row level security;
create index qy_withdrawals_owner on qy_network.withdrawals(owner_id,created_at desc);
create unique index qy_paid_reference on qy_network.withdrawals(reference) where status='paid';
create unique index qy_one_request on qy_network.withdrawals(owner_id) where status in ('pending','approved');
create function qy_network.balance(uid uuid) returns jsonb language sql stable set search_path='' as $$
 with earned as (select coalesce(sum(amount_yer),0) amount from qy_network.level_entries where owner_id=uid),
 claims as (select coalesce(sum(amount) filter(where status in ('pending','approved')),0) held,
 coalesce(sum(amount) filter(where status='paid'),0) paid from qy_network.withdrawals where owner_id=uid)
 select jsonb_build_object('earned',amount,'held',held,'paid',paid,'available',amount-held-paid) from earned,claims
$$;

create function public.qy_finance(operation text, payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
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
   if operation='request' then
    rid:=(payload->>'id')::uuid;
    amount_yer:=(payload->>'amount')::int;
    if exists(select 1 from qy_network.withdrawals where id=rid and owner_id=uid) then return jsonb_build_object('ok',true); end if;
    if amount_yer<=0 or amount_yer>(qy_network.balance(uid)->>'available')::bigint then return '{"error":"المبلغ يتجاوز المتاح للسحب."}'; end if;
    if exists(select 1 from qy_network.withdrawals where owner_id=uid and status in ('pending','approved')) then return '{"error":"لديك طلب مفتوح بالفعل."}'; end if;
    insert into qy_network.withdrawals(id,owner_id,amount,beneficiary,country,method)
     values(rid,uid,amount_yer,trim(payload->>'beneficiary'),trim(payload->>'country'),trim(payload->>'method'));
    return '{"ok":true}';
   end if;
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
end $$;
revoke all on all functions in schema qy_network from public,anon,authenticated;
revoke all on function public.qy_finance(text,jsonb) from public,anon;
grant execute on function public.qy_finance(text,jsonb) to authenticated;
