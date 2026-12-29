create function public.qy_staff_inbox(op text,d jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();a text:=d->>'agent';b text:=d->>'target';rid bigint;
begin
 if op='pulse' and d->>'route' in ('home','catalog','classroom','partner','login','student','register','other') then
  if not qy_team.allow_call('metrics',60,300) then return 'false';end if;
  insert into qy_team.pulse as v values(current_date,d->>'route',1,greatest(0,least(120000,(d->>'ms')::int)),case when d->>'fault'='yes' then 1 else 0 end)
  on conflict(day,route) do update set hits=v.hits+1,ms=v.ms+excluded.ms,errors=v.errors+excluded.errors;
  return 'true';
 elsif op='ask' then
  return to_jsonb(qy_team.allow_call('chat:'||coalesce(me::text,'visitor'),60,18) and qy_team.allow_call('global',86400,150));
 elsif op='send' and d->>'consent'='yes' and a in ('host','coach') and b in ('guard','dev') and length(d->>'body') between 2 and 800 then
  if a='coach' then perform public.qy_coach_now(); end if;
  if not qy_team.allow_call('contact:'||coalesce(me::text,'visitor'),600,8) then raise insufficient_privilege;end if;
  insert into qy_team.items(actor,src,dest,kind,body,state) values(me,a,b,'handoff',d->>'body','open') returning id into rid;
  return jsonb_build_object('id',rid);
 end if;
 raise insufficient_privilege;
end$$;
revoke all on function public.qy_staff_inbox(text,jsonb) from public;
grant execute on function public.qy_staff_inbox(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';