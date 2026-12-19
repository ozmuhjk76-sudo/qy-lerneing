const origins=new Set(['https://qy-lerneing.vercel.app','https://qy-learning-academy.lemonypiano2.chatgpt.site']);
const codeOf=n=>'QY-'+String(n).padStart(6,'0');
const alias=uid=>'partner-'+uid+'@qy-network.invalid';
const invalid={error:'رقم العضوية أو كلمة مرور الشريك غير صحيحة.'};
const ineligible={error:'تتطلب الشراكة اشتراكاً معتمداً في دورة.'};
async function single(q){const {data,error}=await q.maybeSingle();if(error)throw error;return data;}
const member=(db,uid)=>single(db.from('qy_members').select('member_no').eq('user_id',uid));
const approved=(db,uid)=>single(db.from('qy_course_requests').select('user_id').eq('user_id',uid).eq('status','approved'));
const linked=(db,uid)=>single(db.from('qy_partner_credentials').select('partner_auth_id').eq('user_id',uid));
export function makeHandler(makeClients){
 return async function handle(req){
  const origin=req.headers.get('Origin'),headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
  if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
  const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!origins.has(origin))return out({error:'مصدر الطلب غير متاح.'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return out({error:'طريقة غير مدعومة.'},405);
  try{
   const b=await req.json().catch(()=>null);if(!b||typeof b!=='object')return out({error:'طلب غير صالح.'},400);
   const {admin,client}=makeClients();
   if(b.action==='eligibility'||b.action==='office'){
    const auth=req.headers.get('Authorization')||'';if(!auth.startsWith('Bearer '))return out({error:'سجل الدخول للمتابعة.'},401);
    const {data,error}=await admin.auth.getUser(auth.slice(7));const u=data?.user;if(error||!u)return out({error:'انتهت الجلسة.'},401);
    if(b.action==='eligibility'){if(u.app_metadata?.qy_partner_only)return out(ineligible,403);const [m,a,l]=await Promise.all([member(admin,u.id),approved(admin,u.id),linked(admin,u.id)]);return out({eligible:Boolean(m&&a),activated:Boolean(l),member:m?codeOf(m.member_no):null});}
    if(!u.app_metadata?.qy_partner_only)return out(invalid,403);const l=await single(admin.from('qy_partner_credentials').select('user_id').eq('partner_auth_id',u.id));
    if(!l||!await approved(admin,l.user_id))return out(ineligible,403);const m=await member(admin,l.user_id);if(!m)return out(ineligible,403);
    const code=codeOf(m.member_no),page=Number.isSafeInteger(b.page)&&b.page>=0&&b.page<10000?b.page:0,perPage=15;
    const {data:team,error:teamError,count}=await admin.from('qy_members').select('member_no',{count:'exact'}).eq('inviter_code',code).order('member_no',{ascending:true}).range(page*perPage,(page+1)*perPage-1);
    if(teamError)throw teamError;return out({ok:true,member:code,total:count??0,team:(team||[]).map(r=>codeOf(r.member_no)),page,perPage});
   }
   if(!['activate','login'].includes(b.action))return out({error:'طلب غير صالح.'},400);
   const password=String(b.password||'');if(password.length<10||password.length>72)return out({error:'كلمة مرور الشريك من ١٠ إلى ٧٢ حرفاً.'},400);
   if(b.action==='activate'){
    const email=String(b.email||'').trim().toLowerCase(),otp=String(b.otp||'').replace(/\s/g,'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    const {data,error}=await client.auth.verifyOtp({email,token:otp,type:'email'});if(error||!data?.user||data.user.app_metadata?.qy_partner_only)return out({error:'تعذّر التحقق من الرمز. استخدم أحدث رسالة.'},401);
    const uid=data.user.id,[m,a,l]=await Promise.all([member(admin,uid),approved(admin,uid),linked(admin,uid)]);if(!m||!a)return out(ineligible,403);if(l)return out({error:'حساب الشريك مفعّل مسبقاً.'},409);
    const {data:created,error:createError}=await admin.auth.admin.createUser({email:alias(uid),password,email_confirm:true,app_metadata:{qy_partner_only:true}});if(createError||!created?.user)return out({error:'تعذر إنشاء حساب الشريك.'},400);
    const {error:writeError}=await admin.from('qy_partner_credentials').insert({user_id:uid,partner_auth_id:created.user.id});if(writeError){await admin.auth.admin.deleteUser(created.user.id);return out({error:'تعذّر ربط العضوية.'},500);}
    return out({ok:true,member:codeOf(m.member_no)});
   }
   const code=String(b.member||'').trim().toUpperCase();if(!/^QY-[0-9]{6,12}$/.test(code))return out(invalid,401);
   const m=await single(admin.from('qy_members').select('user_id').eq('member_no',Number(code.slice(3))));const uid=m?.user_id||'00000000-0000-0000-0000-000000000000';
   const {data,error}=await client.auth.signInWithPassword({email:alias(uid),password});if(error||!m||!data?.session||!data.user?.app_metadata?.qy_partner_only)return out(invalid,401);
   const [l,a]=await Promise.all([linked(admin,uid),approved(admin,uid)]);if(!l||l.partner_auth_id!==data.user.id)return out(invalid,401);if(!a)return out(ineligible,403);
   const {access_token,refresh_token,expires_at,expires_in}=data.session;return out({ok:true,member:codeOf(Number(code.slice(3))),session:{access_token,refresh_token,expires_at,expires_in}});
  }catch{return out({error:'تعذر إتمام الطلب. أعد المحاولة.'},500);}
 };
}
