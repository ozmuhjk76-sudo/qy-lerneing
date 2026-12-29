begin;
do $$
declare boss uuid; rid uuid; r jsonb; cid uuid:=gen_random_uuid(); q jsonb;
begin
 select user_id into strict boss from public.qy_admins;
 if has_function_privilege('anon','public.qy_meeting(text,jsonb)','EXECUTE') or has_table_privilege('authenticated','qy_team.turns','INSERT') then raise exception 'acl';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.qy_meeting('list');raise exception 'guest allowed';exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 r:=public.qy_meeting('schedule',jsonb_build_object('title','اختبار الموعد','duration',15,'starts',now()+interval '10 days'));
 rid:=(r#>>'{room,id}')::uuid;
 begin perform public.qy_meeting('context',jsonb_build_object('id',rid));raise exception 'early';exception when insufficient_privilege then null;end;
 r:=public.qy_meeting('close',jsonb_build_object('id',rid));if r#>>'{room,cancelled}'<>'true' then raise exception 'cancel';end if;
 r:=public.qy_meeting('schedule','{"title":"اجتماع فحص","duration":10,"starts":"now"}');
 rid:=(r#>>'{room,id}')::uuid;
 begin perform public.qy_meeting('schedule','{"title":"تعارض","duration":10,"starts":"now"}');raise exception 'overlap';exception when exclusion_violation then null; end;
 r:=public.qy_meeting('context',jsonb_build_object('id',rid));if not r ? 'health' then raise exception 'context';end if;
 q:=jsonb_build_object('id',rid,'key',cid,'question','حالة الفريق','target','all','replies',(select jsonb_object_agg(k,jsonb_build_object('source','data','text','تقرير')) from unnest(array['host','dev','coach','guard']) k));
 perform public.qy_meeting('turn',q); r:=public.qy_meeting('turn',q);
 if jsonb_array_length(r->'turns')<>1 then raise exception 'duplicate'; end if;
 r:=public.qy_meeting('list');if jsonb_array_length(r->'rooms')<2 then raise exception 'list';end if;
 perform public.qy_meeting('close',jsonb_build_object('id',rid));
 begin perform public.qy_meeting('turn',q);raise exception 'closed';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.qy_meeting('show',jsonb_build_object('id',rid));raise exception 'leak';exception when insufficient_privilege then null;end;
end$$;
select 'meeting checks passed' status;
rollback;
