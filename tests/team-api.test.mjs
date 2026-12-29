import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../api/team.mjs',import.meta.url),'utf8');
async function request(body,env={},opts={}){
 const calls=[];
 const fetch=async (url,options)=>{
  calls.push([url,options]);
  const data=url.endsWith('qy_published_catalog')?[{title:'عنوان',price_usd:100}]:url.endsWith('qy_staff_inbox')?!opts.quota:{result:{response:'إجابة اختبار'}};
  return {ok:true,json:async()=>data};
 };
 const handler=new Function('fetch','process','AbortSignal',source.replace('export default ','')+';return handler;')(fetch,{env},{timeout:()=>undefined});
 const res={code:200,status(code){this.code=code;return this},json(data){this.data=data},setHeader(){},end(){}};
 await handler({headers:opts.headers||{},method:opts.method||'POST',body},res);
 return {calls,...res};
}
const config={QY_CF_ACCOUNT_ID:'a'.repeat(32),QY_CF_AI_TOKEN:'unit-fixture'};
const host={agent:'host',message:'رسوم الدورة hello@example.test'};
test('Public status never invokes a model',async()=>{
 const r=await request(null,config,{method:'GET'});
 assert.equal(r.calls.length,0);assert.equal(r.data.model,'unverified');
});
test('Rejects foreign origins, private staff and coach requests before any RPC',async()=>{
 for(const agent of ['dev','guard','coach']){
  const r=await request({agent,inspect:true});
  assert.equal(r.code,403);assert.equal(r.calls.length,0);
 }
 assert.equal((await request(host,config,{headers:{origin:'https://example.test'}})).code,403);
});
test('Real tools do not depend on a configured model',async()=>{
 const r=await request({...host,inspect:true});assert.equal(r.data.data.catalog[0][1],100);
 assert.equal((await request(host,{})).code,503);
 assert.equal((await request(host,{QY_CF_ACCOUNT_ID:'bad',QY_AI_KEY:'unused'})).code,503);
});
test('Budget check runs before external inference',async()=>{
 const r=await request(host,config,{quota:true});assert.equal(r.code,429);assert.equal(r.calls.length,2);
});
test('Server selects Workers AI, excludes the bearer and masks contact details',async()=>{
 const r=await request(host,config,{headers:{authorization:'Bearer test-session'}});
 const [url,init]=r.calls.at(-1);
 assert.ok(url.startsWith('https://api.cloudflare.com/'));assert.equal(init.headers.authorization,'Bearer unit-fixture');
 assert.ok(!init.body.includes('hello@example.test')&&!init.body.includes('test-session'));
 assert.equal(r.data.answer,'إجابة اختبار');
});
test('Meeting requests require the manager even when asking reception',async()=>{
 const r=await request({...host,meeting:'room',inspect:true},config);
 assert.equal(r.code,403);assert.equal(r.calls.length,0);
 const q=await request({...host,meeting:'room',inspect:true},config,{headers:{authorization:'Bearer fixture'}});
 assert.equal(q.calls.length,1);assert.ok(q.calls[0][0].endsWith('qy_meeting'));
 assert.deepEqual(JSON.parse(q.calls[0][1].body),{op:'context',d:{id:'room'}});
});
