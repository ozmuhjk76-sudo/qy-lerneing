import assert from 'node:assert/strict';
import {makeHandler} from '../supabase/functions/qy-partner-auth/partner-handler.mjs';
import {findTracks,tracks,localPrice,countries} from '../scripts/data.js';
import {checkJPEG} from '../scripts/service.js';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const notify=require('../api/registration-notify.js');
const site='https://qy-learning-academy.lemonypiano2.chatgpt.site',old='https://qy-lerneing.vercel.app';
assert.equal(tracks.length,6);assert.equal(tracks.flatMap(t=>t.topics).length,48);
assert.deepEqual(findTracks('هندسه الاوامر').map(t=>t.id),['AI']);assert.deepEqual(findTracks('إدارة المشاريع').map(t=>t.id),['BA']);
assert.deepEqual(findTracks('غير موجود'),[]);assert.notEqual(localPrice(countries[0]),localPrice(countries[1]));
await checkJPEG(new Blob([new Uint8Array([255,216,255,224])],{type:'image/jpeg'}));await assert.rejects(()=>checkJPEG(new Blob(['invalid'],{type:'image/jpeg'})));
const base={'qy_members':[{user_id:'student-1',member_no:7},{user_id:'invitee',member_no:12,inviter_code:'qy0007'}],'qy_course_requests':[{user_id:'student-1',status:'approved'}],'qy_partner_credentials':[]};
let creating=0;
class Query{
  constructor(name){this.name=name;this.filters=[];this.fields='*';}
  select(fields){this.fields=fields;return this;}
  eq(key,val){this.filters.push([key,val]);return this;}
  order(){return this;}
  rows(){return base[this.name].filter(row=>this.filters.every(([k,v])=>row[k]===v)).map(row=>Object.fromEntries(this.fields.split(',').map(k=>[k,row[k]])));}
  async maybeSingle(){return {data:this.rows()[0]||null,error:null};}
  async range(s,e){const r=this.rows();return {data:r.slice(s,e+1),count:r.length,error:null};}
  async insert(record){base[this.name].push(record);return {error:null};}
}
const clients={admin:{from:name=>new Query(name),auth:{getUser:async token=>({data:{user:token==='student-token'?{id:'student-1'}:token==='partner-token'?{id:'partner-1',app_metadata:{qy_partner_only:true}}:null}}),admin:{createUser:async()=>{creating++;return {data:{user:{id:'partner-1'}}};},deleteUser:async()=>{}}}},client:{auth:{verifyOtp:async ({token})=>({data:{user:token==='12345678'?{id:'student-1'}:null}}),signInWithPassword:async({password})=>password==='sample partner password'?{data:{user:{id:'partner-1',app_metadata:{qy_partner_only:true}},session:{access_token:'partner-token',refresh_token:'refresh-example',expires_in:3600}}}:{error:'invalid'}}}};
const fakeTicket='ee86babc-458a-4494-98ab-7d656f4bb5d9';
clients.admin.rpc=async(name,args)=>{
  if(name==='qy_paid_partner')return {data:base.qy_course_requests[0].status==='approved'};
  if(name==='qy_branch_invite')return {data:args.p_ticket===fakeTicket?{member:'qy0007',side:'right'}:null};
  if(name==='qy_renew_branch')return {data:args.p_owner==='student-1'&&args.p_ticket===fakeTicket};
  if(name==='qy_network_admin')return {data:null};
  if(name==='qy_network_office')return {data:args.p_owner==='student-1'&&args.p_focus===null?{level:0,earned:0}:null};
  throw Error('unexpected RPC');
};
const handle=makeHandler(()=>clients);
async function call(action,body={},token){
  const res=await handle(new Request('https://sample.invalid',{method:'POST',headers:{Origin:site,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...body})}));return [res.status,await res.json()];
}
for(const origin of [site,old]){const r=await handle(new Request('https://sample.invalid',{method:'OPTIONS',headers:{Origin:origin}}));assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);}
assert.equal((await call('eligibility',{},'student-token'))[1].activated,false);
assert.equal((await call('office',{}))[0],401);
base.qy_course_requests[0].status='pending';
const activation={email:'learner@example.invalid',otp:'١٢٣٤٥٦٧٨',password:'sample partner password'};
assert.equal((await call('eligibility',{},'student-token'))[1].eligible,false);assert.equal(creating,0);
assert.equal((await call('activate',activation))[0],403);assert.equal(creating,0);
base.qy_course_requests[0].status='approved';
assert.equal((await call('activate',activation))[1].member,'qy0007');assert.equal(creating,1);
assert.equal((await call('activate',activation))[0],409);assert.equal(creating,1);
assert.equal((await call('eligibility',{},'student-token'))[1].activated,true);
const signed=await call('login',{member:'qy0007',password:'sample partner password'});assert.equal(signed[0],200);
const office=await call('office',{},signed[1].session.access_token);
assert.equal(office[1].total,1);assert.deepEqual(office[1].team,['qy0012']);
assert.equal(office[1].network.earned,0);
assert.equal((await call('office',{focus:'qy123456'},'partner-token'))[0],404);
assert.equal((await call('office',{},'student-token'))[0],403);
assert.equal((await call('invite',{ticket:fakeTicket}))[1].side,'right');
assert.equal((await call('invite',{ticket:'invalid'}))[0],404);
assert.equal((await call('renew',{ticket:fakeTicket},'student-token'))[0],403);
assert.equal((await call('renew',{ticket:fakeTicket},'partner-token'))[0],200);
assert.equal((await call('admin_network',{},'partner-token'))[0],403);
assert.equal((await call('admin_network',{},'student-token'))[0],403);
base.qy_course_requests[0].status='rejected';assert.equal((await call('office',{},'partner-token'))[0],403);
const res={headers:{},state:200,setHeader(k,v){this.headers[k]=v;},status(n){this.state=n;return this;},end(){return this;},json(){return this;}};
await notify({method:'OPTIONS',headers:{origin:site}},res);assert.equal(res.state,204);assert.equal(res.headers['Access-Control-Allow-Origin'],site);
console.log('Passed: curriculum and search, regional pricing, upload validation, two origins, payment-gated activation, repeat activation, independent login, direct team and notification preflight.');


const {authPost,signIn,upload,submitRow,member:loadMember}=await import('../scripts/service.js');
const calls=[];
const originalFetch=globalThis.fetch;
try{
 globalThis.fetch=async (url,init={})=>{
  const path=new URL(url).pathname;
  const value=init.body instanceof Blob?init.body:JSON.parse(init.body||'{}');
  calls.push(path);
  const ok=data=>Response.json(data);
  if(path==='/auth/v1/signup'){
   assert.equal(value.data.qy_invite,fakeTicket);
   return ok({user:{id:'new-student'}});
  }
  if(path==='/auth/v1/token'){
   assert.equal(value.email,'qa@example.invalid');
   return ok({access_token:'student-token'});
  }
  assert.equal(init.headers.Authorization,'Bearer student-token');
  if(path==='/rest/v1/qy_members')return ok(init.method==='GET'?[]:[{member_no:11}]);
  if(path.startsWith('/storage/v1/object/')){
   assert.equal(init.headers['x-upsert'],'false');
   assert.equal(value.type,'image/jpeg');
   return ok({saved:true});
  }
  if(path==='/rest/v1/qy_identity_requests'||path==='/rest/v1/qy_course_requests'){
   assert.equal(value.user_id,'new-student');
   assert.equal(value.status,undefined);
   return ok([value]);
  }
  throw Error('Unexpected fixture request');
 };
 const account=await authPost('signup',{email:'qa@example.invalid',data:{qy_invite:fakeTicket}});
 const uid=account.user.id,{access_token:t}=await signIn(' QA@example.invalid ','fixture only');
 const card=await loadMember(uid,'qy0007',t);
 assert.equal(card.member_no,11);
 const file=new Blob([new Uint8Array([255,216,255,224])],{type:'image/jpeg'});
 for(const name of ['id.jpg','selfie.jpg'])await upload('qy-identity',uid,name,file,t);
 await submitRow('qy_identity_requests',uid,{id_type:'passport',id_number:'QA-only'},t);
 await upload('qy-receipts',uid,'receipt.jpg',file,t);
 await submitRow('qy_course_requests',uid,{course:'اختبار',specialty:'AI',payment_method:'bank',payment_provider:'QA'},t);
 assert.equal(calls.filter(path=>path.startsWith('/storage/')).length,3);
 console.log('Registration, sign-in, membership, private documents and course request passed with mocked transport.');
}finally{globalThis.fetch=originalFetch;}
