import {countries,nationalities,digits} from './data.js';
import {auth,field,pass,opts,feedback,bind,msg,link,esc} from './ui.js';
import {authPost,signIn,save,has,http,token,logout,userInfo,partnerCall} from './service.js';
import {PRODUCTION} from './config.js';
const emailField=()=>field('البريد الإلكتروني','email','email','dir="ltr" autocomplete="email" required placeholder="name@example.com"');
export function studentLogin(el){
 el.innerHTML=auth('تسجيل دخول الطالب','أدخل بريدك التعليمي وكلمة المرور للوصول إلى عضويتك ودورتك.',`<form class="stack">${emailField()}${pass('كلمة المرور')}<a class="inline" href="/#recover">نسيت كلمة المرور؟</a><button class="btn primary" type="submit">تسجيل الدخول</button>${feedback}</form><p class="switch">جديد في الأكاديمية؟ <a href="/#register">أنشئ حساب طالب</a></p>`);
 bind(el.querySelector('form'),async d=>{const a=await signIn(d.get('email'),d.get('password'));if(a.user?.app_metadata?.qy_partner_only)throw Error('استخدم بوابة الشركاء للدخول بحساب الشريك.');save('student',a);if(location.pathname==='/'&&location.hash==='#student')window.dispatchEvent(new Event('qy-render'));else location.href='/#student';});
}
function guideSignupEmail(form){
 const input=form.elements.email;
 const hint=form.querySelector('#signup-email-help');
 const example='اكتب بريدك كاملاً، مثل name@example.com';
 function update(show){
  input.setCustomValidity('');
  const v=input.value;
  let error='';
  if(!v)error='أدخل البريد الإلكتروني الذي تستخدمه.';
  else if(!v.includes('@'))error='أضف علامة @ واسم مزوّد البريد، مثل name@example.com';
  else if(v.startsWith('@')||v.indexOf('@')!==v.lastIndexOf('@'))error='اكتب اسم البريد ثم علامة @ واحدة، مثل name@example.com';
  else if(v.endsWith('@'))error='أكمل العنوان بعد علامة @. إذا كنت تستخدم Gmail فاكتب gmail.com';
  else if(input.validity.typeMismatch)error='راجع كتابة العنوان وأزل أي مسافة داخله، مثل name@example.com';
  const visible=show&&Boolean(error);
  input.setAttribute('aria-invalid',String(visible));
  hint.textContent=visible?error:example;
  hint.classList.toggle('error',visible);
  hint.classList.toggle('feedback',visible);
  if(visible)input.setCustomValidity(error);
 }
 function clean(){
  // Strip only invisible direction and zero-width marks introduced by clipboard text.
  const value=input.value.replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu,'').trim();
  if(value!==input.value)input.value=value;
  update(false);
 }
 input.addEventListener('input',event=>{if(!event.isComposing)clean();});
 input.addEventListener('compositionend',clean);
 input.addEventListener('change',clean);
 input.addEventListener('blur',()=>update(Boolean(input.value)));
 input.addEventListener('invalid',()=>update(true));
 form.addEventListener('reset',()=>update(false));
}
export async function signup(el,ticket=null){
 let invite=null;
 if(ticket!==null){
   try{invite=await partnerCall('invite',{ticket});}
   catch(error){
     if(error.status!==404)throw error;
     el.innerHTML=auth('رابط الدعوة غير متاح','حُجز هذا المقعد أو جُدّد رابطه. يمكنك طلب رابط فرع جديد من الداعي، أو التسجيل في الدورة كطالب.',link('/#register','التسجيل كطالب'));
     return;
   }
   if(!el.isConnected)return;
 }
 const referral=invite?`<div class="referral-card"><strong>دعوة إلى الفرع ${invite.side==='right'?'الأيمن':'الأيسر'}</strong><span>الداعي <bdi>${esc(invite.member)}</bdi></span><small>هذه دعوة لشراء دورة. الانضمام إلى برنامج الشركاء اختياري بعد اعتماد الشراء.</small></div>`:'';

 el.innerHTML=auth('إنشاء حساب طالب','سجّل بياناتك الأساسية، ثم أكمل اختيار الدورة من بوابة الطالب.',`${referral}<form class="stack"><div class="pair">${field('الاسم بالعربية','name_ar','text','autocomplete="name" maxlength="150" required')}${field('الاسم بالإنجليزية','name_en','text','dir="ltr" maxlength="150" required')}<label class="field">الجنسية<select name="nationality" required><option value="">اختر الجنسية</option>${opts(nationalities)}</select></label><label class="field">منطقة الإقامة<select name="country" required><option value="">اختر المنطقة</option>${opts(countries.map(v=>v.slice(0,2)))}</select></label>${field('رقم الهاتف الدولي','phone','tel','dir="ltr" autocomplete="tel" maxlength="32" placeholder="+967…" required')}${field(invite?'رقم عضوية الداعي':'رقم عضوية الداعي (اختياري)','inviter','text','dir="ltr" pattern="QY-[0-9]{6,12}" maxlength="15" placeholder="QY-000000"')}</div>${field('البريد الإلكتروني','email','email','dir="ltr" autocomplete="email" autocapitalize="none" spellcheck="false" inputmode="email" required placeholder="name@example.com" aria-describedby="signup-email-help"')}<small id="signup-email-help" aria-live="polite">اكتب بريدك كاملاً، مثل <bdi>name@example.com</bdi></small><div class="pair">${pass('كلمة المرور','password','new-password','minlength="8"')}${pass('تأكيد كلمة المرور','confirm','new-password')}</div><small>استخدم ٨ أحرف على الأقل.</small><label class="check"><input type="checkbox" required> <span>أوافق على حفظ بيانات العضوية وفق <a href="/#privacy" target="_blank" rel="noopener">سياسة الخصوصية</a>.</span></label><button type="submit" class="btn primary">إنشاء الحساب</button>${feedback}</form><p class="switch">عندك عضوية؟ <a href="/#login">تسجيل الدخول</a></p>`);
 const form=el.querySelector('form');
 guideSignupEmail(form);
 if(invite){form.elements.inviter.value=invite.member;form.elements.inviter.readOnly=true;}
 form.elements.inviter.oninput=e=>e.target.value=digits(e.target.value).toUpperCase();
 bind(form,async(d,s)=>{if(d.get('password')!==d.get('confirm'))throw Error('كلمتا المرور غير متطابقتين.');const data=Object.fromEntries(['name_ar','name_en','nationality','country','phone','inviter'].map(k=>[k,d.get(k).trim()]));if(!data.name_ar||!data.name_en||!data.phone)throw Error('أكمل الاسم ورقم الهاتف.');if(invite){data.inviter=invite.member;data.qy_invite=ticket;}
 let a;
 try{a=await authPost('signup?redirect_to='+encodeURIComponent(PRODUCTION+'/'),{email:d.get('email').trim().toLowerCase(),password:d.get('password'),data});}
 catch(error){if(invite)await partnerCall('invite',{ticket});throw error;}form.reset();if(a.access_token){save('student',a);location.href='/#student';}else msg(s,'تحقّق من بريدك لإكمال التسجيل، ثم سجّل الدخول.');});
}
export function recover(el){
 el.innerHTML=auth('استعادة كلمة المرور','أدخل بريدك التعليمي لاستلام رسالة الاستعادة.',`<form class="stack" id="recover">${emailField()}<button type="submit" class="btn primary">إرسال رسالة الاستعادة</button>${feedback}</form><form class="stack spaced" id="verify" hidden>${field('رمز الاستعادة إذا ورد في الرسالة','otp','text','dir="ltr" inputmode="numeric" autocomplete="one-time-code" required')}<button type="submit" class="btn outline">تحقّق من الرمز</button>${feedback}</form><p class="switch"><a href="/#login">العودة لتسجيل الدخول</a></p>`);
 let email='';const verify=el.querySelector('#verify');
 bind(el.querySelector('#recover'),async(d,s)=>{const requested=d.get('email').trim().toLowerCase();await authPost('recover?redirect_to='+encodeURIComponent(PRODUCTION+'/'),{email:requested});email=requested;msg(s,'إذا كان البريد مسجّلاً فستصلك رسالة. افتح الرابط أو استخدم الرمز الوارد فيها.');verify.hidden=false;});
 bind(verify,async d=>{save('recovery',await authPost('verify',{email,token:digits(d.get('otp')),type:'recovery'}));location.hash='reset';});
}
export function reset(el){
 if(!has('recovery'))return recover(el);
 el.innerHTML=auth('كلمة مرور جديدة','اختر كلمة مرور جديدة لحساب الطالب.',`<form class="stack">${pass('كلمة المرور الجديدة','password','new-password','minlength="8"')}${pass('تأكيد كلمة المرور','confirm','new-password')}<button class="btn primary" type="submit">حفظ كلمة المرور</button>${feedback}</form>`);
 bind(el.querySelector('form'),async d=>{if(d.get('password')!==d.get('confirm'))throw Error('كلمتا المرور غير متطابقتين.');await http('/auth/v1/user',{method:'PUT',token:await token('recovery'),body:{password:d.get('password')}});await logout('recovery');el.querySelector('.auth-form').innerHTML='<h1>تم تحديث كلمة المرور</h1>'+link('/#login','تسجيل الدخول');});
}
export async function handleReturn(){
 const hash=new URLSearchParams(location.hash.slice(1)),query=new URLSearchParams(location.search),d=hash.has('access_token')||hash.has('error')?hash:query;
 if(!d.has('access_token')&&!d.has('token_hash')&&!d.has('error'))return;
 const type=d.get('type');history.replaceState(null,'','/#'+(type==='recovery'?'recover':'login'));
 if(d.get('error'))throw Error('انتهت صلاحية رابط البريد. اطلب رسالة جديدة.');
 let session;if(d.has('token_hash'))session=await authPost('verify',{type,token_hash:d.get('token_hash')});else{session=Object.fromEntries(d);await userInfo(session.access_token);}
 save(type==='recovery'?'recovery':'student',session);history.replaceState(null,'','/#'+(type==='recovery'?'reset':'student'));
}
