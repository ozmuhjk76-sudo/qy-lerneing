create schema qy_archive_1222;
revoke all on schema qy_archive_1222 from public,anon,authenticated,service_role;
do $snapshot$
declare t record;
begin
 for t in select schemaname,tablename from pg_tables
 where (schemaname='public' and left(tablename,3)='qy_') or schemaname in ('qy_network','qy_study','qy_billing')
 loop
   execute format('create table qy_archive_1222.%I as table %I.%I',t.tablename,t.schemaname,t.tablename);
   execute format('alter table qy_archive_1222.%I enable row level security',t.tablename);
 end loop;
end $snapshot$;
create table qy_archive_1222.policies as select * from pg_policies where schemaname in ('public','storage','qy_network','qy_study','qy_billing');
create table qy_archive_1222.grants_snapshot as select * from information_schema.role_column_grants where table_schema in ('public','qy_network','qy_study','qy_billing');
create table qy_archive_1222.routines as select pg_get_functiondef(p.oid) as ddl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','qy_network','qy_study','qy_billing') and p.prokind='f' and (p.proname like 'qy_%' or n.nspname in ('qy_network','qy_study','qy_billing'));
create table qy_archive_1222.accounts as
 select u.id,u.email,u.phone,u.created_at,u.email_confirmed_at,u.raw_user_meta_data,u.raw_app_meta_data from auth.users u
 where exists(select 1 from public.qy_members m where m.user_id=u.id) or exists(select 1 from public.qy_partner_credentials p where p.partner_auth_id=u.id);
alter table qy_archive_1222.accounts enable row level security;
create table qy_archive_1222.documents as select id,bucket_id,name,version,created_at from storage.objects where bucket_id in ('qy-receipts','qy-identity');
alter table qy_archive_1222.documents enable row level security;
revoke all on all tables in schema qy_archive_1222 from public,anon,authenticated,service_role;
