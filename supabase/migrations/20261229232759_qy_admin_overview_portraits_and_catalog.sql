create schema qy_restore_admin30;
revoke all on schema qy_restore_admin30 from public,anon,authenticated,service_role;
create table qy_restore_admin30.prior as select pg_get_functiondef('qy_billing.roster()'::regprocedure) ddl;
create table qy_restore_admin30.courses as table public.qy_courses;
create table qy_restore_admin30.sections as table public.qy_course_sections;
create table qy_restore_admin30.lessons as table public.qy_course_lessons;
create table qy_restore_admin30.assets as table public.qy_course_files;
create table qy_restore_admin30.programs as table qy_study.program;
create table qy_restore_admin30.units as table qy_study.unit;
create table qy_restore_admin30.edits(id uuid primary key default gen_random_uuid(),at timestamptz not null default now(),actor uuid not null,action text not null,subject uuid not null,prior jsonb not null);
revoke all on all tables in schema qy_restore_admin30 from public,anon,authenticated,service_role;
create policy qy_manager_portrait_read on storage.objects for select to authenticated
using (bucket_id='qy-portraits' and name ~ '^[a-f0-9-]{36}/portrait[.]jpg$' and exists(select from public.qy_admins where user_id=(select auth.uid())));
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
  'portrait',exists(select from storage.objects o where o.bucket_id='qy-portraits' and o.name=m.user_id::text||'/portrait.jpg'),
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
create function public.qy_management(op text,d jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.qy_admins where user_id=auth.uid()) or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege;end if;
 if op='overview' then
  return jsonb_build_object(
   'students',(select count(*) from public.qy_members m where not exists(select from public.qy_admins where user_id=m.user_id)),
   'applications',(select count(*) from qy_network.applications where state='pending'),
   'tickets',(select count(*) from qy_campus.tickets where not closed),
   'reports',(select count(*) from qy_campus.tickets where not closed and kind='report'),
   'requests',(select count(*) from public.qy_course_requests where status='pending'),
   'teachers',(select count(*) from qy_campus.faculty where status='pending'),
   'certificates',(select count(*) from qy_study.award),
   'lessons',(select count(*) from public.qy_course_lessons),
   'files',(select count(*) from public.qy_course_files),
   'courses',(select count(*) from public.qy_courses),
   'meetings',(select count(*) from qy_team.meetings where ends>now() and closed is null and not coalesce(cancelled,false)),
   'approved',(select count(*) from public.qy_course_requests where status='approved'),
   'receipts',(select coalesce(jsonb_agg(x),'[]') from (
      select i.currency,sum(i.reported) amount,count(*) sales from qy_billing.invoice i
      join public.qy_course_requests r on r.user_id=i.student and r.course=i.course
      where r.status='approved' and i.reported>0 and not exists(select from qy_network.qualified_sales s where s.customer=i.student and s.refunded is not null)
      group by i.currency order by i.currency) x),
   'financial',qy_network.summary(),
   'teaching',(select coalesce(jsonb_agg(x),'[]') from (
    select f.full_name name,qy_network.code(f.person) code,f.kind,f.specialty,
    (select count(*) from qy_campus.staff where person=f.person) assigned,
    (select count(*) from qy_campus.sessions z where z.teacher=f.person and not z.cancelled and z.ends<=now()) ended,
    (select count(*) from qy_campus.sessions z where z.teacher=f.person and not z.cancelled and z.starts>now()) upcoming,
    (select count(*) from qy_campus.attendance a join qy_campus.sessions z on z.id=a.session where z.teacher=f.person and not z.cancelled and a.clicked_at is not null) visits,
    (select count(*) from qy_campus.tasks where teacher=f.person) tasks,
    (select count(*) from qy_campus.work w join qy_campus.tasks z on z.id=w.task where z.teacher=f.person) submissions,
    (select count(*) from qy_campus.work w join qy_campus.tasks z on z.id=w.task where z.teacher=f.person and w.score is not null) graded
    from qy_campus.faculty f where f.status='approved' order by f.full_name) x));
 elsif op='catalog' then
  return jsonb_build_object(
   'courses',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('tracked',p.id is not null) order by c.title),'[]') from public.qy_courses c left join qy_study.program p on p.id=c.id),
   'sections',(select coalesce(jsonb_agg(s order by s.sort_order,s.title),'[]') from public.qy_course_sections s),
   'lessons',(select coalesce(jsonb_agg(to_jsonb(l)||jsonb_build_object('position',u.pos,'attempted',(select count(*) from qy_study.progress g where g.lesson=l.id),'passed',(select count(*) from qy_study.progress g where g.lesson=l.id and g.passed is not null)) order by coalesce(u.pos,l.sort_order),l.title),'[]') from public.qy_course_lessons l left join qy_study.unit u on l.id=u.id),
   'files',(select coalesce(jsonb_agg(f order by f.file_name),'[]') from public.qy_course_files f));
 elsif op='unit' then return (select to_jsonb(u) from qy_study.unit u where id=(d->>'id')::uuid);
 else raise insufficient_privilege; end if;
end $$;
revoke all on function public.qy_management(text,jsonb) from public,anon;
grant execute on function public.qy_management(text,jsonb) to authenticated;
notify pgrst,'reload schema';
