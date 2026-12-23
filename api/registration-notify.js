const allowedOrigins = new Set(['https://qy-lerneing.vercel.app','https://qy-learning-academy.lemonypiano2.chatgpt.site']);
module.exports=async function(req,res){
const origin=req.headers.origin;
res.setHeader('Vary','Origin');
if(origin){
  if(!allowedOrigins.has(origin))return res.status(403).json({ok:false});
  res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
}
if(req.method==='OPTIONS')return res.status(204).end();
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST')return res.status(405).json({ok:false});
const token=process.env.TELEGRAM_BOT_TOKEN,chat=process.env.TELEGRAM_CHAT_ID;
if(!token||!chat)return res.status(503).json({ok:false,code:'missing_config'});
const authorization=req.headers.authorization;
if(!authorization?.startsWith('Bearer '))return res.status(401).json({ok:false});
const base='https://nuvxclpwresgywdjlulr.supabase.co',headers={apikey:'sb_publishable_5HBF5JHH_FbG9uUdEsjHfQ_hIPQhZz9',Authorization:authorization,'Content-Type':'application/json'};
try{
const auth=await fetch(base+'/auth/v1/user',{headers});if(!auth.ok)return res.status(401).json({ok:false});
const u=await auth.json();
if(u.app_metadata?.qy_partner_only)return res.status(403).json({ok:false});
if(req.query.event==='documents'){
const person=req.body?.person;
if(person!==undefined&&!(typeof person==='string'&&/^[0-9a-f-]{36}$/.test(person)))return res.status(400).json({ok:false});
async function rpc(op,d={}){
 const r=await fetch(base+'/rest/v1/rpc/qy_documents',{headers,method:'POST',body:JSON.stringify({op,d:{...d,person}})});
 if(!r.ok)throw Error('queue');
 return r.json();
}
const labels={school:'شهادة الثانوية العامة',certificate:'شهادة المدرّس أو المدرّب',cv:'السيرة الذاتية'};
const types={jpg:'image/jpeg',png:'image/png',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
let sent=0;
for(let i=0;i<7;i++){
 const item=await rpc('claim');
 if(!item.ticket)break;
 const {path,kind,code}=item;
 if(!Object.hasOwn(labels,kind)||!/^qy\d{4,12}$/.test(code)||!(/^[a-f0-9-]{36}\/(school|cv|certificate)\/[a-f0-9-]{36}\.(pdf|jpg|png|docx)$/.test(path))||path.split('/')[0]!== (person||u.id)||path.split('/')[1]!==kind)throw Error('attachment');
 const ext=path.split('.').pop();
 const download=await fetch(base+'/storage/v1/object/authenticated/qy-qualifications/'+path,{headers,redirect:'error'});
 if(!download.ok||Number(download.headers.get('content-length'))>5242880)throw Error('download');
 const bytes=new Uint8Array(await download.arrayBuffer());
 const valid={jpg:bytes[0]===255&&bytes[1]===216&&bytes[2]===255,png:bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71,pdf:String.fromCharCode(...bytes.slice(0,5))==='%PDF-',docx:kind==='cv'&&bytes[0]===80&&bytes[1]===75};
 if(bytes.length>5242880||!valid[ext])throw Error('format');
 const data=new FormData();
 data.set('chat_id',chat);data.set('protect_content','true');
 data.set('caption',`QY LERNEING · ${code}\n${labels[kind]}`);
 data.set('document',new Blob([bytes],{type:types[ext]}),`${code}-${kind}-${path.split('/')[2].slice(0,8)}.${ext}`);
 const response=await fetch('https://api.telegram.org/bot'+token+'/sendDocument',{method:'POST',body:data,signal:AbortSignal.timeout(19000)});
 if(!response.ok||!(await response.json()).ok)throw Error('telegram');
 await rpc('delivered',{ticket:item.ticket});sent++;
}
const rows=await Promise.all(['school','faculty'].map(mode=>rpc('get',{mode})));
if(rows.flat().some(x=>!x.sent))return res.status(503).json({ok:false,code:'pending'});
return res.json({ok:true,sent});
}
const event=req.query.event==='identity'?'identity':'registration',filter='?user_id=eq.'+encodeURIComponent(u.id);
async function rows(table,extra=''){const r=await fetch(base+'/rest/v1/'+table+filter+extra,{headers});if(!r.ok)throw Error('database');return r.json();}
const members=await rows('qy_members');if(!members.length)return res.status(409).json({ok:false});
if(event==='identity'&&!(await rows('qy_identity_requests','&select=status')).length)return res.status(409).json({ok:false});
if((await rows('qy_notification_delivery','&event=eq.'+event)).length)return res.json({ok:true,duplicate:true});
const m=members[0],d=u.user_metadata||{},clean=v=>String(v||'غير محدد').replace(/[\r\n]/g,' ').slice(0,150);
const message=['QY LERNEING',event==='identity'?'تم تقديم وثائق الهوية للمراجعة':'عضوية جديدة','العضوية: qy'+String(m.member_no).padStart(4,'0'),'الاسم العربي: '+clean(d.name_ar),'الاسم الإنجليزي: '+clean(d.name_en),'الجنسية: '+clean(d.nationality),'الإقامة: '+clean(d.country),'مرجع: '+u.id,'مراجعة الإدارة (يتطلب تسجيل دخول): https://supabase.com/dashboard/project/nuvxclpwresgywdjlulr/editor'].join('\n');
const response=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:message,link_preview_options:{is_disabled:true}})});
const telegram=await response.json();if(!response.ok||!telegram.ok)return res.status(502).json({ok:false,code:'telegram_'+(telegram.error_code||response.status)});
const saved=await fetch(base+'/rest/v1/qy_notification_delivery',{method:'POST',headers,body:JSON.stringify({user_id:u.id,event})});
return res.json({ok:true,recorded:saved.ok||saved.status===409});
}catch{return res.status(502).json({ok:false,code:'delivery_error'});}
};
