create schema qy_before_binary_1228;
revoke all on schema qy_before_binary_1228 from public,anon,authenticated,service_role;
do $snapshot$
declare t record;
begin
 for t in select schemaname,tablename from pg_tables
 where (schemaname='public' and left(tablename,3)='qy_') or schemaname in ('qy_network','qy_study','qy_billing','qy_campus')
 loop
   execute format('create table qy_before_binary_1228.%I as table %I.%I',t.tablename,t.schemaname,t.tablename);
   execute format('alter table qy_before_binary_1228.%I enable row level security',t.tablename);
 end loop;
end $snapshot$;
create table qy_before_binary_1228.policies as select * from pg_policies where schemaname in ('public','storage','qy_network','qy_study','qy_billing','qy_campus');
create table qy_before_binary_1228.grants_snapshot as select * from information_schema.role_column_grants where table_schema in ('public','qy_network','qy_study','qy_billing','qy_campus');
create table qy_before_binary_1228.routines as select pg_get_functiondef(p.oid) as ddl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','qy_network','qy_study','qy_billing','qy_campus') and p.prokind='f' and (p.proname like 'qy_%' or n.nspname in ('qy_network','qy_study','qy_billing','qy_campus'));
create table qy_before_binary_1228.bucket_config as select id,public,file_size_limit,allowed_mime_types from storage.buckets;
revoke all on all tables in schema qy_before_binary_1228 from public,anon,authenticated,service_role;
