create schema qy_before_billing_1221;
revoke all on schema qy_before_billing_1221 from public,anon,authenticated,service_role;
do $snapshot$
declare t record;
begin
 for t in select schemaname,tablename from pg_tables
 where (schemaname='public' and left(tablename,3)='qy_') or schemaname in ('qy_network','qy_study')
 loop
   execute format('create table qy_before_billing_1221.%I as table %I.%I',t.tablename,t.schemaname,t.tablename);
   execute format('alter table qy_before_billing_1221.%I enable row level security',t.tablename);
 end loop;
end $snapshot$;
create table qy_before_billing_1221.policies as select * from pg_policies where schemaname in ('public','storage','qy_network','qy_study');
create table qy_before_billing_1221.grants_snapshot as select * from information_schema.role_column_grants where table_schema in ('public','qy_network','qy_study');
create table qy_before_billing_1221.routines as select pg_get_functiondef(p.oid) as ddl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','qy_network','qy_study') and p.prokind='f' and (p.proname like 'qy_%' or n.nspname in ('qy_network','qy_study'));
revoke all on all tables in schema qy_before_billing_1221 from public,anon,authenticated,service_role;
