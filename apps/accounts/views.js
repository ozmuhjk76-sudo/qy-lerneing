import {localize} from '../partners/locale.js';
import {documentFields,prepareFiles,saveDocuments} from '../admissions/documents.js';
import {member} from '../../scripts/service.js';
import {countries,nationalities,digits} from '../../scripts/data.js';
import {auth,guidedEmailField,guideEmail,field,pass,opts,feedback,bind,msg,link,esc} from '../../scripts/ui.js';
import {authPost,signIn,save,has,http,token,logout,userInfo,partnerCall} from '../../scripts/service.js';
import {PRODUCTION} from '../../scripts/config.js';
const emailField=()=>field('البريد الإلكتروني','email','email','dir="ltr" autocomplete="email" required placeholder="name@example.com"');
export function studentLogin(el,next='student'){
 el.innerHTML=auth(next==='faculty'?'دخول المدرّسين والمدرّبين':'تسجيل دخول الطالب','أدخل بريدك التعليمي وكلمة المرور للوصول إلى عضويتك ودورتك.',`<form class="stack">${emailField()}${pass('كلمة المرور')}<a class="inline" href="/#recover">نسيت كلمة المرور؟</a><button class="btn primary" type="submit">تسجيل الدخول</button>${feedback}</form><p class="switch">جديد في الأكاديمية؟ <a href="/#${next==='faculty'?'faculty-register':'register'}">إنشاء حساب</a></p>`);
 bind(el.querySelector('form'),async d=>{const a=await signIn(d.get('email'),d.get('password'));if(a.user?.app_metadata?.qy_partner_only)throw Error('استخدم بوابة الشركاء للدخول بحساب الشريك.');save('student',a);if(location.pathname==='/'&&location.hash==='#'+next)window.dispatchEvent(new Event('qy-render'));else location.href='/#'+next;});
}
export async function signup(el,ticket=null,faculty=false,free=false){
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
 const referral=invite?`<div class="referral-card"><strong>${invite.side?'دعوة إلى الفرع '+(invite.side==='right'?'الأيمن':'الأيسر'):'رابط شريك'}</strong><span>الداعي <bdi>${esc(invite.member)}</bdi></span><small>${free?'عضوية مجانية دون شراء دورة.':'يمكنك التسجيل في دورة أو اختيار الشراكة المجانية.'}</small></div>`:'';

 el.innerHTML=auth(free?'عضوية شريك مجانية':faculty?'إنشاء حساب معلّم أو مدرّب':'إنشاء حساب طالب',free?'أنشئ عضوية QY أولاً ثم فعّل كلمة مرور الشريك برمز البريد. لا يلزم شراء دورة.':faculty?'سجّل بياناتك الأساسية، ثم أكمل توثيق الهوية وطلب التدريس.':'سجّل بياناتك الأساسية، ثم أكمل اختيار الدورة من بوابة الطالب.',`${referral}${!faculty?`<p class="switch"><a href="/#${free?'register':'join'}${ticket?'?invite='+encodeURIComponent(ticket):''}">${free?'التسجيل كطالب':'التسجيل كشريك مجاناً'}</a></p>`:''}<form class="stack"><div class="pair">${field('الاسم بالعربية','name_ar','text','autocomplete="name" maxlength="150" required')}${field('الاسم بالإنجليزية','name_en','text','dir="ltr" maxlength="150" required')}<label class="field">الجنسية<select name="nationality" required><option value="">اختر الجنسية</option>${opts(nationalities)}</select></label><label class="field">منطقة الإقامة<select name="country" required><option value="">اختر المنطقة</option>${opts(countries.map(v=>v.slice(0,2)))}</select></label>${field('رقم الهاتف الدولي','phone','tel','dir="ltr" autocomplete="tel" maxlength="32" placeholder="+967…" required')}${field(invite?'رقم عضوية الداعي':'رقم عضوية الداعي (اختياري)','inviter','text','dir="ltr" pattern="qy[0-9]{4,12}" maxlength="15" placeholder="qy0001"')}</div>${guidedEmailField()}<div class="pair">${pass('كلمة المرور','password','new-password','minlength="8"')}${pass('تأكيد كلمة المرور','confirm','new-password')}</div><small>استخدم ٨ أحرف على الأقل.</small>${free?'':documentFields(faculty?'faculty':'school')}<label class="check"><input type="checkbox" required> <span>أوافق على حفظ بيانات العضوية وفق <a href="/#privacy" target="_blank" rel="noopener">سياسة الخصوصية</a>.</span></label><button type="submit" class="btn primary">إنشاء الحساب</button>${feedback}</form><p class="switch">عندك عضوية؟ <a href="/${free?'partner/':''}#${free?'activate':faculty?'faculty-login':'login'}">تسجيل الدخول</a></p>`);
 if(free)localize(el);
 const form=el.querySelector('form');
 guideEmail(form);
 if(invite){form.elements.inviter.value=invite.member;form.elements.inviter.readOnly=true;}
 form.elements.inviter.oninput=e=>e.target.value=digits(e.target.value).toLowerCase().replace(/^qy-/,'qy');
 bind(form,async(d,s)=>{if(d.get('password')!==d.get('confirm'))throw Error('كلمتا المرور غير متطابقتين.');const data=Object.fromEntries(['name_ar','name_en','nationality','country','phone','inviter'].map(k=>[k,d.get(k).trim()]));if(!data.name_ar||!data.name_en||!data.phone)throw Error('أكمل الاسم ورقم الهاتف.');if(invite){data.inviter=invite.member;data.qy_invite=ticket;}
 const mode=faculty?'faculty':'school',items=free?[]:await prepareFiles(d,mode);
 let a;
 try{a=await authPost('signup?redirect_to='+encodeURIComponent(PRODUCTION+'/'),{email:d.get('email').trim().toLowerCase(),password:d.get('password'),data});}
 catch(error){if(invite)await partnerCall('invite',{ticket});throw error;}form.reset();if(a.access_token){save('student',a);
 try{
  msg(s,free?'جارٍ إنشاء العضوية…':'جارٍ حفظ المرفقات…');
  await member(a.user.id,data.inviter,a.access_token);
  if(!free)await saveDocuments(items,mode);
   }catch{
   if(free){location.href='/#student';return;}
   try{sessionStorage.setItem('qy-upload-retry',mode);}catch{}
  }
 location.href=free?'/partner/#activate':faculty?'/#faculty':'/#student';}else msg(s,'تحقّق من بريدك، ثم سجّل الدخول لإرفاق المستندات من حسابك.');});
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
