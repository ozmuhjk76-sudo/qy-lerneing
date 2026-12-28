create schema qy_before_routes_1228;
revoke all on schema qy_before_routes_1228 from public,anon,authenticated,service_role;
create table qy_before_routes_1228.routes as select country,provider,enabled from qy_billing.route;
create table qy_before_routes_1228.requests as select id,country,method from qy_network.withdrawals;
create table qy_before_routes_1228.rules as
 select pg_get_triggerdef(oid) as ddl from pg_trigger where tgrelid='qy_network.withdrawals'::regclass and not tgisinternal;
alter table qy_before_routes_1228.routes enable row level security;
alter table qy_before_routes_1228.requests enable row level security;
alter table qy_before_routes_1228.rules enable row level security;
revoke all on all tables in schema qy_before_routes_1228 from public,anon,authenticated,service_role;
