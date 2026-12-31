import {rpc,graph,wire,tr,lang,money,fmt,btn,linkBtn,stat,placement,send} from './office.js';
import {project} from './projection.js';
import {mountFinance} from './finance.js';
import {esc,opts,field} from '../../scripts/ui.js';
import {rest,token} from '../../scripts/service.js';

// Keep ordinary approved tuition separate from qualified commission sales.
function tuitionMetrics(r){
 if(!Array.isArray(r?.receipts))throw Error('Missing receipt summary');
 const rows=[];
 for(const item of r.receipts){
  const currency=String(item.currency||'');
  const amount=Number(item.amount),count=Number(item.sales);
  if(!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(amount)||amount<0||!Number.isSafeInteger(count)||count<0)throw Error('Invalid receipt summary');
  rows.push([tr('فواتير مباشرة معتمدة','Approved direct invoices')+' · '+currency,fmt(count)]);
  rows.push([tr('رسوم مباشرة مسجّلة','Recorded direct tuition')+' · '+currency,fmt(amount)+' '+currency]);
 }
 const paid=Number(r.installment_usd);
 if(r.installment_usd==null||!Number.isFinite(paid)||paid<0)throw Error('Invalid installment summary');
 rows.push([tr('دفعات تقسيط معتمدة للدورات','Approved tuition installments'),fmt(paid)+' USD']);
 return (r.receipts.length?stat(rows):'<p>'+tr('لا توجد فواتير دفع مباشر معتمدة.','No approved direct invoices.')+'</p>'+stat(rows))+
  '<small>'+tr('تُعرض مبالغ السندات المعتمدة كلٌّ بعملتها، والأقساط بالدولار. هذا سجل إداري وليس تأكيدًا مصرفيًا مستقلًا، ولا يُنشئ عمولة أو مستحقًا.','Approved receipt amounts are shown in their own currencies; installments are in USD. This is an administrative record, not independent bank confirmation, and creates no commission or entitlement.')+'</small>';
}

const number=(label,k,v='',min=0,max=1000000000000)=>field(label,k,'number',`required min="${min}" max="${max}" step="1" value="${esc(v)}"`);
const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${esc(v)}">`;
const approve=label=>`<label class="check"><input name="verified" type="checkbox" required value="yes">${label}</label>`;
const form=(op,fields,label)=>`<form data-op="${op}" class="stack">${fields}${send(label)}</form>`;
function previewBudget(el,c){
 const area=el.querySelector('[data-scenario]');
 area.innerHTML=`<summary>${tr('محاكاة ميزانية العمولات','Commission budget simulator')}</summary>
 <p>${tr('ماذا يتبقى من رسوم الدورات بعد التكلفة والعمولات؟ أدخل مبالغ بالريال اليمني لتجربة الخطة المحفوظة. لا تُحفظ القيم ولا تُفعّل أي دفعات.','Enter YER amounts to model the saved plan. These inputs are never saved and do not activate payments.')}</p>
 <p><bdi>${fmt(c.first_n)} + ${fmt(c.first_n)}</bdi> · ${money(c.first_pay)} &nbsp; / &nbsp; <bdi>${fmt(c.second_n)} + ${fmt(c.second_n)}</bdi> · ${money(c.second_pay)} ${tr('إضافية','additional')}</p>
 <form class="stack"><div class="pair">
 ${number(tr('قيمة المبيعة الواحدة بالريال','Gross per sale in YER'),'gross','',1,1e9)}
 ${number(tr('التكلفة لكل مبيعة بالريال','Cost per sale in YER'),'cost','',0,1e9)}
 ${number(tr('سقف افتراضي من صافي المبيعة %','Simulated cap on net sales %'),'pct',c.cap_pct,0,99)}
 ${number(tr('احتياطي إجمالي بالريال','Total reserve in YER'),'reserve',c.reserve??0)}
 </div><button type="submit" class="btn primary">${tr('احسب النتائج','Calculate')}</button></form>
 <p class="soft">${tr('نفترض شجرة مكتملة بالترتيب من أعلى إلى أسفل، ومبيعة مستقلة لعميل خارجي في كل مقعد شاغر. يتشارك جميع المستويات سقف كل مبيعة. تتغير النتيجة باختلاف ترتيب المبيعات والاسترداد وتوزيع الفريق.','Assumes a breadth-first tree with one retail customer in each open slot. All levels share each sale’s cap. Timing, refunds and tree shape can change results.')}</p>
 <div aria-live="polite" data-estimates></div>`;
 const output=area.querySelector('[data-estimates]'),form=area.querySelector('form');
 form.oninput=()=>output.replaceChildren();
 form.onsubmit=e=>{
  e.preventDefault();
  const val=key=>Number(form.elements[key].value);
  try{
   const rows=[100,1000,10000].map(n=>project(n,val('gross'),val('cost'),val('pct'),val('reserve'),c));
   output.innerHTML=`<p class="note">${tr('أقصى مساهمة للمبيعة الواحدة','Cap per sale')} · ${money(rows[0].limit)}</p>`+
    rows.map(r=>`<article class="request"><h3>${fmt(r.n)} ${tr('شريك','partners')} · ${fmt(r.sales)} ${tr('مبيعة','sales')}</h3>`+
     stat([[tr('الصافي قبل العمولات','Net before commissions'),money(r.net)],
     [tr('ميزانية العمولات','Total cap'),money(r.budget)],[tr('العمولات المموّلة','Funded commissions'),money(r.payouts)],
     [tr('مكافآت لم يغطّها السقف','Unfunded milestones'),money(r.unfunded)],
     [tr('المتبقي بعد الاحتياطي','After payouts and reserve'),money(r.remaining)],
     [tr('المتبقي عند استنفاد السقف','After full cap and reserve'),money(r.worst)]])+
     `<p>${tr('المرحلة الأولى','Stage one')} · ${fmt(r.first)} &nbsp; ${tr('المرحلة الثانية','Stage two')} · ${fmt(r.second)}</p></article>`).join('')+
     `<p>${tr('المكافآت غير المموّلة حساب افتراضي وليست رصيدًا مستحقًا.','Unfunded milestones do not represent payable balances.')}</p>`;
  }catch{output.textContent=tr('تحقق من الأرقام وقابلية تقسيم المكافآت.','Check inputs and reward divisibility.');}
 };
}
function sale(x){
 const head=`<bdi>${esc(x.code)}</bdi> · ${esc(x.course)} · #${esc(x.invoice)}`;
 const info=`<p>${tr('المُحيل','Referrer')} ${esc(x.referrer||'—')} · ${tr('الأب','Parent')} ${esc(x.parent||'—')} · ${esc(x.side||'—')}</p>`;
 let detail=tr('تحتاج مبيعة خارجية مع إحالة سابقة للاشتراك وسند موثّق وموقع في الشجرة.','Requires an external, placed, documented sale with a prior referral.');
 if(x.refunded)detail=tr('مستردة أو ملغاة','Refunded or voided');
 else if(x.gross)detail=stat([[tr('المحصّل','Gross'),money(x.gross)],[tr('التكلفة','Costs'),money(x.costs)],[tr('السقف','Cap'),money(x.cap)],[tr('المستخدم','Allocated'),money(x.spent)]])+form('refund',hidden('target',x.code)+field(tr('مرجع الاسترداد المنفذ وسببه','Completed refund reference and reason'),'reason','text','minlength="3" maxlength="240" required'),tr('عكس النقاط والعمولات','Reverse points and awards'));
 else if(x.eligible&&x.parent)detail=form('qualify',hidden('target',x.code)+hidden('invoice',x.invoice)+number(tr('المستلم فعلاً بالريال اليمني','Received in YER'),'gross','',1)+number(tr('مجموع تكاليف البيع بالريال','Sale costs in YER'),'costs')+`<label class="check"><input type="checkbox" name="external" value="yes" required>${tr('راجعت سند عميل خارجي ودفعة فعلية مستقلة عن العضوية.','I verified the external customer payment and receipt, independent of membership.')}</label>`,tr('اعتماد المبيعة للنقاط','Qualify sale'));
 return `<details class="request"><summary>${head}</summary><p>${esc(x.reported||'—')} ${esc(x.currency)}</p>${info}${detail}</details>`;
}
async function report(){
 const rows=[['member','referrer','parent','side','active','volume_YER','left','right','used','remaining','earned','pending','approved','available','paid']];
 for(let page=0;;page++){
  const list=await rpc('admin','report',{page});
  for(const x of list)rows.push([x.member,x.referrer,x.parent,x.side,x.active,x.volume,x.l,x.r,x.used,x.r+x.l-x.used,x.wallet.earned,x.wallet.pending,x.wallet.approved,x.wallet.available,x.wallet.paid]);
  if(list.length<500)break;
 }
 const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='QY-partners.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function manager(el){
 let seq=0;
 async function draw(focus=''){
  const cur=++seq,r=await rpc('admin','admin',{focus});
  if(!el.isConnected||cur!==seq)return;
  const c=r.settings,t=r.total;
  const ready=c.cap_pct>0&&c.cap_pct<100&&t.sales>=2&&!t.debt&&t.net>t.budget+c.reserve;
  el.innerHTML=`<section class="container page binary" dir="${lang()?'ltr':'rtl'}">
   <div class="row"><a href="/admin/" class="inline">${tr('إدارة القبول','Admissions')}</a><div class="actions"><a class="btn primary" href="/admin/#enroll">${tr('طلبات الشراكة','Partner applications')}</a>${linkBtn()}${btn(tr('تصدير CSV','Export CSV'),'data-export')}${btn(tr('تحديث','Refresh'),'data-refresh')}</div></div>
   <header class="binary-banner"><div><small>QY LERNEING</small><h1>${tr('الشركاء والمبيعات','Partners & sales')}</h1></div>
   <strong>${c.live?tr('الاحتساب مفعّل','Accrual on'):tr('عرض تقديري فقط · لا استحقاق مالي','Estimate only · No payable accrual')}</strong></header>
   <section class="panel stack"><h2>${tr('الرسوم التعليمية المسجّلة','Recorded educational tuition')}</h2><div data-tuition aria-live="polite">${tr('جارٍ تحميل ملخص الفواتير…','Loading tuition summary…')}</div></section>
   <section class="panel"><h2>${tr('مالية المبيعات المؤهلة','Qualified sales')}</h2>
   <p class="note">${tr('هذه الأرقام تخص المبيعات المؤهلة لهذا القسم فقط، وليست إجمالي الرسوم التعليمية المحصّلة. ظهور الصفر هنا لا يعني عدم وجود رسوم مسجّلة. التقديرات ليست مستحقات مالية قابلة للسحب.','These figures represent only qualified sales for this section, not total collected tuition. A zero here does not mean no tuition has been recorded. Estimates are not withdrawable balances.')}</p>
   <div class="actions"><a class="btn outline" href="/admin/#payments">${tr('فتح سجل تحصيل رسوم الدورات','Open tuition receipts ledger')}</a></div>
   ${stat([[tr('عدد المبيعات','Sales'),fmt(t.sales)],[tr('الإيراد','Revenue'),money(t.gross)],[tr('المصروفات','Expenses'),money(t.costs)],[tr('صافي الإيراد','Net'),money(t.net)],[tr('الميزانية القصوى','Budget'),money(t.budget)],[tr('إجمالي العمولات','Total awards'),money(t.liability)],[tr('معلّقة','Pending'),money(t.pending)],[tr('مستحقات بعد المدفوع','Outstanding'),money(t.liability-t.paid+t.debt)],[tr('محجوز','Held'),money(t.held)],[tr('مسحوب','Paid'),money(t.paid)],[tr('عجز','Deficit'),money(t.debt)],[tr('متبقٍ بعد الاحتياطي','After reserve'),money(t.retained)]])}</section>
   <details class="panel"><summary>${tr('مراجعة المبيعات والاسترداد','Sales & refunds')} · ${r.sales.length}</summary>${r.sales.map(sale).join('')}</details>
   <details class="panel" data-scenario></details>
   <details class="panel"><summary>${tr('العمولات والتسوية','Commissions & settlement')}</summary>
   <p>${tr('المرحلتان تراكميتان. يلزم أن تنقسم المكافأة بالتساوي على مبيعات كل مرحلة. نسبة السقف تطبّق على صافي كل مبيعة عبر جميع المستويات.','Cumulative targets. Each incremental reward must split evenly among the new sales. The net cap applies across all levels.')}</p>
   ${c.live?form('pause','',tr('إيقاف الاحتساب','Pause accrual')):form('configure',`<div class="pair">
   ${number(tr('الهدف الأول لكل فرع','First per leg'),'first_n',c.first_n,1,100)}${number(tr('المكافأة الأولى','First reward'),'first_pay',c.first_pay,1)}
   ${number(tr('الهدف التراكمي الثاني','Second cumulative target'),'second_n',c.second_n,2,500)}${number(tr('المكافأة الإضافية','Additional reward'),'second_pay',c.second_pay,1)}
   ${number(tr('سقف العمولة %','Cap %'),'cap_pct',c.cap_pct,0,99)}${number(tr('احتياطي الالتزامات الأخرى','Other liabilities reserve'),'reserve',c.reserve)}</div>
   <label class="field">${tr('الدورة','Period')}<select name="cadence">${opts([['week',tr('أسبوعية','Weekly')],['month',tr('شهرية','Monthly')]],c.cadence)}</select></label>`,tr('حفظ دون تفعيل','Save without activating'))}
   ${c.live?form('settle',approve(tr('راجعت استحقاقات الفترات المنتهية بتوقيت عدن.','I reviewed completed periods in Aden time.')),tr('تسوية الفترات المغلقة','Settle closed periods')):ready?form('enable',approve(tr('راجعت الهوامش الفعلية لكل دورة والالتزامات والاحتياطي وصلاحية ميزانية العمولات.','I verified actual margins, obligations, reserve and budget.')),tr('تفعيل الاحتساب الفعلي','Enable accrual')):`<p>${tr('التفعيل يتطلب مبيعات مؤهلة وسقفاً معتمداً وميزانية كافية ومراجعة الهوامش والالتزامات.','Activation requires verified sales, a funded cap and a margin review.')}</p>`}
   ${r.cycles.map(x=>`<p>#${x.id} · ${esc(x.cutoff)}</p>`).join('')}</details>
   <details class="panel"><summary>${tr('الرتب وحجم المبيعات','Ranks & volume')}</summary>${r.ranks.map(x=>x.tier===1?'Partner':form('rank',hidden('tier',x.tier)+field(tr('الرتبة','Rank'),'label','text',`required maxlength="36" value="${esc(x.label)}"`)+`<div class="pair">${number(tr('المبيعات بالريال','Volume YER'),'minimum',x.minimum)}${number(tr('مبيعات مباشرة','Direct sales'),'direct',x.direct)}</div>`,tr('حفظ الرتبة','Save rank'))).join('')}</details>
   <details class="panel" data-monitor><summary>${tr('نقاط الشركاء وأرصدتهم','Partner points and balances')}</summary><div data-metrics></div></details>
   <details class="panel"><summary>${tr('إدارة العضويات والتسكين','Membership & placement')} · ${r.partners.length}</summary>${placement([],true)}
   ${r.partners.map(x=>`<div class="binary-line">${btn(x.code,`data-focus="${esc(x.code)}"`)}<span>${tr('المحيل','Sponsor')} ${esc(x.referrer||'—')} · ${tr('الأب','Parent')} ${esc(x.parent||'—')}</span>${form('status',hidden('target',x.code)+hidden('active',!x.active),x.active?tr('تعليق','Suspend'):tr('تفعيل','Resume'))}</div>`).join('')}</details>
   ${graph(r,true)}
   <section data-cash></section></section>`;
  const tuition=el.querySelector('[data-tuition]');
  (async()=>{
   try{
    const overview=await rest('rpc/qy_management',await token('admin'),'POST',{op:'overview'});
    if(tuition.isConnected&&cur===seq)tuition.innerHTML=tuitionMetrics(overview);
   }catch{if(tuition.isConnected&&cur===seq)tuition.textContent=tr('تعذّر تحميل الرسوم. افتح سجل التحصيل أو حدّث الصفحة.','Unable to load tuition. Open the receipts ledger or refresh.');}
  })();
  previewBudget(el,c);
  const monitor=el.querySelector('[data-monitor]'),metrics=el.querySelector('[data-metrics]');
  async function list(page){
   try{
    const rows=await rpc('admin','report',{page});
    metrics.innerHTML=rows.map(x=>`<article class="request"><strong>${esc(x.member)}</strong><p>${tr('يمين','Right')} ${fmt(x.r)} · ${tr('يسار','Left')} ${fmt(x.l)} · ${tr('المستخدم','Used')} ${fmt(x.used)} · ${tr('المتبقي','Remaining')} ${fmt(x.r+x.l-x.used)}</p><p>${tr('مبيعات','Sales')} ${money(x.volume)} · ${tr('معلّق','Pending')} ${money(x.wallet.pending)} · ${tr('معتمد','Approved')} ${money(x.wallet.approved)}</p></article>`).join('')+(page?btn(tr('السابق','Previous'),'data-turn="-1"'):'')+(rows.length===500?btn(tr('التالي','Next'),'data-turn="1"'):'');
    for(const b of metrics.querySelectorAll('[data-turn]'))b.onclick=()=>list(page+Number(b.dataset.turn));
   }catch{metrics.textContent=tr('تعذّر تحميل التقرير','Unable to load report');}
  }
  monitor.ontoggle=()=>{if(monitor.open)list(0);};
  const enable=el.querySelector('[data-op=enable]');if(enable)enable.snapshot={settings:c,snapshot:t};
  wire(el,true,draw);
  el.querySelector('[data-refresh]').onclick=()=>draw();
  el.querySelector('[data-export]').onclick=async e=>{try{await report();}catch{e.target.textContent=tr('تعذّر التصدير','Export failed');}};
  await mountFinance(el.querySelector('[data-cash]'),'admin',lang());
 }
 await draw();
}
export {manager};
