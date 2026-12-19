import { S3Client, GetObjectCommand, PutObjectCommand, HeadBucketCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';

const origins=new Set(['https://qy-lerneing.vercel.app','https://qy-learning-academy.lemonypiano2.chatgpt.site']);
const base='https://nuvxclpwresgywdjlulr.supabase.co';
const publicKey='sb_publishable_5HBF5JHH_FbG9uUdEsjHfQ_hIPQhZz9';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const formats=new Map([['pdf','application/pdf'],['mp4','video/mp4'],['webm','video/webm']]);
const maxBytes=512*1024*1024;

export default async function handler(req,res){
 const origin=req.headers.origin;
 res.setHeader('Vary','Origin');
 res.setHeader('Cache-Control','private, no-store');
 if(origin&&!origins.has(origin))return res.status(403).end();
 if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
 if(req.method==='OPTIONS')return res.status(204).end();
 const Bucket=process.env.R2_BUCKET_NAME?.trim();
 const endpoint=process.env.R2_ENDPOINT?.trim().replace(/\/+$/,'');
 if(!['qy-courses','qy-learning'].includes(Bucket)||!/^https:\/\/[a-f0-9]{32}(?:\.eu)?\.r2\.cloudflarestorage\.com$/.test(endpoint||''))
  return res.status(503).json({ready:false,code:'storage_config'});
 const s3=new S3Client({region:'auto',endpoint,forcePathStyle:true,maxAttempts:2,
   requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
   credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID?.trim(),secretAccessKey:process.env.R2_SECRET_ACCESS_KEY?.trim()}});
 try{
  if(req.method==='GET'){
   await s3.send(new HeadBucketCommand({Bucket}));
   return res.json({ready:true,store:Bucket==='qy-courses'?'courses':'learning'});
  }
  if(req.method!=='POST')return res.status(405).end();
  const authorization=req.headers.authorization;
  if(!/^Bearer [\w.-]+$/.test(authorization||''))return res.status(401).end();
  const headers={apikey:publicKey,authorization};
  const get=path=>fetch(base+path,{headers,redirect:'error',signal:AbortSignal.timeout(6000)});
  const session=await get('/auth/v1/user');
  if(!session.ok)return res.status(401).end();
  const user=await session.json();
  if(user.is_anonymous||!uuid.test(user.id)||user.app_metadata?.qy_partner_only)return res.status(403).end();
  const {action,id,extension,size,key}=req.body||{};
  if(!uuid.test(id)||!['read','upload','verify'].includes(action))return res.status(400).end();
  if(action==='read'){
   const r=await get('/rest/v1/qy_course_files?id=eq.'+id+'&storage_provider=eq.r2&select=object_key,lesson_id');
   if(!r.ok)return res.status(403).end();
   const [row]=await r.json();
   const parts=row?.object_key?.split('/')||[];
   const [file,ext]=parts[2]?.split('.')||[];
   if(parts.length!==3||parts[0]!=='courses'||parts[1]!==row.lesson_id||!uuid.test(file)||!formats.has(ext)||parts[2]!==file+'.'+ext)return res.status(404).end();
   const command=new GetObjectCommand({Bucket,Key:row.object_key,ResponseContentType:formats.get(ext),ResponseCacheControl:'private, no-store'});
   return res.json({url:await getSignedUrl(s3,command,{expiresIn:300})});
  }
  if(!formats.has(extension)||!Number.isSafeInteger(size)||size<1||size>maxBytes)return res.status(400).end();
  const admin=await get('/rest/v1/qy_admins?select=user_id&user_id=eq.'+user.id);
  if(!admin.ok||!(await admin.json()).length)return res.status(403).end();
  const lesson=await get('/rest/v1/qy_course_lessons?select=id&id=eq.'+id);
  if(!lesson.ok||!(await lesson.json()).length)return res.status(404).end();
  if(action==='upload'){
   const Key='courses/'+id+'/'+randomUUID()+'.'+extension;
   const command=new PutObjectCommand({Bucket,Key,ContentType:formats.get(extension),ContentLength:size});
   const url=await getSignedUrl(s3,command,{expiresIn:300,signableHeaders:new Set(['content-type','content-length'])});
   return res.json({key:Key,url});
  }
  const file=String(key).split('/')[2]?.split('.')[0];
  if(!uuid.test(file)||key!=='courses/'+id+'/'+file+'.'+extension)return res.status(400).end();
  const info=await s3.send(new HeadObjectCommand({Bucket,Key:key}));
  if(info.ContentLength!==size||info.ContentType!==formats.get(extension))return res.status(409).end();
  return res.json({verified:true});
 }catch(error){
  return res.status(503).json({ready:false,code:error?.$metadata?.httpStatusCode===403?'storage_denied':'storage_unavailable'});
 }finally{s3.destroy();}
}
