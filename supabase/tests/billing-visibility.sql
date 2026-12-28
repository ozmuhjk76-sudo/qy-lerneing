begin;
do $tests$
declare m text:=(select user_id::text from public.qy_admins limit 1);
 s text:=(select user_id::text from public.qy_identity_requests where status<>'rejected' and user_id not in (select user_id from public.qy_admins) limit 1);
 payload jsonb:='{"country":"YE","provider":"kuraimi","instructions":"TEST ONLY synthetic route","enabled":"no"}';
 visible jsonb;
begin
 if s is null or m is null then raise exception 'fixture'; end if;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',m,true);
 perform public.qy_billing('configure',payload);
 perform set_config('request.jwt.claim.sub',s,true);
 if public.qy_billing('routes',payload)->0->>'instructions' is not null then raise exception 'private draft exposed';end if;
 begin perform public.qy_billing('configure',payload);raise exception 'unauthorized';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',m,true);
 perform public.qy_billing('configure',payload||'{"enabled":"yes"}'::jsonb);
 perform set_config('request.jwt.claim.sub',s,true);
 visible:=public.qy_billing('routes',payload);
 if visible->0->>'instructions' is distinct from payload->>'instructions' or jsonb_array_length(visible)<>1 then raise exception 'routing';end if;
 if jsonb_array_length(public.qy_billing('routes','{"country":"SA"}'::jsonb))<>2 then raise exception 'international';end if;
 execute 'reset role';
end $tests$;
select 'billing test passed' as status;
rollback;
