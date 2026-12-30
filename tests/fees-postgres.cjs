// Run with @electric-sql/pglite installed. All accounts and storage records are local fixtures.
const {PGlite}=require('@electric-sql/pglite'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const db=new PGlite(),adm='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
let src=fs.readFileSync('supabase/migrations/20261230032153_qy_guarded_installments_and_staff_controls.sql','utf8');
await db.exec(`
create role authenticated;create role anon;create schema auth;create schema qy_network;create schema qy_campus;create schema storage;create schema qy_billing;
create function auth.uid() returns uuid language sql as $$select current_setting('test.user_id')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
create table public.qy_members(user_id uuid primary key,member_no int);
create table public.qy_admins(user_id uuid primary key);
create table public.qy_course_requests(user_id uuid primary key,course text,status text default 'pending',fee_object text,quoted_usd numeric);
create table public.qy_identity_requests(user_id uuid primary key,status text,review_id uuid default gen_random_uuid(),latest_files jsonb);
create table qy_network.audit(actor uuid,action text,subject text,detail text);
create table qy_network.qualified_sales(customer uuid,refunded timestamptz);
create table qy_billing.invoice(student uuid,usd numeric,course text,reported numeric,currency text,provider text);
create table qy_campus.faculty(person uuid,status text);
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(name text,bucket_id text);
create function qy_campus.label(uuid) returns text language sql as $$select 'label'$$;
create function qy_network.code(uuid) returns text language sql as $$select 'qy'$$;
create function qy_network.is_partner(uuid) returns boolean language sql as $$select false$$;
create function qy_network.invites(uuid) returns boolean language sql as $$select false$$;
create function qy_billing.review(d jsonb) returns void language sql as $$
update public.qy_course_requests set status='approved' where user_id=(d->>'student')::uuid;
update public.qy_identity_requests set status='approved' where user_id=(d->>'student')::uuid;$$;
insert into public.qy_admins values('${adm}');
insert into public.qy_members values('${adm}',1),('${sid}',2);
insert into public.qy_identity_requests(user_id,status) values('${sid}','pending');
insert into qy_billing.invoice values('${sid}',100,'A',30,'USD','kuraimi');
insert into storage.objects values('r','qy-campus');
set test.user_id='${sid}';`);
await db.exec(src.slice(0,src.indexOf('CREATE OR REPLACE FUNCTION'))+src.slice(src.indexOf('create function qy_fees.snapshot'),src.indexOf('-- Abort')));
const ledgerSql=fs.readFileSync('supabase/migrations/20261230152254_qy_receipt_matching_and_collections.sql','utf8');
await db.exec(`
alter table qy_billing.invoice add column serial bigserial,add column legacy boolean default false;
alter table public.qy_course_requests add column created_at timestamptz default now();
create table qy_billing.review_history(student uuid,event text,actor uuid,at timestamptz);
alter table qy_campus.faculty add column fee_usd numeric default 50,add column provider text default 'ye_wallet';
create function qy_campus.dispatch(op text,d jsonb) returns jsonb language plpgsql as $$begin
 update qy_campus.faculty set status='approved' where person=(d->>'person')::uuid;return '{}'::jsonb;end$$;
create or replace function qy_billing.review(d jsonb) returns void language sql as $$
update public.qy_identity_requests set status='approved' where user_id=(d->>'student')::uuid;
update public.qy_course_requests set status='approved' where user_id=(d->>'student')::uuid;$$;
`);
await db.exec(ledgerSql.slice(0,ledgerSql.indexOf('CREATE OR REPLACE FUNCTION qy_billing.roster')));
const rpc=async(op,d={})=>(await db.query('select public.qy_payments($1,$2) as j',[op,JSON.stringify(d)])).rows[0].j;
const login=x=>db.exec("set test.user_id='"+x+"'");
const proof=async key=>{let name=sid+'/'+key+'/'+crypto.randomUUID()+'.jpg';await db.query("insert into storage.objects values($1,'qy-installments')",[name]);return name};
let plan={agreed:'yes',place:'موقع النشاط'};
for(const k of ['guarantee','guarantor_id','location_file'])plan[k]=await proof(k);
await db.query("select set_config('qy.billing_form',$1,false)",[JSON.stringify({plan})]);
await db.exec(`insert into public.qy_course_requests values('${sid}','A','pending','r',100)`);
assert(!(await rpc('mine')).allowed);
await assert.rejects(rpc('list'));await assert.rejects(rpc('hold',{person:adm,scope:'all',reason:'reason'}));
await assert.rejects(db.exec("update public.qy_course_requests set status='approved'"));
await login(adm);
let member=async()=>(await rpc('list')).find(a=>a.person===sid);
const params=async ref=>{let x=await member();return {person:sid,id:x.plan.proofs[0].id,review:x.review,ref,confirmed:'yes'}};
let init=await params('TEST-1');
await assert.rejects(rpc('approve',{...init,confirmed:'no'}));await rpc('approve',init);
await assert.rejects(rpc('approve',init));assert.equal((await member()).plan.paid,10);assert((await member()).allowed);
console.log('PASS approval, role guards, duplicate protection, $10+$20 split');
const hold={scope:'all',person:sid,reason:'test'};
await assert.rejects(rpc('hold',{...hold,person:adm}));await rpc('hold',hold);assert(!(await member()).allowed);await rpc('resume',hold);assert((await member()).allowed);
await db.exec("update qy_fees.plans set last_paid=now()-interval '14 days',started=now()-interval '14 days'");
assert(!(await member()).allowed);
await assert.rejects(rpc('restart',{person:sid}));
await login(sid);let payment=await proof('payment');
await assert.rejects(rpc('pay',{payment,amount:16}));await rpc('pay',{payment,amount:15});await assert.rejects(rpc('pay',{payment:await proof('payment'),amount:15}));
await login(adm);await rpc('reject',{...await params('TEST-2'),reason:'bad receipt'});assert(!(await member()).allowed);
for(let i=2;i<=7;i++){
 await login(sid);await rpc('pay',{payment:await proof('payment'),amount:15});
 await login(adm);await assert.rejects(rpc('approve',await params('TEST-1')));
 await rpc('approve',await params('TEST-'+i));
 let x=await member();assert.equal(x.plan.paid,10+(i-1)*15);
 if(i===2||i===7){assert(!x.allowed);await rpc('restart',{person:sid,last:x.plan.last});assert((await member()).allowed)}
 if(i===6){await db.exec("update qy_fees.plans set started=now()-interval '45 days'");assert(!(await member()).allowed);}
}
await login(sid);await assert.rejects(rpc('pay',{payment:await proof('payment'),amount:1}));assert((await rpc('mine')).allowed);
console.log('PASS holds, 14/45 days, rejection, 6x15, two-step restart, overpayment');
const other='33333333-3333-4333-8333-333333333333';
await login(adm);
await db.exec(`
select set_config('qy.billing_form','',false);
insert into public.qy_members values('${other}',3);
insert into public.qy_identity_requests(user_id,status) values('${other}','pending');
insert into qy_billing.invoice(student,usd,course,reported,currency,provider) values('${other}',100,'B',100,'USD','ye_wallet');
insert into public.qy_course_requests(user_id,course,quoted_usd) values('${other}','B',100);
insert into qy_campus.faculty(person,status) values('${other}','pending');`);
const count=async()=>Number((await db.query('select count(*) n from qy_fees.collections')).rows[0].n);
assert.equal(await count(),7);
const review=async payment_ref=>db.query('select public.qy_review($1)',[JSON.stringify({student:other,payment_ref})]);
await assert.rejects(review('test-١'));await assert.rejects(review(''));await review('course-3');await review('course-3');
assert.equal(await count(),8);
const teach=async payment_ref=>db.query("select public.qy_campus('approve',$1)",[JSON.stringify({person:other,payment_ref})]);
await assert.rejects(teach('COURSE-3'));await teach('teaching-3');assert.equal(await count(),9);
await db.exec("update qy_campus.faculty set status='suspended'");await teach('');assert.equal(await count(),9);
await db.exec("update public.qy_course_requests set status='pending' where course='B'");
const receipts=async()=>(await db.query("select qy_fees.receipts($1) j",[other])).rows[0].j;
assert.equal((await receipts()).filter(x=>x.active).length,1);
await review('course-3');assert.equal((await receipts()).filter(x=>x.active).length,2);
assert.equal(await count(),9);
console.log('PASS direct, teaching, duplicate normalized refs, reinstatement, ledger totals');
await db.exec(fs.readFileSync('supabase/migrations/20261230233439_qy_reconcile_kuraimi.sql','utf8'));
const old='44444444-4444-4444-8444-444444444444';
await db.exec(`
 insert into public.qy_members values('${old}',4);
 insert into qy_billing.invoice(student,usd,course,reported,currency,provider) values('${old}',100,'C',100,'USD','kuraimi');
 insert into public.qy_course_requests(user_id,course,status,quoted_usd) values('${old}','C','approved',100);
 insert into qy_fees.collections(source_key,person,kind,provider,amount_usd,reviewer,accepted_at,historical)
 select 'course/'||serial,student,'direct',provider,usd,'${adm}',now(),true from qy_billing.invoice where student='${old}';
`);
const reconcile=(patch={})=>db.query('select public.qy_reconcile_historical($1) as result',[JSON.stringify({person:old,ref:'QY-١٢٣٤',amount:'100.00',currency:'USD',confirmed:'yes',...patch})]);
await login(sid);
await assert.rejects(reconcile(),{code:'42501'});
await login(adm);
await assert.rejects(reconcile({confirmed:'no'}),{code:'QY008'});
await assert.rejects(reconcile({currency:'YER'}),{code:'QY008'});
await assert.rejects(reconcile({amount:'90'}),{code:'QY003'});
await assert.rejects(reconcile({ref:'COURSE-٣'}),{code:'23505'});
await assert.rejects(reconcile({ref:'   '}),{code:'QY009'});
await assert.rejects(reconcile({person:other}),{code:'QY003'});
assert.deepEqual((await reconcile()).rows[0].result,{method:'manual',ending:'1234'});
await assert.rejects(reconcile({ref:'another1234'}),{code:'QY003'});
assert.equal(await count(),10);
assert.equal((await db.query("select * from qy_network.audit where action='billing.manual_reference'")).rows.length,1);
console.log('PASS historic matching, permissions, mismatch, normalized duplicates, immutability, audit');
await db.close();
})().catch(e=>{console.error(e.message,e.where,e.position);process.exitCode=1});
