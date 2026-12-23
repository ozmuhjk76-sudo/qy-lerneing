import {mountFinance} from '../partners/finance.js';
import {crumb,esc,feedback,ic,loading,msg} from '../../scripts/ui.js';
import {partnerCall,token,logout} from '../../scripts/service.js';
import {PRODUCTION} from '../../scripts/config.js';
import {historyRows,num,pager,planExplorer,sideLabel,symbol,wirePlan} from '../partners/templates.js';

const labels={open:'مقعد متاح',registered:'بانتظار طلب الدورة',pending:'الشراء قيد المراجعة',rejected:'لم يُعتمد الشراء',approved:'شراء معتمد'};
function meter(name,amount,target){
  return `<div class="net-meter"><span>الفرع ${name}</span><b>${num(amount)} من ${num(target)}</b><progress aria-label="تقدّم الفرع ${name}" value="${amount}" max="${target}"></progress></div>`;
}
function header(info){
  const n=info.network,p=n.progress;
  return `<section class="net-hero office-hero"><div class="net-lead"><p class="net-eyebrow">${symbol('branch',18)} برنامج شركاء أكاديمية QY</p><h1>مكتب الشريك</h1><p>عضويتك <bdi class="member-code">${esc(info.member)}</bdi></p></div>
    <div class="balance-card"><span>${symbol('coins')} صافي العمولات المحتسبة</span><strong>${num(n.earned)} <small>ريال يمني</small></strong><span>المستويات المكتملة · ${num(n.level)}</span></div></section>
    <div class="net-stats"><article><span>${ic('book')}الدورات المعتمدة في شجرتك</span><strong>${num(p.right+p.left)}</strong><p>يمين ${num(p.right)} <i></i> يسار ${num(p.left)}</p></article>
    <article><span>${symbol('branch')}المستوى التالي</span><strong>${num(n.level+1)}</strong><p>اكتمال ${num(p.target)} في كل فرع</p></article>
    <article><span>${symbol('coins')}مكافأة المستوى</span><strong>١٤٬٠٠٠ <small>ر.ي</small></strong><p>عن اكتمال التفرّع في الجهتين</p></article></div>`;
}
function branchCard(side,b,own){
 const available=own&&b.ticket&&b.state==='open';
 const canOpen=b.code&&(b.partner||b.expandable);
 return `<article class="branch-card ${side}"><div class="branch-label"><span>${symbol('branch',17)} الفرع ${side==='right'?'الأيمن':'الأيسر'}</span><i class="state-dot ${esc(b.state)}" aria-hidden="true"></i></div>
 <div class="branch-person">${ic(b.partner?'team':'user',22)}<div><b>${b.code?'<bdi>'+esc(b.code)+'</bdi>':b.state==='open'?'مقعد مفتوح':'طالب مسجّل'}</b><small>${esc(labels[b.state]||'قيد المراجعة')}</small></div></div>
 <div class="branch-actions">${available?`<button class="btn primary" data-copy="${side}">${symbol('link',16)} نسخ رابط ${sideLabel(side)}</button>`:''}
 ${canOpen?`<button class="net-text" data-focus="${esc(b.code)}">عرض التفرّع ${ic('chev',14)}</button>`:''}
 ${own&&b.ticket?`<button class="net-text subtle" data-renew="${side}">${available?'تجديد الرابط':'تحرير المقعد'}</button>`:''}</div></article>`;
}
function tree(info){
 const n=info.network;
 return `<div class="net-workgrid"><section class="net-panel family"><div class="net-heading"><span class="net-icon">${symbol('branch')}</span><div><h2>شجرة الفريق</h2><p>${n.own?'شارك رابط الجهة التي تريد دعوة طالب إليها.':'تستعرض الآن الفرعين المباشرين لهذه العضوية.'}</p></div></div>
 ${n.own?'':`<div class="tree-nav"><button class="net-text" data-focus="${esc(n.parent||info.member)}">الرجوع مستوى واحداً</button><button class="net-text" data-focus="${esc(info.member)}">العودة إلى شجرتي</button></div>`}
 <div class="tree-origin"><span class="tree-avatar">${symbol('crown',21)}</span><div><small>${n.own?'عضويتك':'عضوية الفريق'}</small><bdi>${esc(n.focus)}</bdi></div></div><div class="tree-wire" aria-hidden="true"></div>
 <div class="branch-pair">${branchCard('right',n.branches.right,n.own)}${branchCard('left',n.branches.left,n.own)}</div><div id="copy-fallback" hidden><label class="field">رابط الدعوة<input readonly dir="ltr" aria-label="رابط الدعوة للنسخ"></label></div>
 </section><section class="net-panel next-level"><span class="net-icon">${ic('compass',23)}</span><h2>تقدّم المستوى ${num(n.level+1)}</h2><p>الدورات المعتمدة في الأماكن المطلوبة لهذا المستوى.</p>
 ${meter('الأيمن',n.progress.nextRight,n.progress.target)}${meter('الأيسر',n.progress.nextLeft,n.progress.target)}
 <p class="net-note">تظهر مشتريات المستويات الأعمق في تقدّمها عندما يكتمل المستوى الحالي.</p></section></div>`;
}
function ledger(data,page){
 return `<section class="net-panel"><div class="net-heading"><span class="net-icon">${symbol('history')}</span><div><h2>سجل العمولات</h2><p>كل استحقاق أو تسوية عند تغيّر اعتماد شراء مؤهّل.</p></div></div>
 ${data.history.length?`<ul class="journal">${historyRows(data.history)}</ul>`:'<div class="net-empty">'+symbol('coins',27)+'<h3>لا توجد حركات حتى الآن</h3><p>يظهر أول استحقاق عند اعتماد دورة في الفرع الأيمن وأخرى في الفرع الأيسر.</p></div>'}
 ${pager('history',page,data.eventCount,10)}</section>`;
}
function direct(info){
 return `<section class="net-panel"><div class="net-heading"><span class="net-icon">${ic('team')}</span><div><h2>الدعوات برقم العضوية</h2><p>المسجّلون برقم دعوتك · ${num(info.total)}. تُحدَّد جهة الدعوة من رابط الفرع عند التسجيل.</p></div></div>
 ${info.team.length?`<ul class="direct-list">${info.team.map(code=>`<li>${ic('user',17)}<bdi>${esc(code)}</bdi></li>`).join('')}</ul>`:'<p class="net-empty">لم يُسجَّل طلاب برقم دعوتك حتى الآن.</p>'}${pager('direct',info.page,info.total,info.perPage)}</section>`;
}

export async function mountOffice(el,onSignOut){
 let info,focus=null,historyPage=0,directPage=0,tab='tree',serial=0;
 const tabs=[['tree','شجرة الفريق','branch'],['wallet','المحفظة','coins'],['history','سجل العمولات','history'],['direct','الدعوات','team'],['plan','طريقة الاحتساب','book']];
 const $=s=>el.querySelector(s);
 el.innerHTML=loading;
 function current(){
   if(tab==='wallet')return '';
   return tab==='tree'?tree(info):tab==='history'?ledger(info.network,historyPage):tab==='direct'?direct(info):planExplorer();
 }
 function draw(){
   el.innerHTML=`<section class="container page partner-page"><div class="office-nav">${crumb('مكتب الشريك')}<div><button class="net-text" data-refresh>${symbol('history',16)} تحديث</button><button class="net-text" data-out>خروج</button></div></div>${header(info)}
   <nav class="net-tabs" aria-label="أقسام مكتب الشريك">${tabs.map(([id,label,icon])=>`<button type="button" data-tab="${id}" aria-pressed="${tab===id}">${symbol(icon,18)}${label}</button>`).join('')}</nav>
   ${feedback}<div id="net-body">${current()}</div></section>`;wirePlan(el);if(tab==='wallet')mountFinance($('#net-body'),'partner');
 }
 async function load(){
   const id=++serial;
   const result=await partnerCall('office',{focus,historyPage,page:directPage},await token('partner'));
   if(!el.isConnected||id!==serial)return;
   info=result;draw();
 }
 async function handleError(error){
   if(!el.isConnected)return;
   if([401,403].includes(error.status)){await onSignOut(error.message);return;}
   const status=$('[role=status]');if(info&&status)msg(status,error.message,true);else throw error;
 }
 el.onclick=async event=>{
   const b=event.target.closest('button');if(!b||b.disabled)return;
   const d=b.dataset;
   try{
     if(b.closest('.money-view'))return;
     if(d.out!==undefined){await logout('partner');await onSignOut();return;}
     if(d.tab){tab=d.tab;draw();el.querySelector('[data-tab="'+tab+'"]').focus({preventScroll:true});return;}
     if(d.copy){
       const url=PRODUCTION+'/#register?invite='+encodeURIComponent(info.network.branches[d.copy].ticket);
       try{await navigator.clipboard.writeText(url);msg($('[role=status]'),'تم نسخ رابط الفرع '+(d.copy==='right'?'الأيمن':'الأيسر')+'.');}
       catch{const fallback=$('#copy-fallback');fallback.hidden=false;const entry=fallback.querySelector('input');entry.value=url;entry.focus();entry.select();msg($('[role=status]'),'اضغط مطولاً على الرابط لنسخه.');}return;
     }
     if(d.renew){
       const branch=info.network.branches[d.renew],open=branch.state==='open';
       const question=open?'تجديد رابط هذه الجهة؟ ستتوقف النسخة السابقة من الرابط.':'تحرير هذه الجهة؟ سيبقى حساب الطالب ودورته، وتُلغى صلته بهذا المقعد.';
       if(!window.confirm(question))return;
       b.disabled=true;
       await partnerCall('renew',{ticket:branch.ticket},await token('partner'));await load();msg($('[role=status]'),'أصبح رابط الدعوة الجديد جاهزاً.');return;
     }
     if(d.page){if(d.page==='history')historyPage=Number(d.number);else directPage=Number(d.number);}
     else if(d.focus){focus=d.focus===info.member?null:d.focus;}
     else if(d.refresh===undefined)return;
     b.disabled=true;await load();
   }catch(error){await handleError(error);}finally{b.disabled=false;}
 };
 try{await load();}catch(error){await handleError(error);}
}
