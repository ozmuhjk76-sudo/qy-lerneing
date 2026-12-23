import {token,userInfo,http,rest,has} from '../../scripts/service.js';
import {field,esc,opts,ic,kicker,feedback} from '../../scripts/ui.js';
async function api(op,d={},role='student'){
 return rest('rpc/qy_campus',await token(role),'POST',{op,d});
}
const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',mp4:'video/mp4'};
const accept='.jpg,.jpeg,.png,.pdf,.docx,.xlsx,.mp4';
const attachment=(required=false,fee=false)=>field(fee?'سند رسوم التدريس · JPG أو PNG أو PDF':'ملف حتى ٢٥ ميغابايت · صورة، PDF، Word، Excel أو MP4','attachment','file',`accept="${fee?'.jpg,.jpeg,.png,.pdf':accept}" ${required?'required':''}`);
async function validateFile(file,slot){
 if(!file?.size)return null;
 if(file.size>26214400)throw Error('حجم الملف يتجاوز ٢٥ ميغابايت.');
 const ext=file.name.split('.').pop().toLowerCase().replace(/^jpeg$/,'jpg');
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const ok={jpg:b[0]===255&&b[1]===216&&b[2]===255,png:b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71,pdf:String.fromCharCode(...b.slice(0,5))==='%PDF-',docx:b[0]===80&&b[1]===75,xlsx:b[0]===80&&b[1]===75,mp4:String.fromCharCode(...b.slice(4,8))==='ftyp'};
 if(!Object.hasOwn(ok,ext)||!ok[ext]||(['fee','school','certificate','cv'].includes(slot)&&!['jpg','png','pdf'].includes(ext)&&!(slot==='cv'&&ext==='docx')))throw Error('تحقّق من نوع الملف وامتداده قبل الرفع.');
 return ext;
}
async function uploadCampus(file,slot,role){
 const ext=await validateFile(file,slot);if(!ext)return null;
 const bucket=['cv','certificate','school'].includes(slot)?'qy-qualifications':'qy-campus';
 const t=await token(role),user=await userInfo(t),path=user.id+'/'+slot+'/'+crypto.randomUUID()+'.'+ext;
 await http('/storage/v1/object/'+bucket+'/'+path,{method:'POST',token:t,body:file,headers:{'Content-Type':types[ext],'x-upsert':'false'}});
 return path;
}
const doc=(file,label='تنزيل المرفق',bucket='qy-campus')=>!file?'':`<button type="button" class="btn outline small" data-asset="${esc(bucket+'/'+file)}">${esc(label)} · <bdi>${esc(file.split('.').at(-1).toUpperCase())}</bdi></button>`;
function connectDocs(root,role){
 for(const b of root.querySelectorAll('[data-asset]'))b.onclick=async()=>{
  b.disabled=true;
  try{
   const r=await http('/storage/v1/object/authenticated/'+b.dataset.asset,{token:await token(role),raw:true});
   const blob=await r.blob(),a=document.createElement('a'),url=URL.createObjectURL(blob);
   a.href=url;a.download='QY-'+b.dataset.asset.split('/').pop();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch{alert('تعذر تحميل الملف. تحقق من اتصالك وصلاحية الوصول.');}finally{b.disabled=false;}
 };
}
const fmt=value=>new Date(value).toLocaleString('ar-YE',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Aden'});
const inputTime=value=>new Date(new Date(value).getTime()+10800000).toISOString().slice(0,16);
const when=s=>new Date(s+':00+03:00').toISOString();
const select=(name,title,choices,chosen)=>`<label class="field">${esc(title)}<select required name="${name}">${opts(choices,chosen)}</select></label>`;
const area=(label='التفاصيل',required=true,max=3000)=>`<label class="field">${label}<textarea name="body" rows="4" minlength="2" maxlength="${max}" ${required?'required':''}></textarea></label>`;
const submit=label=>`<button type="submit" class="btn primary">${label}</button>${feedback}`;
const frame=(title,sub,inner,admin=false)=>`<div class="container page campus"><div class="row"><a class="inline" href="${admin?'/admin/':'/#student'}">${admin?'لوحة الإدارة':'حسابي'}</a><button class="btn outline small" data-refresh>تحديث</button></div><div class="camp-head"><div>${kicker('QY LERNEING')}<h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${ic('book',42)}</div>${inner}</div>`;
function fill(el,html,role){
 el.innerHTML=html;
 const b=el.querySelector('[data-refresh]');if(b)b.onclick=()=>window.dispatchEvent(new Event('qy-render'));
 connectDocs(el,role);
}
function datesLoop(){
 let last='',time=0;
 async function ping(){
  if(document.hidden||!has('student')||location.pathname.startsWith('/admin')||location.pathname.startsWith('/partner'))return;
  if((Date.now()-time<30000&&last===location.hash))return;
  last=location.hash;time=Date.now();
  try{
   const r=await api('visit');
   const a=document.querySelector('[data-teacher-link]');
   if(a&&r.nominated)a.textContent='لديك دعوة تدريس · أكمل الطلب';
  }catch{}
 }
 setInterval(ping,60000);document.addEventListener('visibilitychange',ping);
 window.addEventListener('hashchange',ping);window.addEventListener('qy-session',()=>{last='';time=0;ping();});ping();
}
export {validateFile,api,attachment,uploadCampus,doc,connectDocs,fmt,inputTime,when,select,area,submit,frame,fill,datesLoop};
