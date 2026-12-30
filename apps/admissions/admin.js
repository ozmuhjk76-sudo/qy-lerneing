import {connectDocs} from '../campus/models.js';
import {bindRetry} from './documents.js';
import {portraitButton,requestCard,openRefusal,decide,teams} from '../admissions/review.js';
import {managePayments,providerName,showInvoice} from '../billing/views.js';
import {reviewNames} from '../learning/progress.js';
import {mountFinance} from '../partners/finance.js';
import {mountContentAdmin} from '../learning/admin.js';
import {auth,field,pass,feedback,bind,msg,opts,esc,ic,crumb,kicker,loading} from '../../scripts/ui.js';
import {historyRows,num,pager} from '../partners/templates.js';
import {canManage,partnerCall,signIn,has,save,token,logout,filter,rest,http,userInfo} from '../../scripts/service.js';
import {statusText,simplify,byId} from '../../scripts/data.js';
async function verify(t,uid){if(!await canManage(t,uid))throw Error('الحساب لا يملك صلاحية دخول الإدارة.');}
async function leave(){
 await logout('student');
 location.replace('/#home');
}
export async function admin(el,owner){
 if(!owner?.email)throw Error('الصفحة غير متاحة');
 if(has('admin'))return panel(el);
 el.innerHTML=auth('تأكيد الدخول','أعد إدخال كلمة مرور حسابك لفتح مساحة الإدارة.',`<form class="stack"><input autocomplete="username" type="hidden" name="email" value="${esc(owner.email)}">${pass('كلمة المرور')}<button class="btn primary" type="submit">فتح مساحة الإدارة</button>${feedback}</form>`,'admin');
 bind(el.querySelector('form'),async d=>{
  const a=await signIn(owner.email,d.get('password'));
  if(!el.isConnected||a.user.id!==owner.id)throw Error('تعذر تأكيد الحساب.');
  await verify(a.access_token,a.user.id);
  if(!el.isConnected)return;
  save('admin',a);
  window.dispatchEvent(new Event('qy-render'));
 });
}
async function panel(el){
 el.innerHTML=loading;const t=await token('admin'),u=await userInfo(t);await verify(t,u.id);if(!el.isConnected)return;
 const [route,query]=location.hash.slice(1).split('?');
 if(route==='payments')return (await import('../billing/desk.js')).desk(el,query);
 if(route==='reports')return (await import('../../admin/overview.js')).overview(el);
 if(route==='meeting')return (await import('../staff/meeting.js')).meeting(el);
 if(route==='staff')return (await import('../staff/view.js')).workspace(el,'dev',true);
 if(route==='enroll')return (await import('../partners/enroll.js')).enrollment(el);
 if(route==='binary'){const {manager}=await import('../partners/admin.js');return manager(el);}
 if(['campus','support','room','content'].includes(route)){
  const {adminPage}=await import('../campus/urls.js');return adminPage(el,route,new URLSearchParams(query));
 }
 if(location.hash==='#teams'){
  el.innerHTML='<section class="container page admissions"><div class="row"><strong dir="ltr">QY · PARTNERS</strong><div class="actions"><button class="btn outline" id="refresh">تحديث</button><button class="btn outline" id="out">خروج</button></div></div><div id="roster"></div></section>';
  el.querySelector('#out').onclick=async()=>{await leave();};
  el.querySelector('#refresh').onclick=()=>window.dispatchEvent(new Event('qy-render'));
  teams(el.querySelector('#roster'),await rest('rpc/qy_admin_roster',t,'POST',{}));return;
 }
 el.innerHTML=`<section class="container page admissions"><header class="hq-banner"><small>QY LERNEING</small><div class="row"><h1>إدارة الأكاديمية</h1><div class="actions"><button class="btn light" id="refresh">تحديث</button><button class="btn light" id="out">خروج</button></div></div></header>
 <nav class="route-grid" aria-label="خدمات الإدارة">${[['payments','الأقساط والعمولات والحظر'],['reports','الأداء والتحصيل'],['requests','قبول الطلاب'],['content','الدروس والملفات'],['campus','التدريس والشهادات'],['meeting','غرفة الاجتماعات'],['support','الشكاوى والاستفسارات'],['enroll','طلبات الشراكة'],['teams','سجل الدعوات'],['binary','الشركاء والعمولات'],['staff','فريق العمل']].map(([path,label])=>`<a href="/admin/#${path}">${label}</a>`).join('')}</nav>
 <div id="overview"></div><h2 id="request-title">حالة طلبات القبول</h2><div class="stats"></div><details id="payment-panel" class="panel admin-network"><summary>المدفوعات ووسائل الاستلام في اليمن</summary><div id="payment-setup"></div></details><div class="panel"><h2>طلبات الدورات</h2><div class="toolbar"><label class="search-input">${ic('search')}<input type="search" id="q" placeholder="الاسم أو العضوية أو الدورة" aria-label="بحث في الطلبات"></label><label class="field"><select id="state" aria-label="حالة الطلب">${opts([['','كل الحالات'],['incomplete','دون وثائق'],['pending','قيد المراجعة'],['approved','معتمد'],['rejected','مرفوض']])}</select></label></div>${feedback}<div id="requests"></div></div><details class="panel admin-network" id="net-report"><summary>الأرشيف السابق للعمولات</summary><div id="net-totals" aria-live="polite"></div></details><details class="panel admin-network" id="operations"><summary>الأعضاء والسحب وسجل الإدارة</summary><div id="finance"></div></details><details class="panel admin-network" id="content-panel"><summary>إدارة المحتوى التعليمي</summary><div id="content-admin"></div></details><dialog id="document" aria-labelledby="doc-label"><div class="row"><h2 id="doc-label">وثيقة الطالب</h2><button class="icon-btn" aria-label="إغلاق">${ic('close')}</button></div><img alt="الوثيقة المحددة"></dialog></section>`;
 import('../staff/reminder.js').then(x=>{if(el.isConnected)x.reminders(el);}).catch(()=>{});
 const $=s=>el.querySelector(s),dlg=$('#document'),status=$('[role=status]');let rows=[],url='';
 const overview=()=>import('../../admin/overview.js').then(m=>{if(el.isConnected)return m.overview($('#overview'),true);}).catch(()=>{});
 overview();
 let netPage=0,reportSequence=0;
 async function report(){
   const root=$('#net-report'),box=$('#net-totals');if(!root.open)return;
   const seq=++reportSequence;
   try{
     const r=await partnerCall('admin_network',{page:netPage},await token('admin'));
     if(!el.isConnected||seq!==reportSequence)return;
     box.innerHTML=`<div class="net-stats">${[['الشركاء المفعّلون',r.partners],['دورات معتمدة في الشجرة',r.sales],['صافي العمولات بالريال اليمني',r.earned]].map(([n,v])=>'<article><span>'+n+'</span><strong>'+num(v)+'</strong></article>').join('')}</div>${r.history.length?'<ul class="journal">'+historyRows(r.history)+'</ul>':'<p>لا توجد عمولات محتسبة حتى الآن.</p>'}${pager('admin',netPage,r.eventCount,10)}`;
   }catch(error){if(seq===reportSequence)box.textContent=error.message;}
 }
 $('#net-report').ontoggle=report;
 $('#net-totals').onclick=e=>{const b=e.target.closest('[data-page="admin"]');if(b){netPage=Number(b.dataset.number);report();}};
 function release(){if(url)URL.revokeObjectURL(url);url='';dlg.querySelector('img').removeAttribute('src');}
 dlg.querySelector('button').onclick=()=>dlg.close();dlg.onclose=release;el.addEventListener('qy-leave',release,{once:true});
 const portraits=new Map();
 el.addEventListener('qy-leave',()=>{for(const src of portraits.values())URL.revokeObjectURL(src);portraits.clear();},{once:true});
 async function showPortrait(img){
  const id=img.closest('[data-id]').dataset.id;
  try{
   if(!portraits.has(id)){
    const r=await http('/storage/v1/object/authenticated/qy-portraits/'+id+'/portrait.jpg',{token:await token('admin'),raw:true});
    const file=await r.blob();
    if(!img.isConnected||!file.type.startsWith('image/'))return;
    portraits.set(id,URL.createObjectURL(file));
   }
   img.src=portraits.get(id);img.hidden=false;
  }catch{img.hidden=true;}
 }
 function draw(){
 const counts=[['إجمالي الطلبات',rows.length],...['pending','approved','rejected'].map(s=>[statusText(s),rows.filter(r=>r.status===s).length])];
 $('.stats').innerHTML=counts.map(([n,c])=>`<div><span>${n}</span><strong>${c.toLocaleString('ar')}</strong></div>`).join('');
 const q=simplify($('#q').value),state=$('#state').value;const list=rows.filter(r=>(!state||r.status===state)&&simplify([r.name,r.member,r.course,r.user_id,providerName(r.payment_provider),byId(r.specialty)?.name].join(' ')).includes(q));
 $('#requests').innerHTML=list.length?list.map(r=>r.identity?requestCard(r):`<article class="request" data-id="${esc(r.user_id)}"><h3>${esc(r.name)} · <bdi>${esc(r.member)}</bdi></h3><p>لم يرسل وثائق الهوية بعد.</p>${portraitButton(r)}</article>`).join(''):'<div class="empty"><h3>لا توجد طلبات مطابقة</h3><p>تظهر الطلبات هنا عند إرسال الطلاب طلبات الاشتراك.</p></div>';
 for(const img of el.querySelectorAll('img[data-portrait]'))showPortrait(img);
 connectDocs($('#requests'),'admin');bindRetry($('#requests'));
 }
 async function reload(){
 const people=await rest('rpc/qy_admin_roster',await token('admin'),'POST',{});
 rows=people.map(p=>({...p,status:p.status||p.identity?.status||"incomplete"})).sort((a,b)=>new Date(b.identity?.revised_at||b.identity?.created_at||b.registered)-new Date(a.identity?.revised_at||a.identity?.created_at||a.registered));
 if(el.isConnected)draw();
 }
 if(route==='requests')$('#q').value=new URLSearchParams(query).get('member')||'';
 $('#q').oninput=draw;$('#state').onchange=draw;
 $('#refresh').onclick=async()=>{try{await reload();overview();await report();}catch(error){msg(status,error.message,true);}};$('#out').onclick=async()=>{release();await leave();};
 $('#requests').onclick=async e=>{const b=e.target.closest('button');if(!b||b.disabled||b.dataset.asset||b.dataset.resend)return;const id=b.closest('[data-id]').dataset.id,row=rows.find(r=>r.user_id===id);const next=b.dataset.status;
 if(b.hasAttribute('data-reject')){openRefusal(b);return;}
 b.disabled=true;try{if(b.hasAttribute('data-bill')){
 const slot=b.closest('[data-id]').querySelector('[data-invoice]');
 slot.hidden=!slot.hidden;b.textContent=slot.hidden?'الفاتورة':'إغلاق الفاتورة';
 if(slot.hidden)slot.replaceChildren();else await showInvoice(slot,id);return;
 }if(b.hasAttribute('data-certificate')){await reviewNames(b.closest('[data-id]'),id);return;}const access=await token('admin');if(b.dataset.doc){const n=b.dataset.doc,path=n==='portrait'?'qy-portraits/'+id+'/portrait.jpg':(n==='receipt'?'qy-receipts/':'qy-identity/')+(row.identity?.latest_files?.[n]||id+'/'+n+'.jpg');const res=await http('/storage/v1/object/authenticated/'+path,{token:access,raw:true});const blob=await res.blob();if(!el.isConnected)return;release();url=URL.createObjectURL(blob);dlg.querySelector('img').src=url;$('#doc-label').textContent=b.textContent+' · '+row.member;dlg.showModal();}
 else if(next&&await decide(b,row,next)){await reload();overview();await report();msg(status,'تم تحديث حالة الطلب في حساب الطالب.');}}
 catch(err){msg(status,err.message,true);}finally{b.disabled=false;}};
 $('#payment-panel').ontoggle=()=>{if($('#payment-panel').open)managePayments($('#payment-setup'));};
 $('#operations').ontoggle=()=>{if($('#operations').open)mountFinance($('#finance'),'admin');};
 let contentLoaded=false;
 $('#content-panel').ontoggle=async()=>{
  if(!$('#content-panel').open||contentLoaded)return;
  contentLoaded=true;
  const container=$('#content-admin');container.textContent='جارٍ تحميل المحتوى…';
  try{await mountContentAdmin(container);}
  catch{contentLoaded=false;container.textContent='تعذّر تحميل المحتوى. أغلق القسم وافتحه للمحاولة مرة ثانية.';}
 };
 try{await reload();}catch{msg(status,'تعذّر تحميل الطلبات. اضغط تحديث للمحاولة مجددًا.',true);}
 if(route==='requests')$('#request-title')?.scrollIntoView();
}
