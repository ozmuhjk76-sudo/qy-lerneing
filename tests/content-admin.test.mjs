import assert from 'node:assert/strict';
import {contentPayload,identifyUpload,publishCourse} from '../scripts/content-admin.js';
const d=v=>new Map(Object.entries(v));
const p='88ab8459-3b1a-44b2-aba0-33ed72d22ec1';
assert.deepEqual(contentPayload('course',d({title:' الدورة ',specialty:'AI',is_published:'true'})),{title:'الدورة',specialty:'AI',description:'',price_usd:100,is_published:false});
assert.deepEqual(contentPayload('course',d({title:'بديل',specialty:'BA',description:'د'}),{id:p}),{description:'د',price_usd:100});
assert.deepEqual(contentPayload('section',d({title:'قسم',sort_order:'5'}),{parent:p}),{title:'قسم',sort_order:5,course_id:p});
assert.deepEqual(contentPayload('lesson',d({title:'درس',duration_seconds:'42'}),{id:p,parent:p}),{title:'درس',description:'',sort_order:0,duration_seconds:42});
assert.throws(()=>contentPayload('lesson',d({title:'د',duration_seconds:'-1'}),{parent:p}));
assert.throws(()=>contentPayload('section',d({title:'د'}),{parent:'bad'}));
assert.throws(()=>contentPayload('course',d({title:'د',specialty:'fake'})));
const mock=(type,b,size=b.length)=>({type,size,slice:()=>new Blob([Uint8Array.from(b)])});
assert.deepEqual(await identifyUpload(mock('application/pdf',[37,80,68,70,45])),['pdf','pdf']);
assert.deepEqual(await identifyUpload(mock('video/mp4',[0,0,0,0,102,116,121,112])),['video','mp4']);
await assert.rejects(()=>identifyUpload(mock('application/pdf',[60,104,116,109,108])));
await assert.rejects(()=>identifyUpload(mock('application/pdf',[37,80,68,70,45],6*1024*1024+1)));
console.log('11 admin assertions passed');

const candidate={id:p,title:'هندسة الأوامر',specialty:'AI',is_published:false};
let call=0;
const ready=[{qy_course_sections:[{qy_course_lessons:[{qy_course_files:[{id:'file'}]}]}]}];
await publishCourse(async (path,t,method,body)=>{
 assert.equal(t,'admin fixture');call++;
 if(call===1){assert.match(path,/qy_course_files/);return ready;}
 assert.equal(method,'PATCH');assert.deepEqual(body,{is_published:true});return [{is_published:true}];
},'admin fixture',candidate);
assert.equal(call,2);
await assert.rejects(()=>publishCourse(()=>assert.fail('must not query'),'admin fixture',{...candidate,specialty:'invalid'}));
await assert.rejects(()=>publishCourse(()=>[{}],'admin fixture',candidate));
await assert.rejects(()=>publishCourse((_p,_t,m)=>m?[]:ready,'admin fixture',candidate));
console.log('5 publication checks passed');

assert.equal(contentPayload('course',d({price:'74.50'}),{id:p}).price_usd,74.5);
assert.throws(()=>contentPayload('course',d({price:'0'}),{id:p}));
assert.deepEqual(await identifyUpload(mock('video/mp4',[0,0,0,0,102,116,121,112],100*1024*1024),true),['video','mp4']);
await assert.rejects(()=>identifyUpload(mock('video/mp4',[0,0,0,0,102,116,121,112],513*1024*1024),true));
