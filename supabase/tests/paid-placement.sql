begin;
do $test$
declare boss uuid:=(select user_id from public.qy_admins limit 1);x uuid;z uuid;first_id uuid;i int;
begin
 for i in 1..4 loop
  x:=gen_random_uuid();
  insert into auth.users(id,raw_user_meta_data) values(x,'{"inviter":"qy0001"}');
  insert into public.qy_members(user_id,member_no,inviter_code) overriding system value values(x,998000+i,'qy0007');
  if not exists(select from public.qy_members where user_id=x and inviter_code='qy0001') then raise exception 'wrong referrer';end if;
  if i=1 then first_id:=x;end if;
  if i<=2 and not exists(select from qy_network.branches where sponsor_id=boss and student_id=x and side=case when i=1 then 'right' else 'left' end) then raise exception 'wrong order';end if;
 end loop;
 x:=first_id;z:=gen_random_uuid();
 insert into auth.users(id,raw_app_meta_data) values(z,'{"qy_partner_only":true}');
 begin insert into public.qy_partner_credentials(user_id,partner_auth_id) values(x,z);raise exception 'unpaid';exception when insufficient_privilege then null;end;
    insert into public.qy_identity_requests(user_id,id_type,id_number) values(x,'passport','qa-only');
   insert into storage.objects(bucket_id,name) values('qy-identity',x::text||'/id.jpg'),('qy-identity',x::text||'/selfie.jpg'),('qy-receipts',x::text||'/receipt.jpg');
   perform set_config('request.jwt.claim.sub',x::text,true);
   perform public.qy_submit_invoice('{"full_name":"Test Customer","dob":"2000-05-02","phone":"12345678","country":"YE","confirmation":"yes","provider":"kuraimi","specialty":"DA","course":"أساسيات تحليل البيانات","usd":100,"reported":50000,"currency":"YER"}');
 if public.qy_paid_partner(x) then raise exception 'pending';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 update public.qy_course_requests set status='approved' where user_id=x;
 insert into public.qy_partner_credentials(user_id,partner_auth_id) values(x,z);
 if not qy_network.is_partner(x) then raise exception 'paid';end if;
 if (select count(*) from qy_network.branches where sponsor_id=x and student_id is not null)<>2 then raise exception 'waiting';end if;
 if exists(select from qy_network.commissions where owner_id=x) then raise exception 'signup commission';end if;
 update public.qy_course_requests set status='rejected' where user_id=x;
 if qy_network.is_partner(x) then raise exception 'revoked';end if;
end $test$;
select 'passed' as tuition_placement;
rollback;