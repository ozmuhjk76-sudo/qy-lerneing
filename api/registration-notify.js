module.exports = async function(req,res) {
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST') return res.status(405).json({ok:false});
const token=process.env.TELEGRAM_BOT_TOKEN, chat=process.env.TELEGRAM_CHAT_ID;
if(!token||!chat) return res.status(503).json({ok:false});
const authorization=req.headers.authorization;
if(!authorization||!authorization.startsWith('Bearer ')) return res.status(401).json({ok:false});
const base='https://nuvxclpwresgywdjlulr.supabase.co';
const headers={apikey:'sb_publishable_5HBF5JHH_FbG9uUdEsjHfQ_hIPQhZz9',Authorization:authorization,'Content-Type':'application/json'};
try {
const auth=await fetch(base+'/auth/v1/user',{headers});
if(!auth.ok) return res.status(401).json({ok:false});
const u=await auth.json();
if(!u.email_confirmed_at) return res.status(403).json({ok:false});
const claim=await fetch(base+'/rest/v1/qy_notification_claims',{method:'POST',headers,body:JSON.stringify({user_id:u.id})});
if(claim.status===409) return res.status(200).json({ok:true,duplicate:true});
if(!claim.ok) return res.status(503).json({ok:false});
const response=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:'QY LERNEING | تم تأكيد حساب جديد\nمرجع التسجيل: '+u.id})});
if(!response.ok) return res.status(502).json({ok:false});
return res.status(200).json({ok:true});
}catch{return res.status(502).json({ok:false});}
};