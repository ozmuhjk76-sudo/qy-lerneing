import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const db=new PGlite();
const ids={a:'10000000-0000-0000-0000-000000000001',b:'10000000-0000-0000-0000-000000000002',p:'10000000-0000-0000-0000-000000000003',admin:'10000000-0000-0000-0000-000000000004',partner:'10000000-0000-0000-0000-000000000005'};
await db.exec(`
 create role anon;
 create role authenticated;
 create schema auth; create schema storage;
 grant usage on schema auth, storage to anon, authenticated;
 create function auth.uid() returns uuid language sql stable as
 $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function storage.foldername(text) returns text[] language sql immutable as
 $$ select regexp_split_to_array($1,'/') $$;
 create table qy_admins(user_id uuid primary key);
 create table qy_identity_requests(user_id uuid,status text);
 create table qy_course_requests(user_id uuid primary key,course text,specialty text,status text);
 create table qy_courses(id int primary key,title text,specialty text,is_published bool);
 create table qy_course_sections(id int primary key,course_id int);
 create table qy_course_lessons(id int primary key,section_id int);
 create table qy_course_files(id int primary key,lesson_id int,object_key text);
 create table storage.objects(bucket_id text,name text);
 grant select on qy_identity_requests to authenticated;
 insert into qy_admins values ('${ids.admin}');
 insert into qy_course_requests values ('${ids.a}','A','AI','approved'),('${ids.b}','Draft','AI','approved'),('${ids.p}','A','AI','pending');
 insert into qy_courses values (1,'A','AI',true),(2,'B','AI',true),(3,'Draft','AI',false);
 insert into qy_course_sections values (1,1),(2,2),(3,3);
 insert into qy_course_lessons values (1,1),(2,2),(3,3);
 insert into qy_course_files values (1,1,'a.pdf'),(2,2,'b.pdf'),(3,3,'draft.pdf');
 insert into storage.objects values ('qy-course-content','a.pdf'),('qy-course-content','b.pdf'),('qy-course-content','draft.pdf'),
 ('qy-course-content','unlinked.pdf'),('qy-identity','${ids.a}/id.jpg'),('qy-identity','${ids.p}/id.jpg'),('qy-receipts','${ids.a}/receipt.jpg');
 alter table qy_admins enable row level security;
 alter table qy_course_requests enable row level security;
 alter table qy_courses enable row level security;
 alter table qy_course_sections enable row level security;
 alter table qy_course_lessons enable row level security;
 alter table qy_course_files enable row level security;
 alter table storage.objects enable row level security;
`);
await db.exec(await readFile(new URL('./policies.sql',import.meta.url),'utf8'));
async function as(role,id,check){
 await db.exec('begin; set local role '+role);
 try {await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id||'']);return await check();}
 finally {await db.exec('rollback');}
}
async function visible(ids){
 for(const table of ['qy_courses','qy_course_sections','qy_course_lessons','qy_course_files']){
  const {rows}=await db.query('select id from '+table+' order by id');
  assert.deepEqual(rows.map(r=>r.id),ids,table);
 }
}
const content=async()=> (await db.query("select name from storage.objects where bucket_id='qy-course-content' order by name")).rows.map(r=>r.name);
test('guest, pending and partner without enrollment see no lesson or content object',async()=>{
 for(const [role,id] of [['anon',''],['authenticated',ids.p],['authenticated',ids.partner]])await as(role,id,async()=>{await visible([]);assert.deepEqual(await content(),[]);});
});
test('approved student sees only own published course down to storage object',async()=>{
 await as('authenticated',ids.a,async()=>{await visible([1]);assert.deepEqual(await content(),['a.pdf']);});
});
test('approval for an unpublished course grants no visibility',async()=>{
 await as('authenticated',ids.b,async()=>{await visible([]);assert.deepEqual(await content(),[]);});
});
test('administrator sees all course material and can insert a staging-only draft',async()=>{
 await as('authenticated',ids.admin,async()=>{await visible([1,2,3]);assert.deepEqual(await content(),['a.pdf','b.pdf','draft.pdf','unlinked.pdf']);await db.exec("insert into qy_courses values (4,'New draft','AI',false)");assert.deepEqual((await db.query('select id from qy_courses order by id')).rows.map(r=>r.id),[1,2,3,4]);});
});
test('ordinary student can only see their own identity and receipt fixtures',async()=>{
 await as('authenticated',ids.a,async()=>{const {rows}=await db.query("select name from storage.objects where bucket_id in ('qy-identity','qy-receipts') order by name");assert.deepEqual(rows.map(r=>r.name),[ids.a+'/id.jpg',ids.a+'/receipt.jpg']);});
});
test.after(()=>db.close());
