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
const u=await auth.json(),event=req.query.event==='identity'?'identity':'registration',filter='?user_id=eq.'+encodeURIComponent(u.id);
async function rows(table,extra=''){const r=await fetch(base+'/rest/v1/'+table+filter+extra,{headers});if(!r.ok)throw Error('database');return r.json();}
const members=await rows('qy_members');if(!members.length)return res.status(409).json({ok:false});
if(event==='identity'&&!(await rows('qy_identity_requests','&select=status')).length)return res.status(409).json({ok:false});
if((await rows('qy_notification_delivery','&event=eq.'+event)).length)return res.json({ok:true,duplicate:true});
const m=members[0],d=u.user_metadata||{},clean=v=>String(v||'غير محدد').replace(/[\r\n]/g,' ').slice(0,150);
const message=['QY LERNEING',event==='identity'?'تم تقديم وثائق الهوية للمراجعة':'عضوية جديدة','العضوية: QY-'+String(m.member_no).padStart(6,'0'),'الاسم العربي: '+clean(d.name_ar),'الاسم الإنجليزي: '+clean(d.name_en),'الجنسية: '+clean(d.nationality),'الإقامة: '+clean(d.country),'مرجع: '+u.id,'مراجعة الإدارة (يتطلب تسجيل دخول): https://supabase.com/dashboard/project/nuvxclpwresgywdjlulr/editor'].join('\n');
const response=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:message,link_preview_options:{is_disabled:true}})});
const telegram=await response.json();if(!response.ok||!telegram.ok)return res.status(502).json({ok:false,code:'telegram_'+(telegram.error_code||response.status)});
const saved=await fetch(base+'/rest/v1/qy_notification_delivery',{method:'POST',headers,body:JSON.stringify({user_id:u.id,event})});
return res.json({ok:true,recorded:saved.ok||saved.status===409});
}catch{return res.status(502).json({ok:false,code:'delivery_error'});}
};
