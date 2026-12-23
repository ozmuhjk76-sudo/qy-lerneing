import test from 'node:test';
import assert from 'node:assert/strict';
import {assignment,lesson,state} from '../apps/live/views.js';
import {when,inputTime,uploadCampus} from '../apps/campus/models.js';
import {entry} from '../apps/faculty/admin.js';
import {urls} from '../apps/campus/urls.js';
const now=new Date('2026-12-23T12:00:00.000Z');
const session={id:'1',provider:'Zoom',starts:'2026-12-23T11:00:00Z',ends:'2026-12-23T12:00:00Z',title:'درس',attendance:[{name:'User',seen:null}]};
test('Aden datetime entry converts to UTC and back without depending on the browser timezone',()=>{
 assert.equal(when('2026-12-23T15:00'),now.toISOString());assert.equal(inputTime(now),'2026-12-23T15:00');
});
test('absence and join link eligibility change exactly at the end',()=>{
 assert.equal(state(session,now),'done');
 assert.ok(lesson(session,now,false).includes('غائب'));
 assert.ok(!lesson(session,now,false).includes('data-join'));
 const active=lesson(session,new Date('2026-12-23T11:00:00Z'),false);
 assert.ok(active.includes('data-join')&&!active.includes('غائب'));
});
test('assignment deadline and grade close submissions, escape rich text',()=>{
 const task={kind:'excel',body:'<script>',title:'Title',work:[],due:now.toISOString()};
 const render=()=>assignment(task,now,false);
 assert.ok(!render().includes('<script>')&&!render().includes('data-action="submit"'));
 task.due='2026-12-24T12:00:00Z';assert.ok(render().includes('data-action="submit"'));
 task.work=[{score:0,submitted:now.toISOString()}];assert.ok(!render().includes('data-action="submit"'));
});
test('materials never have submission controls',()=>{
 assert.ok(!assignment({kind:'material',work:[]},now,false).includes('data-action'));
});
test('reject disguised files and oversize uploads before transport',async()=>{
 await assert.rejects(()=>uploadCampus(new File(['text'],'fake.jpg'),'work','student'));
 await assert.rejects(()=>uploadCampus({size:26214401},'task','student'));
});
test('teacher review includes fee control and explicit assignment',()=>{
 const form=entry({person:'1',kind:'teacher',status:'pending',specialty:'<img>',courses:[],country:'YE',fee_usd:50},{nominations:[],courses:[{id:'c',title:'DA'}]});
 assert.ok(form.includes('name="paid"')&&form.includes('name="course"')&&!form.includes('<img>'));
 assert.ok(urls.faculty&&urls.live&&urls.support&&urls.campus);
});

test('faculty route selector can change country without student currency input',async()=>{
 const {wireRoutes}=await import('../apps/billing/views.js');
 const {save}=await import('../scripts/service.js');
 const old=globalThis.fetch;
 const country={value:'YE'},provider={value:'kuraimi'},note={};
 const seen=[];
 globalThis.sessionStorage={setItem(){},removeItem(){}};
 globalThis.window={dispatchEvent(){}};
 try{
  save('student',{access_token:'test',expires_at:3100000000});
  globalThis.fetch=async(url,o)=>{
   const curr=JSON.parse(o.body).d.country;seen.push(curr);
   return new Response(JSON.stringify((curr==='YE'?['kuraimi']:['wu','mg']).map(provider=>({provider,enabled:false}))));
  };
  wireRoutes({elements:{country,provider},querySelector:s=>s==='[data-instructions]'?note:null});
  await new Promise(setImmediate);
  assert.match(provider.innerHTML,/الكريمي/);
  country.value='SA';provider.value='wu';country.onchange();
  await new Promise(setImmediate);
  assert.deepEqual(seen,['YE','SA']);assert.match(provider.innerHTML,/موني جرام/);
  assert.match(provider.innerHTML,/ويسترن يونيون/);
 }finally{globalThis.fetch=old;delete globalThis.window;delete globalThis.sessionStorage;}
});
