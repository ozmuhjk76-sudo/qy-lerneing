begin;
do $qa$
declare a uuid:=(select user_id from public.qy_admins limit 1);i bigint;
begin
 execute 'set local role anon';
 begin perform public.qy_staff_desk('desk');raise exception 'desk leak';exception when insufficient_privilege then null;end;
 begin perform public.qy_coach_now();raise exception 'course leak';exception when insufficient_privilege then null;end;
 perform public.qy_staff_inbox('pulse','{"route":"home","ms":640}');
 perform public.qy_staff_inbox('send','{"agent":"host","target":"dev","consent":"yes","body":"Test handoff"}');
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 execute 'set local role authenticated';
 begin perform public.qy_staff_health();raise exception 'health leak';exception when insufficient_privilege then null;end;
 begin perform public.qy_coach_now();raise exception 'coach leak';exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',a::text,true);
 execute 'set local role authenticated';
 perform public.qy_staff_health();
 perform public.qy_coach_now();
 i:=(public.qy_staff_desk('send','{"agent":"guard","target":"dev","kind":"review","body":"QA approval"}')->>'id')::bigint;
 begin perform public.qy_staff_desk('decide',jsonb_build_object('id',i,'state','done'));raise exception 'skipped';exception when raise_exception then if sqlerrm<>'transition' then raise;end if;end;
 perform public.qy_staff_desk('decide',jsonb_build_object('id',i,'state','approved'));
 perform public.qy_staff_desk('decide',jsonb_build_object('id',i,'state','busy'));
 perform public.qy_staff_desk('decide',jsonb_build_object('id',i,'state','done'));
 perform public.qy_staff_desk('desk');
 execute 'reset role';
end $qa$;
select 'pass' as staff;rollback;