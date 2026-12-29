import {token,userInfo,has,save,logout,signIn,rest,filter,http} from '../scripts/service.js';
import {field,pass,bind,feedback,esc,msg,loading} from '../scripts/ui.js';
const main=document.querySelector('main');
let generation=0;
function clear(){
 main.firstElementChild?.dispatchEvent(new Event('qy-leave'));
 main.replaceChildren();
 document.title='أكاديمية QY';
}
async function allowed(t,id){
 const rows=await rest('qy_admins'+filter(id)+'&select=user_id',t);
 return rows.length===1&&rows[0].user_id===id;
}
function login(note=''){
 clear();
 main.innerHTML=`<section class="container narrow page gate">
 <div class="panel stack"><a href="/#home"><img src="/assets/logo.svg" width="54" height="54" alt="QY"></a>
 <h1>دخول المساحة الخاصة</h1><p>أدخل بريد الحساب المخوّل وكلمة المرور لفتح القسم المطلوب.</p>
 <form class="stack">${field('البريد الإلكتروني','email','email','dir="ltr" required autocomplete="username"')}${pass('كلمة المرور')}
 <button type="submit" class="btn primary">تسجيل الدخول</button>${feedback}</form>
 <div class="actions"><a class="inline" href="/#recover">استعادة كلمة المرور</a><a class="inline" href="/#home">الرئيسية</a></div></div></section>`;
 const form=main.querySelector('form');
 if(note)msg(form.querySelector('[role=status]'),note,true);
 bind(form,async d=>{
   const session=await signIn(d.get('email'),d.get('password'));
   if(!form.isConnected)return;
   let permitted=false;
   try{permitted=!session.user?.app_metadata?.qy_partner_only&&session.user?.id&&await allowed(session.access_token,session.user.id);}
   finally{if(!permitted)await http('/auth/v1/logout?scope=local',{method:'POST',token:session.access_token}).catch(()=>{});}
   if(!permitted)throw Error('هذا الحساب غير مخوّل. راجع بريد الحساب أو انتقل إلى بوابة الطالب.');
   if(!form.isConnected)return;
   save('admin',session);
   await render();
 });
}
async function render(){
 const request=++generation;
 clear();main.innerHTML=loading;
 if(!has('admin')&&!has('student'))return login();
 const role=has('admin')?'admin':'student';
 try{
  const t=await token(role),owner=await userInfo(t);
  const ok=await allowed(t,owner.id);
  if(request!==generation)return;
  if(!ok){if(role==='admin')save('admin',null);return login('يلزم حساب مخوّل لفتح هذا القسم.');}
  const {admin}=await import('../scripts/admin.js');
  if(request!==generation)return;
  document.title='مساحة الإدارة | أكاديمية QY';
  const el=document.createElement('div');
  main.replaceChildren(el);window.scrollTo(0,0);
  await admin(el,owner);
 }catch(e){
  if(request!==generation)return;
  if(e.status===401){save(role,null);return login('انتهت الجلسة. سجّل الدخول للعودة إلى القسم نفسه.');}
  clear();
  main.innerHTML=`<section class="container narrow page"><div class="panel stack">
  <h1>تعذّر تحميل القسم</h1><p>${esc(e.status===403?'لم يسمح الخادم بهذا الإجراء.':'تحقق من اتصالك ثم أعد المحاولة. يمكنك العودة إلى الطلبات دون تسجيل خروج.')}</p>
  <div class="actions"><button class="btn primary" data-retry>إعادة المحاولة</button><a class="btn outline" href="/admin/">القبول</a><button data-change class="btn outline">تغيير الحساب</button></div></div></section>`;
  main.querySelector('[data-retry]').onclick=render;
  main.querySelector('[data-change]').onclick=async()=>{await logout('admin');login();};
 }
}
main.addEventListener('click',event=>{
 const button=event.target.closest('[data-password]');
 if(!button)return;
 const input=button.parentElement.querySelector('input'),show=input.type==='password';
 input.type=show?'text':'password';
 button.setAttribute('aria-pressed',String(show));
 button.setAttribute('aria-label',show?'إخفاء كلمة المرور':'إظهار كلمة المرور');
});
window.addEventListener('hashchange',render);
window.addEventListener('qy-render',render);
window.addEventListener('pagehide',()=>{generation++;clear();});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
render();
