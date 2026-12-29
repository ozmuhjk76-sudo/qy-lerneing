create function public.qy_coach_now() returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();training jsonb;
begin
 select jsonb_build_object('course',c.title,'done',s.n,'lesson',l.title,'attempts',coalesce(p.attempts,0),'content',left(u.parts::text,1750)) into training
 from public.qy_course_requests r join public.qy_courses c on c.specialty=r.specialty and c.title=r.course
 cross join lateral(select count(*) n from qy_study.unit ax join qy_study.progress z on ax.id=z.lesson where ax.course=c.id and z.student=me and z.passed is not null) s
 join qy_study.unit u on u.course=c.id and u.pos=least(s.n+1,(select max(pos) from qy_study.unit where course=c.id))
 join public.qy_course_lessons l on l.id=u.id left join qy_study.progress p on p.lesson=u.id and p.student=me
 where r.user_id=me and r.status='approved' and c.is_published limit 1;
 if training is null and not exists(select from public.qy_admins where user_id=me) then raise insufficient_privilege;end if;
 return coalesce(training,'{"course":"تدريب إداري"}'::jsonb);
end$$;
revoke all on function public.qy_coach_now() from public,anon;
grant execute on function public.qy_coach_now() to authenticated;
create function qy_team.allow_call(k text,period_s int,lim int) returns boolean language plpgsql set search_path='' as $$
declare hits int;
begin
 insert into qy_team.quota as q values(k,1,now()) on conflict(bucket) do update set
 n=case when q.t<=now()-make_interval(secs=>period_s) then 1 else q.n+1 end,
 t=case when q.t<=now()-make_interval(secs=>period_s) then now() else q.t end returning n into hits;
 return hits<=lim;
end$$;
revoke all on function qy_team.allow_call(text,int,int) from public,anon,authenticated;