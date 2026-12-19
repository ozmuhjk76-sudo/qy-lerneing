import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const code=await readFile(new URL('../scripts/course-content.js',import.meta.url),'utf8');
const {readClassContent,makeCourseFileLink,showClassContent}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const enrollment={status:'approved',course:'دروس & one',specialty:'AI'};
test('pending, rejected and guest do not request course content',async()=>{
 const blocked=()=>assert.fail('unexpected network call');
 for(const state of ['pending','rejected'])assert.equal(await readClassContent(blocked,'session',{...enrollment,status:state}),null);
 assert.equal(await readClassContent(blocked,null,enrollment),null);
});
test('approved request reads exact matching published course and sorts sections',async()=>{
 const res=await readClassContent((path,t)=>{
  assert.equal(t,'student-session');const q=new URL(path,'https://test.invalid').searchParams;
  assert.equal(q.get('specialty'),'eq.AI');assert.equal(q.get('title'),'eq.دروس & one');assert.equal(q.get('is_published'),'eq.true');
  return [{qy_course_sections:[{id:'b',sort_order:1,qy_course_lessons:[]},{id:'a',sort_order:0,qy_course_lessons:[]}]}];
 },'student-session',enrollment);
 assert.equal(res.qy_course_sections[0].id,'a');
 assert.equal(await readClassContent(()=>[{},{}],'student-session',enrollment),null);
});
test('file signing uses authenticated private bucket and short expiration',async()=>{
 const value=await makeCourseFileLink((path,opts)=>{
  assert.equal(path,'/storage/v1/object/sign/qy-course-content/c-1/lesson%20one.pdf');
  assert.deepEqual(opts,{method:'POST',token:'student-session',body:{expiresIn:300}});
  return {signedURL:'/object/sign/qy-course-content/c-1/lesson%20one.pdf?token=test-only'};
 },'https://test.invalid','student-session',{object_key:'c-1/lesson one.pdf'});
 assert.equal(new URL(value).origin,'https://test.invalid');
 for(const malicious of ['../x','/outside','course/../x','course\\x']){
  await assert.rejects(makeCourseFileLink(()=>assert.fail('unexpected network call'),'https://test.invalid','s',{object_key:malicious}));
 }
 await assert.rejects(makeCourseFileLink(()=>({signedURL:'https://elsewhere.invalid/?token=test'}),'https://test.invalid','s',{object_key:'x'}));
});
test('classroom escapes metadata and registers no eager signing',()=>{
 const root={innerHTML:'',addEventListener(){}};
 const escape=s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;');
 const data={description:'<desc>',qy_course_sections:[{title:'<course>',qy_course_lessons:[{title:'<title>',description:'<text>',qy_course_files:[{file_name:'<file>'}]}]}]};
 showClassContent(root,data,()=>assert.fail('file link signed before click'),escape);
 assert.match(root.innerHTML,/&lt;title&gt;/);assert.match(root.innerHTML,/&lt;file&gt;/);assert.doesNotMatch(root.innerHTML,/<desc>|<file>/);
});
