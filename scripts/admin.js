import {managePayments,providerName,showInvoice} from './billing.js';
import {reviewNames} from './study.js';
import {mountFinance} from './finance.js';
import {mountContentAdmin} from './content-admin.js';
import {auth,field,pass,feedback,bind,msg,opts,esc,ic,crumb,kicker,loading} from './ui.js';
import {historyRows,num,pager} from './partner-view.js';
import {partnerCall,signIn,has,save,token,logout,filter,rest,http,userInfo} from './service.js';
import {statusText,simplify,byId} from './data.js';
async function verify(t,uid){if(!(await rest('qy_admins'+filter(uid)+'&select=user_id',t)).length)throw Error('الحساب لا يملك صلاحية دخول الإدارة.');}
export async function admin(el){
 if(has('admin'))return panel(el);
 el.innerHTML=auth('دخول الإدارة','استخدم حساب الإدارة لمراجعة وثائق الطلاب وطلبات الدورات.',`<form class="stack">${field('بريد الإدارة','email','email','required dir="ltr" autocomplete="username"')}${pass('كلمة المرور')}<button class="btn primary" type="submit">دخول الإدارة</button>${feedback}</form>`,'admin');
 bind(el.querySelector('form'),async d=>{const a=await signIn(d.get('email'),d.get('password'));await verify(a.access_token,a.user.id);save('admin',a);await panel(el);});
}
async function panel(el){
 el.innerHTML=loading;const t=await token('admin'),u=await userInfo(t);await verify(t,u.id);if(!el.isConnected)return;
 el.innerHTML=`<section class="container page">${crumb('إدارة القبول')}<div class="row"><div>${kicker('QY MANAGEMENT')}<h1>إدارة القبول</h1></div><div class="actions"><button class="btn outline" id="refresh">تحديث</button><button class="btn outline" id="out">خروج</button></div></div><div class="stats"></div><details id="payment-panel" class="panel admin-network"><summary>المدفوعات ووسائل الاستلام في اليمن</summary><div id="payment-setup"></div></details><div class="panel"><h2>طلبات الدورات</h2><div class="toolbar"><label class="search-input">${ic('search')}<input type="search" id="q" placeholder="ابحث بالدورة أو معرف الطالب" aria-label="بحث في الطلبات"></label><label class="field"><select id="state" aria-label="حالة الطلب">${opts([['','كل الحالات'],['pending','قيد المراجعة'],['approved','معتمد'],['rejected','مرفوض']])}</select></label></div>${feedback}<div id="requests"></div></div><details class="panel admin-network" id="net-report"><summary>عمولات الشركاء</summary><div id="net-totals" aria-live="polite"></div></details><details class="panel admin-network" id="operations"><summary>الأعضاء والسحب وسجل الإدارة</summary><div id="finance"></div></details><details class="panel admin-network" id="content-panel"><summary>إدارة المحتوى التعليمي</summary><div id="content-admin"></div></details><dialog id="document" aria-labelledby="doc-label"><div class="row"><h2 id="doc-label">وثيقة الطالب</h2><button class="icon-btn" aria-label="إغلاق">${ic('close')}</button></div><img alt="الوثيقة المحددة"></dialog></section>`;
 const $=s=>el.querySelector(s),dlg=$('#document'),status=$('[role=status]');let rows=[],url='';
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
 function draw(){
 const counts=[['إجمالي الطلبات',rows.length],...['pending','approved','rejected'].map(s=>[statusText(s),rows.filter(r=>r.status===s).length])];
 $('.stats').innerHTML=counts.map(([n,c])=>`<div><span>${n}</span><strong>${c.toLocaleString('ar')}</strong></div>`).join('');
 const q=simplify($('#q').value),state=$('#state').value;const list=rows.filter(r=>(!state||r.status===state)&&simplify([r.course,r.user_id,providerName(r.payment_provider),byId(r.specialty)?.name].join(' ')).includes(q));
 $('#requests').innerHTML=list.length?list.map(r=>`<article class="request" data-id="${esc(r.user_id)}"><div class="row"><h3>${esc(r.course)}</h3><span class="pill">${statusText(r.status)}</span></div><p>معرّف الطالب <bdi>${esc(r.user_id)}</bdi></p><p>سعر الدورة · ${r.quoted_usd==null?'راجع الفاتورة':esc(r.quoted_usd)+' دولاراً'} · مزوّد التحويل · ${esc(providerName(r.payment_provider||r.payment_method))}</p><div class="actions"><button type="button" class="btn outline" data-bill>الفاتورة</button>${[['receipt','سند التحويل'],['id','الهوية'],['selfie','الصورة الشخصية']].map(([k,label])=>`<button class="btn outline" data-doc="${k}">${label}</button>`).join('')}</div><div class="actions">${[['approved','قبول الطلب'],['rejected','رفض الطلب'],['pending','إعادة للمراجعة']].filter(([k])=>k!==r.status).map(([k,label])=>`<button class="btn ${k==='approved'?'primary':'outline'}" data-status="${k}">${label}</button>`).join('')}${r.status==='approved'?'<button type="button" class="btn outline" data-certificate>التقدّم والشهادة</button>':''}</div><section data-invoice hidden></section><div data-names hidden></div></article>`).join(''):'<div class="empty"><h3>لا توجد طلبات مطابقة</h3><p>تظهر الطلبات هنا عند إرسال الطلاب طلبات الاشتراك.</p></div>';
 }
 async function reload(){rows=await rest('qy_course_requests?select=user_id,course,specialty,status,payment_method,payment_provider,created_at,quoted_usd&order=created_at.desc',await token('admin'));if(el.isConnected)draw();}
 $('#q').oninput=draw;$('#state').onchange=draw;
 $('#refresh').onclick=async()=>{try{await reload();await report();}catch(error){msg(status,error.message,true);}};$('#out').onclick=async()=>{release();await logout('admin');await admin(el);};
 $('#requests').onclick=async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const id=b.closest('[data-id]').dataset.id,row=rows.find(r=>r.user_id===id);const next=b.dataset.status;
 if(next&&!confirm(next==='approved'?'هل راجعت سند دفع رسوم الدورة وتؤكد اعتماد الشراء؟ ستُحدَّث مستويات الشركاء المرتبطة تلقائياً.':'هل تريد تنفيذ «'+b.textContent+'» لهذا الطلب؟ ستُسوّى العمولات المرتبطة تلقائياً.'))return;
 b.disabled=true;try{if(b.hasAttribute('data-bill')){
 const slot=b.closest('[data-id]').querySelector('[data-invoice]');
 slot.hidden=!slot.hidden;b.textContent=slot.hidden?'الفاتورة':'إغلاق الفاتورة';
 if(slot.hidden)slot.replaceChildren();else await showInvoice(slot,id);return;
 }if(b.hasAttribute('data-certificate')){await reviewNames(b.closest('[data-id]'),id);return;}const access=await token('admin');if(b.dataset.doc){const n=b.dataset.doc,path=n==='receipt'?'qy-receipts/'+id+'/receipt.jpg':'qy-identity/'+id+'/'+n+'.jpg';const res=await http('/storage/v1/object/authenticated/'+path,{token:access,raw:true});const blob=await res.blob();if(!el.isConnected)return;release();url=URL.createObjectURL(blob);dlg.querySelector('img').src=url;$('#doc-label').textContent=b.textContent;dlg.showModal();}
 else if(next){const changed=await rest('qy_course_requests'+filter(id)+'&status=eq.'+encodeURIComponent(row.status),access,'PATCH',{status:next});await reload();await report();msg(status,changed.length?'تم تحديث حالة الطلب.':'تغيّرت الحالة أثناء المراجعة. تم تحميل آخر تحديث.');}}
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
 await reload();
}
