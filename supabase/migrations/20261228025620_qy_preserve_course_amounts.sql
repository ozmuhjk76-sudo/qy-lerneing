-- Restricted snapshot of the affected prices and historical amounts only.
create schema qy_before_price_1228;
revoke all on schema qy_before_price_1228 from public, anon, authenticated, service_role;
create table qy_before_price_1228.courses as select id,price_usd from public.qy_courses;
create table qy_before_price_1228.quotes as select user_id,quoted_usd from public.qy_course_requests;
create table qy_before_price_1228.invoices as select serial,usd from qy_billing.invoice;
create table qy_before_price_1228.routine as
 select pg_get_functiondef('qy_network.validate_order()'::regprocedure) as ddl,
 (select column_default from information_schema.columns where table_schema='public' and table_name='qy_courses' and column_name='price_usd') as old_default;
revoke all on all tables in schema qy_before_price_1228 from public, anon, authenticated, service_role;
alter table qy_before_price_1228.courses enable row level security;
alter table qy_before_price_1228.quotes enable row level security;
alter table qy_before_price_1228.invoices enable row level security;
alter table qy_before_price_1228.routine enable row level security;
