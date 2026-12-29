import {urls,education} from '../apps/campus/urls.js';
import {datesLoop} from '../apps/campus/models.js';
import {home,catalog,detail,info,missing} from './public.js';
import {studentLogin,signup,recover,reset,handleReturn} from './access.js';
import {student,classroom,remember} from './student.js';
import {partner} from './partner.js';
import {findTracks,byId,syncCatalog} from './data.js';
import {ic,esc,link,msg} from './ui.js';
import {has,save,rest,restoreStudy} from './service.js';
const $=s=>document.querySelector(s),main=$('main'),nav=$('#nav'),menu=$('#menu'),dialog=$('#search-dialog'),form=$('#search-form'),input=form.elements.q;
document.querySelectorAll('[data-ic]').forEach(i=>i.innerHTML=ic(i.dataset.ic));
function closeMenu(){nav.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','فتح القائمة');}
menu.onclick=()=>{const open=!nav.classList.contains('open');nav.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'إغلاق القائمة':'فتح القائمة');};
document.addEventListener('click',e=>{if(!e.target.closest('.site-head')||e.target.closest('nav a'))closeMenu();const btn=e.target.closest('[data-password]');if(!btn)return;const field=btn.parentElement.querySelector('input'),show=field.type==='password';field.type=show?'text':'password';btn.setAttribute('aria-label',show?'إخفاء كلمة المرور':'إظهار كلمة المرور');btn.setAttribute('aria-pressed',String(show));});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open')){closeMenu();menu.focus();}});
function quick(){const list=findTracks(input.value);$('#quick').innerHTML=list.length?list.map(t=>`<a href="/#course-${t.id}">${ic(t.icon)}<span>${t.name}<small lang="en" dir="ltr">${t.en}</small></span>${ic('chev',15)}</a>`).join(''):'<p class="soft">لا توجد نتائج مطابقة.</p>';}
$('#search-open').onclick=()=>{closeMenu();input.value='';quick();dialog.showModal();input.focus();};$('#search-close').onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog||e.target.closest('a'))dialog.close();};input.oninput=quick;
form.onsubmit=e=>{e.preventDefault();dialog.close();location.href='/#catalog'+(input.value?'?q='+encodeURIComponent(input.value.trim()):'');};
$('.skip').onclick=e=>{e.preventDefault();main.focus();main.scrollIntoView();};
function sync(){const a=$('#account-link'),on=has('student');a.href=on?'/#student':'/#login';a.querySelector('span').textContent=on?'حسابي':'تسجيل الدخول';}
window.addEventListener('qy-session',sync);
const {campus,content,...publicRoutes}=urls;
const labels={...publicRoutes,join:'التسجيل في دورة',trial:'تجربة الدورات',home:'مسارات التعلّم المهني',catalog:'دليل المسارات',login:'دخول الطالب',register:'إنشاء حساب',student:'بوابة الطالب',classroom:'الدورة التعليمية',partner:'بوابة الشركاء',about:'عن الأكاديمية',help:'مركز المساعدة',recover:'استعادة كلمة المرور',reset:'كلمة المرور الجديدة',privacy:'الخصوصية',pricing:'رسوم الدورة',opportunity:'برنامج الشركاء'};
let seq=0;
async function render(focus=false){
 const ticket=++seq;sync();closeMenu();if(dialog.open)dialog.close();const [raw,params='']=location.hash.slice(1).split('?'),q=new URLSearchParams(params);
 let route=raw||({partner:'partner'}[location.pathname.split('/')[1]]||'home');
 const openActivation=route==='activate'&&location.pathname.split('/')[1]==='partner';
 if(openActivation)route='partner';

 route=({dashboard:'student',courses:'classroom',network:'opportunity'}[route]||route);const track=route.startsWith('course-')?byId(route.slice(7)):null;
 if(route==='enroll'){remember(q.get('track'));route=has('student')?'student':'register';}
 const cardRoute=route==='classroom';
 if(cardRoute&&!has('student')){await restoreStudy();if(ticket!==seq)return;sync();}
 if(route==='login'&&has('student'))route='student';if(['student','classroom'].includes(route)&&!has('student'))route='login';
 document.title=(track?.name||labels[route]||'الأكاديمية')+' | أكاديمية QY';
 nav.querySelectorAll('a').forEach(a=>{if(a.hash==='#'+(track?'catalog':route))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 main.firstElementChild?.dispatchEvent(new Event('qy-leave'));const el=document.createElement('div');main.replaceChildren(el);window.scrollTo(0,0);if(focus)main.focus({preventScroll:true});
 try{
 if(['faculty','faculty-register','faculty-login','live','support','room'].includes(route)){await education(el,route,q);return;}
 if(route==='welcome'||route==='coach'){document.title=(route==='coach'?'المدرّب':'مكتب الاستقبال')+' | أكاديمية QY';return await (await import('../apps/staff/view.js')).workspace(el,route==='coach'?'coach':'host');}
 if(route==='home'){home(el);return;}
 if(track||route==='catalog'){
  await syncCatalog(rest).catch(()=>{});
  if(ticket!==seq)return;
 }
 if(track)return detail(el,track.id);switch(route){
 case 'trial':return (await import('./trial.js')).trial(el);
 case 'catalog':return catalog(el,q.get('q')||'');case 'about':case 'help':case 'pricing':case 'privacy':case 'opportunity':return info(el,route);
 case 'join':await signup(el);break;case 'register':await signup(el,q.get('invite'));break;case 'recover':return recover(el);case 'reset':return reset(el);case 'login':return studentLogin(el,cardRoute?'classroom':'student');case 'student':await student(el);break;case 'classroom':await classroom(el);break;case 'partner':await partner(el,openActivation);break;default:missing(el);}
 }catch(e){if(ticket!==seq)return;if(e.status===401&&(['student','classroom','faculty','faculty-register','faculty-login','live','support','room'].includes(route))){save('student',null);studentLogin(el,route.startsWith('faculty')||route==='room'?'faculty':['live','support','classroom'].includes(route)?route:'student');msg(el.querySelector('[role=status]'),'انتهت الجلسة. سجّل الدخول مجدداً.',true);return;}
 el.innerHTML=`<section class="container narrow section"><h1>تعذر تحميل الصفحة</h1><p role="alert">${esc(e.message)}</p><div class="actions"><button class="btn primary" id="retry">إعادة المحاولة</button>${link('/#home','الرئيسية','outline')}</div></section>`;el.querySelector('#retry').onclick=()=>render();}
}
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
window.addEventListener('hashchange',()=>render(true));window.addEventListener('qy-render',()=>render());
datesLoop();
const help=document.createElement('a');
help.href='/#welcome';help.className='qy-concierge';help.textContent='سارة · الاستقبال';
function showHelp(){help.hidden=!['','#home','#help','#about','#pricing','#catalog','#register','#login'].includes(location.hash.split('?')[0])||location.pathname.startsWith('/partner');}
showHelp();window.addEventListener('hashchange',showHelp);document.body.append(help);
function measure(fault){
 const key=location.hash.slice(1).split('?')[0]||'home';
 const route=['home','catalog','classroom','partner','login','student','register'].includes(key)?key:'other';
 rest('rpc/qy_staff_inbox',undefined,'POST',{op:'pulse',d:{route,ms:Math.round(performance.getEntriesByType('navigation')[0]?.duration||0),fault}}).catch(()=>{});
}
window.addEventListener('load',()=>setTimeout(()=>measure('no'),0),{once:true});
window.addEventListener('error',()=>measure('yes'),{once:true});
handleReturn().then(()=>render()).catch(async e=>{await render();msg(main.querySelector('[role=status]'),e.message,true);});
