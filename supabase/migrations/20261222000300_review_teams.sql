-- Review history and corrections remain private to the learner and admissions.
alter table public.qy_identity_requests
 add column reason text,
 add column review_note text check(length(review_note)<=400),
 add column review_id uuid not null default gen_random_uuid(),
 add column latest_files jsonb not null default '{}',
 add column revised_at timestamptz;
grant select(reason,review_note,review_id,latest_files,revised_at) on public.qy_identity_requests to authenticated;
create table qy_billing.review_history(
 id bigint generated always as identity primary key, student uuid not null, actor uuid not null,
 event text not null, reason text, note text, files jsonb, at timestamptz not null default now()
);
alter table qy_billing.review_history enable row level security;
revoke all on table qy_billing.review_history from public,anon,authenticated;

create function qy_billing.required_files(reason text) returns text[] language sql immutable set search_path='' as $$
 select case reason when 'selfie' then array['selfie'] when 'card' then array['id'] when 'passport' then array['id']
 when 'different' then array['id','selfie'] when 'amount' then array['receipt'] when 'receipt' then array['receipt']
 when 'other' then array[]::text[] end
$$;
create function qy_billing.allow_revision(bucket text, path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.qy_identity_requests j
 cross join lateral unnest(qy_billing.required_files(j.reason)) f
 where j.user_id=auth.uid() and j.status='rejected'
 and bucket=case f when 'receipt' then 'qy-receipts' else 'qy-identity' end
 and path=j.user_id::text||'/corrections/'||j.review_id::text||'/'||f||'.jpg')
$$;
create policy qy_requested_files on storage.objects for insert to authenticated
with check(bucket_id in ('qy-identity','qy-receipts') and qy_billing.allow_revision(bucket_id,name));
create policy qy_own_changed_receipt on storage.objects for select to authenticated
using(bucket_id='qy-receipts' and name like (select auth.uid())::text||'/corrections/%');
create policy qy_no_unresolved_request on public.qy_course_requests as restrictive for insert to authenticated
with check(exists(select from public.qy_identity_requests j where j.user_id=(select auth.uid()) and j.status<>'rejected'));
revoke update(status) on public.qy_course_requests from authenticated;
create function qy_billing.review(d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); target uuid:=(d->>'student')::uuid; op text:=d->>'op'; j public.qy_identity_requests;
 r public.qy_course_requests; decision text:=d->>'decision'; why text; note text; needed text[]; f text; path text; files jsonb;
begin
 if me is null or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege;end if;
 if op='resubmit' then target:=me;
 elsif op<>'decision' or op is null or not exists(select from public.qy_admins where user_id=me) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(746321,19);
 select * into strict j from public.qy_identity_requests where user_id=target for update;
 select * into r from public.qy_course_requests where user_id=target for update;
 if (d->>'review_id')::uuid is distinct from j.review_id then raise exception using errcode='QY003',message='Outdated review';end if;
 files:=j.latest_files;
 if op='decision' then
  if (d->>'has_course')::boolean is distinct from (r.user_id is not null) or coalesce(r.status,j.status) is distinct from (d->>'previous')
    or decision is null or decision not in ('pending','approved','rejected') then raise exception using errcode='QY003',message='Outdated review';end if;
  if decision='rejected' then
   why:=d->>'reason'; note:=nullif(trim(d->>'note'),'');
   if qy_billing.required_files(why) is null or length(note)>400 or (why='other' and note is null)
    or (why in ('receipt','amount') and r.user_id is null)
    or (why='passport' and j.id_type<>'passport') or (why='card' and j.id_type<>'national_id')
    then raise exception using errcode='QY004',message='Choose reason';end if;
  end if;
 else
  why:=j.reason; needed:=qy_billing.required_files(why); note:=nullif(trim(d->>'note'),'');
  if j.status<>'rejected' or needed is null or (r.user_id is not null and r.status<>'rejected')
   or (why='other' and note is null) or length(note)>400 then raise insufficient_privilege;end if;
  foreach f in array needed loop
   path:=me::text||'/corrections/'||j.review_id::text||'/'||f||'.jpg';
   if not exists(select from storage.objects where name=path and bucket_id=case f when 'receipt' then 'qy-receipts' else 'qy-identity' end)
    then raise exception using errcode='QY005',message='Missing correction';end if;
   files:=files||jsonb_build_object(f,path);
  end loop;
  if why='amount' then
    if not coalesce((d->>'reported')::numeric(14,2)>0 and d->>'currency' ~ '^[A-Z]{3}$',false) then raise exception 'invalid amount';end if;
    update qy_billing.invoice set reported=(d->>'reported')::numeric,currency=d->>'currency' where student=target;
  end if;
  decision:='pending';
 end if;
 insert into qy_billing.review_history(student,actor,event,reason,note,files)
 values(target,me,case when op='resubmit' then op else decision end,why,note,files);
 update public.qy_identity_requests set status=decision,reason=case when decision='rejected' then why end,review_note=note,
  review_id=gen_random_uuid(),latest_files=files,revised_at=case when op='resubmit' then now() else revised_at end where user_id=target;
 if r.user_id is not null then update public.qy_course_requests set status=decision where user_id=target;end if;
 insert into qy_network.audit(actor,subject,action,detail) values(me,target::text,'review.'||op,decision||coalesce(' / '||why,''));
 return jsonb_build_object('ok',true,'state',decision);
end $$;
create function public.qy_review(d jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select qy_billing.review(d)
$$;
create function qy_billing.roster() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' or not exists(select from public.qy_admins where user_id=auth.uid()) then raise insufficient_privilege;end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'user_id',m.user_id,'member',qy_network.member_code(m.member_no),
  'name',coalesce(nullif(i.full_name,''),nullif(u.raw_user_meta_data->>'name_ar',''),nullif(u.raw_user_meta_data->>'name_en',''),'عضو الأكاديمية'),
  'partner',p.user_id is not null,'sponsor',coalesce(qy_network.member_code(s.member_no),m.inviter_code),
  'side',b.side,'course',r.course,'status',r.status,'registered',m.created_at,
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
 left join qy_network.branches b on b.student_id=m.user_id
 left join public.qy_members s on s.user_id=b.sponsor_id;
 return result;
end $$;
create function public.qy_admin_roster() returns jsonb language sql stable security invoker set search_path='' as $$
 select qy_billing.roster()
$$;
revoke all on function qy_billing.required_files(text),qy_billing.allow_revision(text,text),qy_billing.review(jsonb),qy_billing.roster(),public.qy_admin_roster(),public.qy_review(jsonb) from public,anon,authenticated;
grant execute on function qy_billing.allow_revision(text,text),qy_billing.review(jsonb),qy_billing.roster(),public.qy_admin_roster(),public.qy_review(jsonb) to authenticated;
notify pgrst,'reload schema';
