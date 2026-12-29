import {BASE,KEY,PRODUCTION} from './config.js';
const errors={invalid_credentials:'البريد الإلكتروني أو كلمة المرور غير صحيحة.',weak_password:'اختر كلمة مرور أقوى.',email_not_confirmed:'تحقّق من بريدك الإلكتروني أولاً.',user_already_exists:'البريد مسجّل بالفعل.',otp_expired:'انتهت صلاحية الرمز. اطلب أحدث رسالة.',over_request_rate_limit:'انتظر قليلاً قبل المحاولة مجدداً.',over_email_send_rate_limit:'انتظر قليلاً قبل طلب رسالة أخرى.',same_password:'اختر كلمة مرور تختلف عن السابقة.'};
export async function http(path,{method='GET',token,body,headers={},raw=false}={}){
 const blob=body instanceof Blob;let r;
 try{r=await fetch(BASE+path,{method,cache:'no-store',headers:{apikey:KEY,...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':blob?'image/jpeg':'application/json'}),...headers},...(body===undefined?{}:{body:blob?body:JSON.stringify(body)})});}
 catch{throw Error('تعذر الاتصال بالأكاديمية. تحقق من الإنترنت وأعد المحاولة.');}
 if(!r.ok){const d=await r.json().catch(()=>({}));const code=d.error_code||d.code||d.error;const detail=typeof d.error==='string'&&/[ء-ي]/.test(d.error)?d.error:'';const e=Error(errors[code]||detail||(r.status===401?'لم يتم التحقق من بيانات الدخول.':r.status===403?'حسابك لا يملك صلاحية تنفيذ الطلب.':'تعذر إتمام الطلب. أعد المحاولة.'));e.status=r.status;e.code=code;throw e;}
 if(raw)return r;const content=await r.text();return content?JSON.parse(content):null;
}
export const authPost=(path,body)=>http('/auth/v1/'+path,{method:'POST',body});
export const rest=(path,token,method='GET',body)=>http('/rest/v1/'+path,{method,token,body,headers:path.startsWith('rpc/')?{}:{Prefer:'return=representation'}});
export const filter=uid=>'?user_id=eq.'+encodeURIComponent(uid);
export const userInfo=token=>http('/auth/v1/user',{token});
// Only the signed-in account's own role is readable under the qy_admins policy.
export async function canManage(t,uid){
 if(!uid||!t)return false;
 try{
  const roles=await rest('qy_admins'+filter(uid)+'&select=user_id',t);
  return roles.length===1 && roles[0].user_id===uid;
 }catch{return false;}
}
export const signIn=(email,password)=>authPost('token?grant_type=password',{email:email.trim().toLowerCase(),password});
async function studyDevice(op,refresh_token){
 const r=await fetch('/api/study-session',{method:'POST',headers:{'Content-Type':'application/json','X-QY-Study':'1'},body:JSON.stringify({op,refresh_token})});
 if(!r.ok)throw Object.assign(Error('سجّل دخول الطالب للمتابعة.'),{status:r.status});
 if(op!=='forget')return r.json();
}
export async function trustDevice(){
 const s=stored('student');
 if(s?.study_device)return;
 if(!s?.refresh_token)throw Error('أعد الدخول بحساب الطالب.');
 const next=await studyDevice('remember',s.refresh_token);
 if(stored('student')?.access_token===s.access_token)save('student',next);
}
export async function restoreStudy(){
 if(has('student'))return;
 try{const s=await studyDevice('restore');if(!has('student'))save('student',s);}catch{}
}
const memory=new Map(),refresh=new Map();
function stored(role){if(memory.has(role))return memory.get(role);try{return JSON.parse(sessionStorage.getItem('qy:'+role)||'null');}catch{return null;}}
export const has=role=>Boolean(stored(role)?.access_token);
export function save(role,value){
 if(!value?.access_token||!stored(role)?.access_token)try{sessionStorage.removeItem('qy-team-'+role);}catch{}
 const s=value?.access_token?{study_device:role==='student'&&Boolean(value.study_device),access_token:value.access_token,refresh_token:value.refresh_token,expires_at:Number(value.expires_at)||Math.floor(Date.now()/1000)+Number(value.expires_in||3600)}:null;
 memory.set(role,s);try{if(s)sessionStorage.setItem('qy:'+role,JSON.stringify(s));else sessionStorage.removeItem('qy:'+role);}catch{}window.dispatchEvent(new Event('qy-session'));return s;
}
export async function token(role){
 const old=stored(role);if(!old){throw Object.assign(Error('سجّل الدخول للمتابعة.'),{status:401});}
 if(old.expires_at>Date.now()/1000+45)return old.access_token;
 if(!refresh.has(role))refresh.set(role,(old.study_device?studyDevice('restore'):authPost('token?grant_type=refresh_token',{refresh_token:old.refresh_token})).then(s=>{if(stored(role)?.access_token!==old.access_token)throw Object.assign(Error('تغيّرت الجلسة.'),{status:401});return save(role,s).access_token;}).catch(e=>{if([400,401,403].includes(e.status)&&stored(role)?.access_token===old.access_token){save(role,null);e.status=401;}throw e;}).finally(()=>refresh.delete(role)));
 return refresh.get(role);
}
export async function logout(role){
 try{sessionStorage.removeItem('qy-team-'+role);}catch{}
 if(role==='student'&&has('admin'))await logout('admin');
 if(role==='student'&&typeof location!=='undefined'&&location.origin===PRODUCTION)await studyDevice('forget').catch(()=>{});
 const old=stored(role);save(role,null);if(old)await http('/auth/v1/logout?scope=local',{method:'POST',token:old.access_token}).catch(()=>{});}
export async function member(uid,inviter,t){
 const q='qy_members'+filter(uid)+'&select=member_no,inviter_code';const found=await rest(q,t);if(found[0])return found[0];
 try{return (await rest('qy_members',t,'POST',{user_id:uid,inviter_code:/^qy[0-9]{4,12}$/.test(inviter||'')?inviter:null}))[0];}catch(e){if(e.status!==409)throw e;const existing=(await rest(q,t))[0];if(!existing)throw e;return existing;}
}
export async function checkJPEG(file){if(!file?.size||file.type!=='image/jpeg'||file.size>5242880)throw Error('اختر صورة JPG لا تتجاوز ٥ ميغابايت.');const sig=new Uint8Array(await file.slice(0,3).arrayBuffer());if(sig[0]!==255||sig[1]!==216||sig[2]!==255)throw Error('اختر صورة JPG صالحة.');}
export async function upload(bucket,uid,name,file,t){
 const path=bucket+'/'+encodeURIComponent(uid)+'/'+name;
 try{await http('/storage/v1/object/'+path,{method:'POST',token:t,body:file,headers:{'x-upsert':'false'}});}
 catch(e){if(e.status!==409&&!['Duplicate','409','ResourceAlreadyExists','KeyAlreadyExists'].includes(String(e.code)))throw e;await http('/storage/v1/object/authenticated/'+path,{token:t,raw:true});}
}
export async function submitRow(table,uid,values,t){try{await rest(table,t,'POST',{user_id:uid,...values});}catch(e){if(e.status!==409)throw e;const saved=await rest(table+filter(uid)+'&select=user_id',t);if(!saved.length)throw e;}}
export async function notify(t,event){const r=await fetch(PRODUCTION+'/api/registration-notify?event='+event,{method:'POST',headers:{Authorization:'Bearer '+t},cache:'no-store'});if(!r.ok)throw Error('تعذّر تأكيد إشعار الإدارة. طلبك محفوظ.');}
export const partnerCall=(action,body={},t)=>http('/functions/v1/qy-partner-auth',{method:'POST',token:t,body:{action,...body}});
