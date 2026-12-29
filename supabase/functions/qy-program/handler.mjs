const origin='https://qy-lerneing.vercel.app';
export function handler({base,anon,service,call=fetch}){
 return async req=>{
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
  const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  const fail=(error='تعذر التحقق من الطلب. راجع البيانات وأعد المحاولة.',status=400)=>out({error},status);
  if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return fail('مصدر غير مسموح.',403);
  if(req.method==='OPTIONS')return out({});
  if(req.method!=='POST'||!req.headers.get('authorization')?.startsWith('Bearer '))return fail('سجّل الدخول أولًا.',401);
  async function post(path,body,secret=false,auth=''){
   const key=secret?service:anon;
   const response=await call(base+path,{method:body?'POST':'GET',headers:{apikey:key,Authorization:auth||'Bearer '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
   if(!response.ok)throw Error('request');
   return response.json();
  }
  async function revoke(session){
   if(session.access_token)await call(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+session.access_token}}).catch(()=>{});
  }
  async function verify(email,otp,student){
   if(!/^[0-9]{6,12}$/.test(otp))return false;
   const a=await post('/auth/v1/verify',{email,token:otp,type:'email'});
   await revoke(a);
   return a.user?.id===student&&!a.user?.app_metadata?.qy_partner_only;
  }
  try{
   const user=await post('/auth/v1/user',null,false,req.headers.get('authorization'));
   const data=await req.json();
   const rpc=(action,details={})=>post('/rest/v1/rpc/qy_verify_program',{p_action:action,p_actor:user.id,p_data:details},true);
   if(!user.id||!user.email)return fail();
   if(data.action==='apply'&&!user.app_metadata?.qy_partner_only){
    if(!await verify(user.email,String(data.otp||''),user.id))return fail();
    return out(await rpc('apply'));
   }
   if(!user.app_metadata?.qy_partner_only||!['start','finish'].includes(data.action))return fail('هذه الخدمة للشركاء المقبولين.',403);
   const link=await rpc('lookup');
   if(!link.student||!link.email)return fail();
   if(data.action==='start'){
    if(typeof data.password!=='string'||data.password.length<10||data.password.length>72||!Number.isSafeInteger(data.amount)||data.amount<=0)return fail();
    const a=await post('/auth/v1/token?grant_type=password',{email:user.email,password:data.password});
    await revoke(a);
    if(a.user?.id!==user.id)return fail();
    const {amount,country,method,beneficiary}=data;
    const check=await rpc('start',{amount,country,method,beneficiary});
    await post('/auth/v1/otp',{email:link.email,create_user:false});
    return out({id:check.id});
   }
   if(!/^[0-9a-f-]{36}$/i.test(data.id)||!await verify(link.email,String(data.otp||''),link.student))return fail();
   return out(await rpc('finish',{id:data.id}));
  }catch{return fail('تعذر التحقق. تأكد من كلمة المرور أو أحدث رمز ومن حالة الطلب، ثم أعد المحاولة.');}
 };
}
