create or replace function public.qy_meeting(op text,d jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); t timestamptz:=clock_timestamp(); s timestamptz; m qy_team.meetings;
 duration integer; payload jsonb; who text:=d->>'target'; k text; cid uuid; replies jsonb:=d->'replies';
begin
 if me is null or not exists(select 1 from public.qy_admins where user_id=me) then raise insufficient_privilege; end if;
 if op='list' then
  return jsonb_build_object('now',t,'rooms',coalesce((select jsonb_agg(to_jsonb(r)) from
   (select id,title,starts,ends,closed,cancelled from qy_team.meetings where owner_id=me
   order by (closed is null and ends>t) desc, abs(extract(epoch from starts-t)),created desc limit 100) r),'[]'));
 end if;
 if op='schedule' then
  perform pg_advisory_xact_lock(hashtextextended(me::text,1276));
  duration:=(d->>'duration')::integer;
  s:=case when d->>'starts'='now' then t else (d->>'starts')::timestamptz end;
  if s is null or s<t-interval '60 seconds' or s>t+interval '1 year' or duration is null or duration not between 5 and 180 then raise exception 'meeting_time';end if;
  if exists(select from qy_team.meetings where owner_id=me and closed is null and ends>s and starts<s+make_interval(mins=>duration)) then raise exception 'meeting_overlap' using errcode='23P01';end if;
  insert into qy_team.meetings(owner_id,title,starts,ends) values(me,btrim(d->>'title'),s,s+make_interval(mins=>duration)) returning * into m;
 else
  select * into m from qy_team.meetings where id=(d->>'id')::uuid and owner_id=me for update;
  if not found then raise insufficient_privilege;end if;
  t:=clock_timestamp();
  if op='close' and m.closed is null and m.ends>t then
   update qy_team.meetings set closed=t,cancelled=(starts>t) where id=m.id returning * into m;
  elsif op in ('turn','context') then
   if m.closed is not null or t<m.starts or t>=m.ends then raise insufficient_privilege;end if;
   if op='context' then
    return jsonb_build_object('title',m.title,'health',public.qy_staff_health(),
      'courses',(select count(*) from public.qy_published_catalog()),
      'approved',(select count(*) from public.qy_course_requests where status='approved'),
      'pending',(select count(*) from public.qy_course_requests where status='pending'),
      'awards',(select count(*) from qy_study.award),
      'routes',(select count(*) from qy_billing.route where enabled),
      'open',(select count(*) from qy_team.items where state in ('open','busy','waiting','approved')),
      'incidents',(select count(*) from qy_team.items where kind='incident' and state in ('open','busy')));
   end if;
   cid:=(d->>'key')::uuid;
   if jsonb_typeof(replies) is distinct from 'object' or octet_length(replies::text)>52000 then raise exception 'meeting_format';end if;
   if who='all' then
    if not (replies ?& array['dev','coach','host','guard']) then raise exception 'meeting_missing';end if;
   elsif not (replies ? who) then raise exception 'meeting_target';end if;
   for k in select jsonb_object_keys(replies) loop
    if k not in ('dev','host','coach','guard') or who not in ('all',k)
       or coalesce(replies->k->>'source','') not in ('data','model')
       or jsonb_typeof(replies->k->'text') is distinct from 'string'
       or length(btrim(replies->k->>'text')) not between 1 and 3200 then raise exception 'meeting_reply';end if;
   end loop;
   insert into qy_team.turns(meeting,client_id,target,question,replies)
    values(m.id,cid,who,btrim(d->>'question'),replies) on conflict(meeting,client_id) do nothing;
  elsif op<>'show' or op is null then raise insufficient_privilege;
  end if;
 end if;
 select coalesce(jsonb_agg(to_jsonb(rowdata) order by id),'[]') into payload from
  (select id,created,target,question,turns.replies from qy_team.turns where meeting=m.id order by id desc limit 100)rowdata;
 return jsonb_build_object('now',t,'room',to_jsonb(m)-'owner_id','turns',payload);
end$$;
revoke all on function public.qy_meeting(text,jsonb) from public,anon;
grant execute on function public.qy_meeting(text,jsonb) to authenticated;
