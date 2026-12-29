const BASE="https://nuvxclpwresgywdjlulr.supabase.co";
const KEY="sb_publishable_5HBF5JHH_FbG9uUdEsjHfQ_hIPQhZz9";
const PRODUCTION='https://qy-lerneing.vercel.app';
const name='__Host-qy-study';
export default async function study(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'||req.headers.origin!==PRODUCTION||req.headers['x-qy-study']!=='1')return res.status(403).end();
 const cookie=(v,ttl)=>res.setHeader('Set-Cookie',name+'='+encodeURIComponent(v)+'; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=Strict; Path=/');
 const deny=()=>{cookie('',0);return res.status(401).end();};
 const op=req.body?.op;
 if(op==='forget'){cookie('',0);return res.status(204).end();}
 if(op!=='restore'&&op!=='remember')return res.status(400).end();
 try{
  const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  const refresh=op==='remember'?req.body?.refresh_token:decodeURIComponent(raw?.slice(name.length+1)||'');
  if(!refresh||typeof refresh!=='string'||refresh.length>1500)return deny();
  const response=await fetch(BASE+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:refresh})});
  if(!response.ok)return deny();
  const a=await response.json();
  if(!a.user?.id||a.user.app_metadata?.qy_partner_only||!a.refresh_token||!a.access_token)return deny();
  const check=await fetch(BASE+'/rest/v1/qy_admins?select=user_id&user_id=eq.'+encodeURIComponent(a.user.id),{headers:{apikey:KEY,Authorization:'Bearer '+a.access_token}});
  if(!check.ok||(await check.json()).length!==0)return deny();
  cookie(a.refresh_token,7*86400);
  return res.status(200).json({access_token:a.access_token,expires_in:a.expires_in,expires_at:a.expires_at,study_device:true});
 }catch{return res.status(503).end();}
}
