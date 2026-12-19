import test from 'node:test';
import assert from 'node:assert/strict';
import {createLessonFileHandler} from '../api/lesson-file.mjs';
const id='12345678-abcd-abcd-abcd-123456789abc';
const env={SUPABASE_URL:'https://project.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-public-key',
 R2_ACCESS_KEY_ID:'dummy',R2_SECRET_ACCESS_KEY:'dummy',R2_BUCKET_NAME:'qy-courses',
 R2_ENDPOINT:'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com'};
const row={id,storage_provider:'r2',object_key:'courses/real/path.mp4',file_type:'video/mp4'};
async function run({body={id},method='POST',auth='Bearer fixture',user=200,rows=[row],metadata=200,config=env}={}) {
 const calls=[], signArgs=[], headers={};let status, data;
 const handle=createLessonFileHandler({env:config,fetchImpl:async(url,opt)=>{
  calls.push([url,opt]);return calls.length===1?
   {ok:user===200,status:user,json:async()=>({id})}:
   {ok:metadata===200,status:metadata,json:async()=>rows};
 },sign:async(...args)=>{signArgs.push(args);return 'https://signed.invalid/result';}});
 await handle({method,headers:{authorization:auth},body},{
  setHeader:(k,v)=>{headers[k]=v},status:(s)=>{status=s;return {json:(d)=>{data=d}}}
 });
 return {status,data,headers,calls,signArgs};
}
test('uses Auth and caller-token RLS; uses exact DB key, short private GET, ignores supplied key', async()=>{
 const x=await run({body:{id,object_key:'courses/other.mp4'}});
 assert.equal(x.status,200);
 assert.equal(x.headers['Cache-Control'],'private, no-store');
 assert.equal(x.calls[0][0],env.SUPABASE_URL+'/auth/v1/user');
 for (const [,req] of x.calls) assert.deepEqual(req.headers,{authorization:'Bearer fixture',apikey:env.SUPABASE_PUBLISHABLE_KEY});
 const query=new URL(x.calls[1][0]);assert.equal(query.searchParams.get('id'),'eq.'+id);
 assert.equal(query.searchParams.get('storage_provider'),'eq.r2');
 assert.equal(x.signArgs[0][1].input.Key,row.object_key);
 assert.equal(x.signArgs[0][1].input.ResponseContentDisposition,'inline');
 assert.equal(x.signArgs[0][2].expiresIn,300);
});
test('non-media becomes an attachment',async()=>{
 const x=await run({rows:[{...row,file_type:'text/html'}]});
 assert.equal(x.signArgs[0][1].input.ResponseContentDisposition,'attachment');
 assert.equal(x.signArgs[0][1].input.ResponseContentType,'application/octet-stream');
});
test('rejects anonymous, expired, non-POST, and invalid IDs without issuing any signatures',async()=>{
 for(const [opts,status,n] of [[{auth:''},401,0],[{user:401},401,1],[{method:'GET'},405,0],[{body:{id:"bad"}},400,0]]){
  const x=await run(opts);assert.equal(x.status,status);assert.equal(x.calls.length,n);assert.equal(x.signArgs.length,0);
 }
});
test('fails closed for metadata unavailable, row hidden by RLS, wrong provider, ID mismatch, or unsafe key',async()=>{
 for(const [opts,status] of [[{metadata:500},503],[{rows:[]},404],[{rows:[{...row,storage_provider:'supabase'}]},404],[{rows:[{...row,id:'wrong'}]},404],[{rows:[{...row,object_key:'courses/../private'}]},404],[{config:{...env,R2_ENDPOINT:'https://untrusted.invalid'}},503]]){
  const x=await run(opts);assert.equal(x.status,status);assert.equal(x.signArgs.length,0);
 }
});
