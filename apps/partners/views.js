import {guideEmail,guidedEmailField,field,pass,feedback,bind,msg,crumb} from '../../scripts/ui.js';
import {authPost,partnerCall,save,has,token,logout,userInfo} from '../../scripts/service.js';
import {digits} from '../../scripts/data.js';
import {entranceHero,planExplorer,symbol,wirePlan} from '../partners/templates.js';
import {localize} from './locale.js';
import {mountOffice} from '../partners/office.js';
export async function partner(el,openActivation=false){
 el.onclick=null;
 async function office(){
   await mountOffice(el,async message=>{
     save('partner',null);
     await partner(el);
     if(message)msg(el.querySelector('#partner-login [role=status]'),message,true);
   });
 }
 if(has('partner'))return office();
 el.innerHTML=`<section class="container page partner-page">${crumb('مكتب الشركاء')}${entranceHero()}
 <div class="net-entrance"><section class="net-panel login-panel" aria-labelledby="partner-signin"><div class="net-heading"><span class="net-icon">${symbol('user')}</span><div><h2 id="partner-signin">دخول الشركاء</h2><p>استخدم رقم عضويتك وكلمة مرور الشريك.</p></div></div><form class="stack" id="partner-login">${field('رقم العضوية','member','text','autocomplete="username" dir="ltr" placeholder="qy0002" maxlength="15" required')}${pass('كلمة مرور الشريك')}<button type="submit" class="btn primary">دخول مكتب الشريك</button>${feedback}</form><div class="activation"><p id="hint">قدّم طلبك من بوابة الطالب وأكّد بريدك. تتطلب الشراكة اعتماد 100 دولار للدورة وموافقة الإدارة. لتعيين كلمة المرور أول مرة، ادخل بحساب الطالب ثم افتح بوابة الشركاء. <a class="inline" href="/#student">دخول الطالب</a></p><button class="btn outline wide" id="show" hidden type="button" aria-expanded="false">تعيين كلمة مرور الشريك</button><div id="activation" hidden><form id="send" class="stack">${guidedEmailField(true)}<button type="submit" class="btn outline">إرسال رمز التفعيل</button>${feedback}</form><form id="activate" class="stack spaced" hidden>${field('رمز التحقق من البريد','otp','text','dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required')}${pass('كلمة مرور الشريك الجديدة','password','new-password','minlength="10" maxlength="72"')}<small>من ١٠ إلى ٧٢ حرفاً.</small><button type="submit" class="btn primary">حفظ كلمة المرور</button>${feedback}</form></div></div><p class="switch"><a href="/#student">التقديم للشراكة ومتابعة الطلب</a></p></section>${planExplorer()}</div></section>`;
 localize(el);wirePlan(el);
 el.querySelectorAll('[data-jump]').forEach(button=>button.onclick=()=>{
   const dest=el.querySelector('#'+button.dataset.jump);
   dest.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
   (dest.elements?.member||dest).focus({preventScroll:true});
 });
 const $=s=>el.querySelector(s),form=$('#partner-login'),send=$('#send'),activate=$('#activate'),show=$('#show');let email='';
 guideEmail(send);
 form.elements.member.oninput=e=>e.target.value=digits(e.target.value).toLowerCase().replace(/^qy-/,'qy');
 bind(form,async d=>{const a=await partnerCall('login',{member:digits(d.get('member')).toLowerCase().replace(/^qy-/,'qy'),password:d.get('password')});if(!a.session)throw Error('تعذر فتح جلسة مكتب الشريك.');save('partner',a.session);await office();});
 show.onclick=()=>{const wrap=$('#activation');wrap.hidden=!wrap.hidden;show.setAttribute('aria-expanded',String(!wrap.hidden));if(!wrap.hidden)send.elements.email.focus();};
 const resend=send.querySelector('button[type=submit]');
 let nextRequest=0,clock;
 function showWait(){
  const remaining=Math.ceil((nextRequest-Date.now())/1000);
  resend.disabled=remaining>0;
  resend.textContent=remaining>0?'إعادة الإرسال بعد '+remaining.toLocaleString('ar')+' ث':email?'إعادة إرسال الرمز':'إرسال رمز التفعيل';
  if(remaining<=0||!el.isConnected)clearInterval(clock);
 }
 el.addEventListener('qy-leave',()=>clearInterval(clock),{once:true});
 bind(send,async(d,s)=>{
  if(Date.now()<nextRequest){msg(s,'انتظر قليلاً ثم اطلب رمزاً جديداً.');return;}
  const address=d.get('email').trim().toLowerCase();
  const input=send.elements.email;
  const wasReadOnly=input.readOnly;
  input.readOnly=true;
  try{await authPost('otp',{email:address,create_user:false});}
  finally{input.readOnly=wasReadOnly;}
  if(!el.isConnected||input.value.trim().toLowerCase()!==address)return;
  email=address;activate.hidden=false;activate.elements.otp.value='';
  msg(s,'قُبل طلب الإرسال. أدخل أرقام أحدث رسالة فقط. إذا تأخرت، راجع البريد غير المرغوب قبل طلب رمز آخر. لا تشارك الرمز مع أي شخص.');
  activate.elements.otp.focus();
  nextRequest=Date.now()+60000;
  clearInterval(clock);clock=setInterval(showWait,1000);
  setTimeout(()=>{if(el.isConnected)showWait();},0);
 });
 send.elements.email.oninput=()=>{email='';activate.hidden=true;activate.reset();msg(send.querySelector('[role=status]'),'');showWait();};
 bind(activate,async d=>{if(!email)throw Error('اطلب رمزاً لبريدك التعليمي أولاً.');const otp=digits(d.get('otp')).replace(/\s+/g,'');if(!/^[0-9]{6,12}$/.test(otp))throw Error('اكتب الرمز الرقمي كما وصلك في آخر رسالة.');const a=await partnerCall('activate',{email,otp,password:d.get('password')});clearInterval(clock);activate.reset();send.reset();$('#activation').hidden=true;show.hidden=true;$('#hint').textContent='تم تفعيل الحساب. أدخل كلمة مرور الشريك للدخول.';form.elements.member.value=a.member;form.elements.password.focus();});
 if(has('student'))try{
  const t=await token('student'),[state,u]=await Promise.all([partnerCall('eligibility',{},t),userInfo(t)]);
  if(!el.isConnected||!$('#hint'))return;
  const en=el.querySelector('.container').lang==='en';
  if(state.member)form.elements.member.value=state.member;
  if(state.activated){
   $('#hint').textContent=en?'Sign in with your partner password.':'عضويتك مفعّلة. ادخل بكلمة مرور الشريك.';
  }else if(state.eligible&&u.email){
   $('#hint').textContent=en?'The manager has registered you. Set your password below.':'وافقت الإدارة على طلبك. عيّن كلمة مرور الشريك ببريدك التعليمي.';
   send.elements.email.value=u.email;
   send.elements.email.readOnly=true;
   show.hidden=false;
  }else{
   $('#hint').textContent=en?'Apply in the student portal and wait for approval.':'تابع طلبك أو قدّم طلبًا من بوابة الطالب. تتاح الدعوات بعد موافقة الإدارة وتفعيل حساب الشريك.';
  }
 }catch{if($('#hint'))$('#hint').textContent='تعذّر التحقق من تسجيلك. أعد فتح الصفحة.';}
 if(openActivation&&el.isConnected){
  if(!show.hidden){
   $('#activation').hidden=false;
   show.setAttribute('aria-expanded','true');
  }
  const target=show.hidden?$('#partner-login'):$('#activation');
  target.scrollIntoView({block:'center'});
 }
}
