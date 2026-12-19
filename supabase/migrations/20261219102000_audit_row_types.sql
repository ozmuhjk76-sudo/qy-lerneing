create or replace function qy_network.track_admin() returns trigger
language plpgsql security definer set search_path='' as $$
declare row_data jsonb:=to_jsonb(new);
begin
 if exists(select 1 from public.qy_admins where user_id=auth.uid()) then
 insert into qy_network.audit(actor,action,subject,detail)
 values(auth.uid(),tg_table_name||'.'||tg_op,coalesce(row_data->>'id',row_data->>'user_id'),
 case when tg_table_name='qy_course_requests' then (to_jsonb(old)->>'status')||' → '||(row_data->>'status')
      when tg_table_name='qy_courses' then concat_ws(' · ',row_data->>'title',row_data->>'price_usd',row_data->>'is_published')
      else coalesce(row_data->>'title',row_data->>'file_name') end);
 end if;
 return null;
end $$;
