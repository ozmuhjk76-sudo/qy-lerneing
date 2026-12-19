import {field,pass,feedback,bind,msg,crumb} from './ui.js';
import {authPost,partnerCall,save,has,token,logout,userInfo} from './service.js';
import {digits} from './data.js';
import {entranceHero,planExplorer,symbol,wirePlan} from './partner-view.js';
import {mountOffice} from './partner-office.js';
export async function partner(el){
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
 <div class="net-entrance"><section class="net-panel login-panel" aria-labelledby="partner-signin"><div class="net-heading"><span class="net-icon">${symbol('user')}</span><div><h2 id="partner-signin">دخول الشركاء</h2><p>استخدم رقم عضويتك وكلمة مرور الشريك.</p></div></div><form class="stack" id="partner-login">${field('رقم العضوية','member','text','autocomplete="username" dir="ltr" placeholder="QY-000000" maxlength="15" required')}${pass('كلمة مرور الشريك')}<button type="submit" class="btn primary">دخول مكتب الشريك</button>${feedback}</form><div class="activation"><p id="hint">التفعيل اختياري ومتاح بعد اعتماد شراء دورتك.</p><button class="btn outline wide" id="show" type="button" aria-expanded="false">تفعيل حساب الشريك لأول مرة</button><div id="activation" hidden><form id="send" class="stack">${field('البريد التعليمي','email','email','dir="ltr" autocomplete="email" required')}<button type="submit" class="btn outline">إرسال رمز التفعيل</button>${feedback}</form><form id="activate" class="stack spaced" hidden>${field('رمز التحقق من البريد','otp','text','dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required')}${pass('كلمة مرور الشريك الجديدة','password','new-password','minlength="10" maxlength="72"')}<small>من ١٠ إلى ٧٢ حرفاً.</small><button type="submit" class="btn primary">تفعيل العضوية</button>${feedback}</form></div></div><p class="switch"><a href="/#student">العودة إلى بوابة الطالب</a></p></section>${planExplorer()}</div></section>`;
 wirePlan(el);
 el.querySelectorAll('[data-jump]').forEach(button=>button.onclick=()=>{
   const dest=el.querySelector('#'+button.dataset.jump);
   dest.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
   (dest.elements?.member||dest).focus({preventScroll:true});
 });
 const $=s=>el.querySelector(s),form=$('#partner-login'),send=$('#send'),activate=$('#activate'),show=$('#show');let email='';
 form.elements.member.oninput=e=>e.target.value=digits(e.target.value).toUpperCase();
 bind(form,async d=>{const a=await partnerCall('login',{member:digits(d.get('member')).toUpperCase(),password:d.get('password')});if(!a.session)throw Error('تعذر فتح جلسة مكتب الشريك.');save('partner',a.session);await office();});
 show.onclick=()=>{const wrap=$('#activation');wrap.hidden=!wrap.hidden;show.setAttribute('aria-expanded',String(!wrap.hidden));if(!wrap.hidden)send.elements.email.focus();};
 bind(send,async(d,s)=>{const address=d.get('email').trim().toLowerCase();await authPost('otp',{email:address,create_user:false});email=address;activate.hidden=false;msg(s,'افتح أحدث رسالة وأدخل رمزها أدناه.');activate.elements.otp.focus();});
 send.elements.email.oninput=()=>{email='';activate.hidden=true;};
 bind(activate,async d=>{if(!email)throw Error('اطلب رمزاً لبريدك التعليمي أولاً.');const a=await partnerCall('activate',{email,otp:digits(d.get('otp')),password:d.get('password')});activate.reset();send.reset();$('#activation').hidden=true;show.hidden=true;$('#hint').textContent='تم تفعيل الحساب. أدخل كلمة مرور الشريك للدخول.';form.elements.member.value=a.member;form.elements.password.focus();});
 if(has('student'))try{const t=await token('student'),[state,u]=await Promise.all([partnerCall('eligibility',{},t),userInfo(t)]);if(!el.isConnected||!$('#hint'))return;if(state.member)form.elements.member.value=state.member;if(state.activated||!state.eligible){show.hidden=true;$('#hint').textContent=state.activated?'عضويتك مفعّلة. ادخل بكلمة مرور الشريك.':'يُتاح التفعيل بعد اعتماد اشتراكك في دورة.';}else send.elements.email.value=u.email||'';}catch{}
}
