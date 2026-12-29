create function public.qy_staff_desk(op text,d jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();evt qy_team.items; st text:=d->>'state'; a text:=d->>'agent'; b text:=d->>'target'; k text:=d->>'kind';rid bigint;
begin
 if not exists(select from public.qy_admins where user_id=me) then raise insufficient_privilege; end if;
 if op='desk' then
  return jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(i) order by updated desc) from (select id,created,updated,src,dest,kind,body,state,ref from qy_team.items order by updated desc limit 100)i),'[]'),
  'stats',(select jsonb_object_agg(z.dest,to_jsonb(z)) from (select dest,count(*) filter(where state in ('open','busy','approved','waiting')) pending,count(*) filter(where state='done' and kind<>'decision') done from qy_team.items group by dest)z));
 elsif op='decide' then
  select * into strict evt from qy_team.items where id=(d->>'id')::bigint for update;
  if not coalesce((evt.state='waiting' and st in ('approved','rejected')) or (evt.state in ('approved','open') and st in ('busy','rejected')) or (evt.state='busy' and st in ('done','rejected')),false) then raise exception 'transition';end if;
  update qy_team.items set state=st,updated=now() where id=evt.id;
  insert into qy_team.items(actor,src,dest,kind,body,state,ref) values(me,'admin',evt.dest,'decision',st,'done',evt.id);
  return 'true';
 elsif op='send' and a in ('host','coach','dev','guard') and b in ('host','coach','dev','guard') and k in ('task','handoff','report','review','incident') and length(trim(d->>'body')) between 2 and 3200 then
  insert into qy_team.items(actor,src,dest,kind,body,state) values(me,case when k='task' then 'admin' else a end,b,k,d->>'body',case when k='review' then 'waiting' when k='report' then 'done' else 'open' end) returning id into rid;
  return jsonb_build_object('id',rid);
 end if;
 raise insufficient_privilege;
end$$;
revoke all on function public.qy_staff_desk(text,jsonb) from public,anon;
grant execute on function public.qy_staff_desk(text,jsonb) to authenticated;