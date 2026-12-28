import {canManage,token,userInfo,has,save,logout} from '../scripts/service.js';

const main=document.querySelector('main');
let generation=0;
function clear(){
 main.firstElementChild?.dispatchEvent(new Event('qy-leave'));
 main.replaceChildren();
 document.title='أكاديمية QY';
}
function unavailable(){
 clear();
 main.innerHTML='<section class="container narrow page"><h1>الصفحة غير متاحة</h1><a class="btn primary" href="/#home">العودة إلى الرئيسية</a></section>';
}
async function render(){
 const request=++generation;
 clear();
 if(!has('student'))return unavailable();
 try{
  const t=await token('student'), owner=await userInfo(t);
  if(!await canManage(t,owner.id))throw Error();
  if(has('admin')){
   try{
    const active=await userInfo(await token('admin'));
    if(active.id!==owner.id)await logout('admin');
   }catch{save('admin',null);}
  }
  const {admin}=await import('../scripts/admin.js');
  if(request!==generation)return;
  document.title='مساحة الإدارة | أكاديمية QY';
  const el=document.createElement('div');
  main.append(el);
  window.scrollTo(0,0);
  await admin(el,owner);
 }catch(e){
  if(request!==generation)return;
  if(e.status===401)save('admin',null);
  unavailable();
 }
}

main.addEventListener('click',event=>{
 const button=event.target.closest('[data-password]');
 if(!button)return;
 const input=button.parentElement.querySelector('input'), show=input.type==='password';
 input.type=show?'text':'password';
 button.setAttribute('aria-pressed',String(show));
 button.setAttribute('aria-label',show?'إخفاء كلمة المرور':'إظهار كلمة المرور');
});
window.addEventListener('hashchange',render);
window.addEventListener('qy-render',render);
window.addEventListener('pagehide',()=>{generation++;clear();});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
render();
