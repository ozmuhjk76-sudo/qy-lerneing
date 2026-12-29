import test from 'node:test';
import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/qy-program/handler.mjs';
import study from '../api/study-session.mjs';
const origin='https://qy-lerneing.vercel.app';
const checkId='10000000-0000-4000-8000-000000000000';
function harness(partner=false,wrong=false){
 const calls=[];
 const run=handler({base:'https://test.invalid',anon:'public',service:'server',call:async(url,o)=>{
  const path=new URL(url).pathname,b=JSON.parse(o.body||'{}');
  const user={id:partner?'alias':'student',email:'test@example.invalid',app_metadata:{qy_partner_only:partner}};
  if(path==='/auth/v1/user')return Response.json(user);
  if(path.endsWith('verify'))return Response.json({user:{id:wrong?'wrong':'student'}});
  if(path.endsWith('token'))return Response.json({user:{id:wrong?'wrong':user.id}});
  if(path.endsWith('qy_verify_program')){
   assert.equal(o.headers.apikey,'server');calls.push(b);
   if(b.p_action==='lookup')return Response.json({student:'student',email:'learner@example.invalid'});
   return Response.json({id:checkId});
  }
  return Response.json({});
 }});
 return {calls,go:(body,site=origin)=>run(new Request(origin,{method:'POST',headers:{origin:site,authorization:'Bearer fixture'},body:JSON.stringify(body)}))};
}
test('Application requires a matching mailbox and a student session',async()=>{
 for(const [partner,wrong,code] of [[false,false,200],[false,true,400],[true,false,403]]){
  const {go,calls}=harness(partner,wrong);
  assert.equal((await go({action:'apply',otp:'123456',student:'other'})).status,code);
  if(code===200)assert.deepEqual(calls,[{p_action:'apply',p_actor:'student',p_data:{}}]);else assert.equal(calls.length,0);
 }
});
test('Payout refuses incorrect partner confirmation and cross-origin requests',async()=>{
 const {go,calls}=harness(true,true);
 assert.equal((await go({action:'start',password:'test-only-password',amount:12})).status,400);
 assert.equal((await go({action:'finish',id:checkId,otp:'123456'})).status,400);
 assert.equal((await go({},'https://other.invalid')).status,403);
 assert.ok(calls.every(c=>c.p_action==='lookup'));
});
test('Payout verification excludes secrets, changed terms and spoofed actor',async()=>{
 const {go,calls}=harness(true);
 const details={amount:10,country:'YE',method:'kuraimi',beneficiary:'Test'};
 assert.equal((await go({action:'start',...details,password:'test-only-password'})).status,200);
 assert.equal((await go({action:'finish',id:checkId,otp:'123456',amount:500})).status,200);
 assert.deepEqual(calls[1],{p_action:'start',p_actor:'alias',p_data:details});
 assert.deepEqual(calls[3],{p_action:'finish',p_actor:'alias',p_data:{id:checkId}});
});
test('Trusted classroom rejects visitors without a device cookie and excludes manager sessions',async t=>{
 const original=globalThis.fetch;
 t.after(()=>globalThis.fetch=original);
 const res={setHeader(k,v){this[k]=v},status(n){this.code=n;return this},end(){},json(v){this.value=v}};
 const req={method:'POST',headers:{origin,'x-qy-study':'1'},body:{op:'restore'}};
 await study(req,res);assert.equal(res.code,401);
 req.headers.cookie='__Host-qy-study=test';
 let admin=true;
 globalThis.fetch=async url=>Response.json(url.includes('qy_admins')?(admin?[{}]:[]):{user:{id:'test'},refresh_token:'private',access_token:'short'});
 await study(req,res);assert.equal(res.code,401);
 admin=false;await study(req,res);assert.equal(res.code,200);assert.equal(res.value.refresh_token,undefined);
 assert.match(res['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);
 req.body.op='forget';await study(req,res);assert.match(res['Set-Cookie'],/Max-Age=0/);
});
