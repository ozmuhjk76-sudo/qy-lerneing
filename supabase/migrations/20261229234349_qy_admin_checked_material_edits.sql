create function public.qy_edit_material(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); target uuid; parent uuid; course_id_v uuid; t text; prior jsonb; unit_row qy_study.unit; n integer; rec record; answer jsonb; body jsonb; quizzes jsonb;
begin
 if not exists(select from public.qy_admins where user_id=actor_id) or coalesce(auth.jwt()->'app_metadata'->>'qy_partner_only','false')='true' then raise insufficient_privilege;end if;
 perform pg_catalog.pg_advisory_xact_lock(746321,38);
 target:=(d->>'id')::uuid;
 t:=trim(d->>'title');
 if op in ('save_unit','rename_file','rename_course') and length(coalesce(t,'')) not between 1 and 150 then raise exception 'title';end if;
 if op='save_unit' then
  parent:=(d->>'section')::uuid;
  select s.course_id,p.total into strict course_id_v,n from public.qy_course_sections s join qy_study.program p on p.id=s.course_id where s.id=parent for update of p;
  body:=d->'parts'; quizzes:=d->'questions';answer:=d->'solution';
  if jsonb_array_length(body) is distinct from 6 or jsonb_array_length(quizzes) is distinct from 3 or jsonb_array_length(answer) is distinct from 3
   or exists(select from jsonb_array_elements(body) v where jsonb_typeof(v)<>'string' or length(trim(v#>>'{}')) not between 1 and 12000)
   or exists(select from jsonb_array_elements(answer) v where v not in ('0','1','2'))
   or exists(select from jsonb_array_elements(quizzes) q where jsonb_array_length(q)<>4 or exists(select from jsonb_array_elements(q) v where jsonb_typeof(v)<>'string' or length(trim(v#>>'{}')) not between 1 and 1600))
   then raise exception 'quiz';end if;
  if target is null then
   if exists(select from qy_study.award where course=course_id_v) then return '{"error":"صدرت شهادات لهذا المقرر. أنشئ نسخة جديدة لتوسيع المنهج."}';end if;
   insert into public.qy_course_lessons(section_id,title,description,duration_seconds,sort_order) values(parent,t,d->>'description',(d->>'duration_seconds')::int,n+1) returning id into target;
   update qy_study.program set total=n+1 where id=course_id_v;
   insert into qy_study.unit(id,course,pos,parts,questions,solution) values(target,course_id_v,n+1,body,quizzes,answer);
   prior:='{}';
  else
   select jsonb_build_object('lesson',l,'unit',u) into strict prior from public.qy_course_lessons l join qy_study.unit u on l.id=u.id where l.id=target and l.section_id=parent and u.course=course_id_v for update;
   if prior->'unit' is distinct from d->'before' then return '{"error":"تغيّر الدرس. حدّث الفهرس وافتحه من جديد."}';end if;
   update public.qy_course_lessons set title=t,description=d->>'description',duration_seconds=(d->>'duration_seconds')::int where id=target;
   update qy_study.unit set parts=body,questions=quizzes,solution=answer where id=target;
  end if;
 elsif op='rename_file' then
  select to_jsonb(f) into strict prior from public.qy_course_files f where f.id=target for update;
  update public.qy_course_files set file_name=t where id=target;
 elsif op='rename_course' then
  select to_jsonb(c) into strict prior from public.qy_courses c where c.id=target for update;
  if exists(select from public.qy_course_requests where course=prior->>'title') or exists(select from qy_billing.invoice where course=prior->>'title') or (prior->>'is_published')::boolean
   then return '{"error":"تغيير الاسم متاح لمسودة بلا اشتراكات أو فواتير فقط."}';end if;
  if exists(select from public.qy_courses where title=t and id<>target) then return '{"error":"هذا الاسم مستخدم."}';end if;
  update public.qy_courses set title=t where id=target;
 elsif op='remove_file' then
  select to_jsonb(f) into strict prior from public.qy_course_files f where f.id=target for update;
  delete from public.qy_course_files where id=target;
 elsif op='remove_lesson' then
  select to_jsonb(l) into strict prior from public.qy_course_lessons l where l.id=target for update;
  if exists(select from public.qy_course_files where lesson_id=target) then return '{"error":"أزل ملفات الدرس أولاً."}';end if;
  select * into unit_row from qy_study.unit where id=target for update;
  if found then
   course_id_v:=unit_row.course;
   select total into n from qy_study.program where id=course_id_v for update;
   if n<=1 or exists(select from qy_study.award where course=course_id_v)
      or exists(select from qy_study.progress g join qy_study.unit u on u.id=g.lesson where u.course=course_id_v and u.pos>=unit_row.pos)
   then return '{"error":"الدرس مرتبط بتقدّم أو شهادة أو هو الأخير. لا يمكن حذفه."}';end if;
   prior:=jsonb_build_object('lesson',prior,'unit',unit_row);
   delete from qy_study.unit where id=target;
   for rec in select id from qy_study.unit where course=course_id_v and pos>unit_row.pos order by pos loop
    update qy_study.unit set pos=pos-1 where id=rec.id;
   end loop;
   update qy_study.program set total=n-1 where id=course_id_v;
  end if;
  delete from public.qy_course_lessons where id=target;
 elsif op='remove_section' then
  select to_jsonb(s) into strict prior from public.qy_course_sections s where s.id=target for update;
  if exists(select from public.qy_course_lessons where section_id=target) then return '{"error":"القسم يحتوي على دروس. أزلها أولاً."}';end if;
  delete from public.qy_course_sections where id=target;
 elsif op='remove_course' then
  select to_jsonb(c) into strict prior from public.qy_courses c where c.id=target for update;
  if (prior->>'is_published')::boolean or exists(select from public.qy_course_sections where course_id=target)
   or exists(select from public.qy_course_requests where course=prior->>'title') or exists(select from qy_billing.invoice where course=prior->>'title')
   then return '{"error":"حذف الدورة متاح لمسودة فارغة بلا اشتراكات أو فواتير."}';end if;
  delete from public.qy_courses where id=target;
 else raise insufficient_privilege;end if;
 insert into qy_restore_admin30.edits(actor,action,subject,prior) values(actor_id,op,target,prior);
 insert into qy_network.audit(actor,action,subject,detail) values(actor_id,'materials.'||op,target::text,coalesce(t,prior->>'title',prior->>'file_name',op));
 return jsonb_build_object('id',target);
end $$;
revoke all on function public.qy_edit_material(text,jsonb) from public,anon;
grant execute on function public.qy_edit_material(text,jsonb) to authenticated;
notify pgrst,'reload schema';
