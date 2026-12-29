import {authPost,rest,token,http} from '../../scripts/service.js';
import {field,bind,msg,feedback,esc} from '../../scripts/ui.js';
import {digits} from '../../scripts/data.js';
export async function verified(role,body){
 return http('/functions/v1/qy-program',{method:'POST',token:await token(role),body});
}
export async function preview(el,role){
 try{
  const r=await rest('rpc/qy_level_preview',await token(role),'POST',{});
  el.innerHTML=`<section class="panel"><h2>اكتمال المستويات · <bdi>${esc(r.member)}</bdi></h2>
  <p>عدد المستويات المكتملة من المبيعات المعتمدة <b>${r.depth}</b></p>
  <p>المكافأة التقديرية <bdi>${r.preview_usd} USD</bdi></p><small>محاكاة بقيمة 30 دولارًا لكل مستوى ثنائي مكتمل. لم يُعتمد الصرف بالدولار بعد، وهذا المبلغ غير قابل للسحب.</small></section>`;
 }catch{el.textContent='تعذر تحميل المستويات.';}
}
export async function application(el,email){
 try{
 const r=await rest('rpc/qy_application_status',await token('student'),'POST',{});
 if(!r)throw Error();
 if(r.state==='root')return preview(el,'student');
 const allow=['ready','rejected'].includes(r.state);
 const content={
  course:'بعد تسجيل طلب الدورة، يمكنك التقديم اختياريًا لبرنامج الشركاء.',
  ready:'أكّد بريدك لإرسال طلب الشراكة. تتطلب الموافقة اعتماد سداد 100 دولار للدورة. لا يمكن استخدام رقمك للدعوة قبل الموافقة وتفعيل حساب الشريك.',
  pending:'تم تأكيد بريدك وإرسال طلبك. بانتظار موافقة الإدارة. الدعوات غير متاحة الآن.',
  rejected:'لم يُقبل الطلب. '+(r.reason||'تواصل مع الإدارة.'),
  approved:r.paid?'وافقت الإدارة على طلبك. افتح بوابة الشركاء لتعيين كلمة مرور الشريك أو تسجيل الدخول.':'راجع الإدارة للتحقق من حالة السداد.'
 };
 el.innerHTML=`<section class="panel stack"><h2>برنامج الشركاء</h2><p>${esc(content[r.state])}</p>
 ${allow?`<form class="stack"><button type="submit" class="btn primary">أرغب بالانضمام · إرسال رمز البريد</button>${feedback}</form>
 <form class="stack" hidden>${field('رمز التحقق من البريد','otp','text','inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="12" required')}
 <button class="btn primary" type="submit">تأكيد الرمز وإرسال الطلب</button>${feedback}</form>`:''}
 ${r.state==='approved'&&r.paid?'<a class="btn primary" href="/partner/#activate">فتح بوابة الشركاء</a>':''}
 ${r.state==='pending'?'<button type="button" class="btn outline" data-refresh>تحديث حالة الطلب</button>':''}</section>`;
 if(r.state==='pending')el.querySelector('button').onclick=()=>application(el,email);
 if(!allow)return;
 const [send,verify]=el.querySelectorAll('form');
 bind(send,async(_,s)=>{
   await authPost('otp',{email,create_user:false});
   verify.hidden=false;verify.elements.otp.focus();
   msg(s,'أدخل أحدث رمز وصلك على بريدك التعليمي. لا تشاركه مع أحد.');
   send.querySelector('button').textContent='إعادة إرسال الرمز';
 });
 bind(verify,async d=>{
   await verified('student',{action:'apply',otp:digits(d.get('otp'))});
   await application(el,email);
 });
 }catch{el.textContent='تعذّر تحميل حالة الشراكة. حدّث الصفحة.';}
}
