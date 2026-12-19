import {randomUUID} from 'node:crypto';
import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';

const env=process.env;
async function check(name,fn){
 try{console.log('QY-QA '+name+' '+(await fn()?'PASS':'FAIL'));}
 catch{console.log('QY-QA '+name+' ERROR');}
}
async function telegram(method,body){
 const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)
 });
 return r.ok&&(await r.json()).ok;
}
async function storage(){
 const client=new S3Client({region:'auto',endpoint:env.R2_ENDPOINT.trim(),forcePathStyle:true,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',credentials:{accessKeyId:env.R2_ACCESS_KEY_ID.trim(),secretAccessKey:env.R2_SECRET_ACCESS_KEY.trim()}});
 const file={Bucket:env.R2_BUCKET_NAME.trim(),Key:'qa/'+randomUUID()+'.pdf'};
 const origin='https://qy-lerneing.vercel.app';
 const type='application/pdf';
 const data=Buffer.from('%PDF-1.4\n%QY temporary storage verification\n%%EOF');
 let created=false;
 try{
  const put=await getSignedUrl(client,new PutObjectCommand({...file,ContentType:type,ContentLength:data.length}),{expiresIn:300,signableHeaders:new Set(['content-type','content-length'])});
  await check('R2_CORS',async()=>{
   const r=await fetch(put,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'content-type'}});
   return r.ok&&r.headers.get('access-control-allow-origin')===origin;
  });
  const upload=await fetch(put,{method:'PUT',headers:{'Content-Type':type,Origin:origin},body:data});
  created=upload.ok;
  if(!created)return false;
  const get=await getSignedUrl(client,new GetObjectCommand({...file,ResponseContentType:type,ResponseCacheControl:'private, no-store'}),{expiresIn:300});
  const link=new URL(get);
  const unsigned=await fetch(link.origin+link.pathname,{redirect:'manual'});
  console.log('QY-QA UNSIGNED_STATUS '+unsigned.status);
  await check('R2_PRIVATE',async()=>[400,401,403,404].includes(unsigned.status)&&!(await unsigned.text()).includes('QY temporary storage verification'));
  await check('R2_RANGE',async()=>{
   const r=await fetch(get,{headers:{Range:'bytes=0-3'}});
   return r.status===206&&(await r.text())==='%PDF';
  });
  const response=await fetch(get);
  return response.ok&&Buffer.from(await response.arrayBuffer()).equals(data);
 }finally{
  if(created)await check('R2_CLEANUP',async()=>{await client.send(new DeleteObjectCommand(file));return true;});
  client.destroy();
 }
}
if(env.VERCEL_ENV==='production'){
 await check('TELEGRAM_BOT',()=>telegram('getMe',{}));
 await check('TELEGRAM_CHAT',()=>telegram('getChat',{chat_id:env.TELEGRAM_CHAT_ID}));
 await check('PRIVATE_LESSON',storage);
 const {BASE,KEY}=await import('../scripts/config.js');
 const headers={apikey:KEY,'Content-Type':'application/json'};
 await check('CATALOG',async()=>{
  const r=await fetch(BASE+'/rest/v1/rpc/qy_published_catalog',{method:'POST',headers,body:'{}'});
  return r.ok&&Array.isArray(await r.json());
 });
 await check('ANON_WALLET_DENIED',async()=>[401,403].includes((await fetch(BASE+'/rest/v1/rpc/qy_finance',{method:'POST',headers,body:JSON.stringify({operation:'wallet'})})).status));
 await check('ANON_OFFICE_DENIED',async()=>401===(await fetch(BASE+'/functions/v1/qy-partner-auth',{method:'POST',headers,body:JSON.stringify({action:'office'})})).status);
}
