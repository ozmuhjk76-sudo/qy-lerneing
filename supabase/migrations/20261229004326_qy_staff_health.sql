create function public.qy_staff_health() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.qy_admins where user_id=auth.uid()) then raise insufficient_privilege;end if;
 return jsonb_build_object('checked',now(),'admins',(select count(*) from public.qy_admins),
   'unprotected',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname in ('qy_network','qy_billing','qy_campus','qy_team','qy_study') or (n.nspname='public' and left(c.relname,3)='qy_')) and not c.relrowsecurity),
   'publicBuckets',(select count(*) from storage.buckets where id in ('qy-identity','qy-receipts','qy-campus') and public),
   'fileAlerts',(select count(*) from public.qy_course_files where file_name ~* '[.](exe|bat|cmd|scr|vbs|ps1|js|html?)$'),
   'lessons',(select count(*) from qy_study.unit),
   'performance',coalesce((select jsonb_agg(jsonb_build_object('page',route,'avgMs',ms/greatest(hits,1),'hits',hits,'errors',errors)) from qy_team.pulse where day=current_date),'[]'));
end$$;
revoke all on function public.qy_staff_health() from public,anon;
grant execute on function public.qy_staff_health() to authenticated;