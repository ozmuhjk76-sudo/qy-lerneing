import {rest,token,logout} from '../../scripts/service.js';
import {esc,opts,bind,field,feedback} from '../../scripts/ui.js';
import {mountFinance} from './finance.js';
const lang=()=>{try{return localStorage.getItem('qy-locale')==='en';}catch{return false;}};
const tr=(a,b)=>lang()?b:a;
const fmt=v=>Number(v||0).toLocaleString(lang()?'en-US':'ar-YE');
const money=v=>fmt(v)+' '+tr('ر.ي','YER');
const rpc=async(role,op,d={})=>rest('rpc/qy_binary',await token(role),'POST',{op,d});
const btn=(label,props='',cls='outline')=>`<button type="button" class="btn ${cls}" ${props}>${esc(label)}</button>`;
const linkBtn=()=>btn(tr('English','العربية'),'data-lang');
const card=(label,val)=>`<div class="metric"><span>${esc(label)}</span><strong>${esc(val)}</strong></div>`;
const stat=items=>`<div class="metrics">${items.map(x=>card(...x)).join('')}</div>`;
function graph(data,boss=false){
 const [root]=data.tree, rows=data.tree;
 if(!root?.code)return '';
 const node=code=>{
  const child=rows.find(n=>n.code===code);
  return child?`<button class="branch-node" type="button" data-focus="${esc(code)}"><small>${child.status==='partner'?tr('شريك','Partner'):tr('عضو','Member')}</small><bdi>${esc(code)}</bdi></button>`:`<span class="branch-node free">${tr('شاغر','Open')}</span>`;
 };
 const branch=side=>{
  const child=rows.find(n=>n.code===root[side]);
  return `<div class="branch-column"><span>${side==='left'?tr('اليسار','Left'):tr('اليمين','Right')}</span>${node(root[side])}
  ${child?.status==='partner'?`<div class="sub-legs">${node(child.left)}${node(child.right)}</div>`:''}</div>`;
 };
 return `<section class="panel tree-box"><div class="row"><h2>${tr('الشجرة الثنائية','Binary tree')}</h2><div class="actions">
 ${btn('−','data-zoom="-0.15" aria-label="Zoom out"')}${btn('+','data-zoom="0.15" aria-label="Zoom in"')}
 ${data.parent?btn(tr('للأعلى','Up'),`data-focus="${esc(data.parent)}"`):''}${btn(tr('البداية','Home'),'data-focus=""')}</div></div>
 <p>${tr('اختر رقم العضوية لتصفّح الفروع. يظهر رقم العضوية فقط حفاظاً على الخصوصية.','Choose a member number to explore. Team identities are private.')}</p>
 <div class="tree-pan" dir="ltr"><div class="binary-tree">${node(root.code)}<div class="sub-legs">${branch('left')}${branch('right')}</div></div></div></section>`;
}
const line=(url,label)=>`<label class="field"><span>${label}</span><span class="promo-copy"><input dir="ltr" readonly value="${esc(url)}">${btn(tr('نسخ','Copy'),'data-copy')}</span></label>`;
const send=(label)=>`<button type="submit" class="btn primary">${esc(label)}</button>${feedback}`;
function placement(items=[],boss=false){
 const available=items.filter(x=>!x.parent);
 if(!boss&&!available.length)return '';
 return `<form class="stack" data-op="place"><h3>${tr('تسكين عضو في مقعد شاغر','Place a member in an open slot')}</h3>
 ${boss?field(tr('العضوية','Member'),'target','text','required dir=ltr placeholder="qy0002"')+field(tr('المُحيل عند غياب رابط موثّق','Referrer if no link recorded'),'referrer','text','dir=ltr placeholder="qy0001"'):`<label class="field">${tr('دعواتي غير المسكّنة','My unplaced referrals')}<select name="target" required>${opts(available.map(x=>[x.code,x.code]))}</select></label>`}
 <div class="pair">${field(tr('العضو الأب','Parent ID'),'parent','text','required dir=ltr placeholder="qy0001"')}<label class="field">${tr('الفرع','Leg')}<select name="side">${opts([['right',tr('يمين','Right')],['left',tr('يسار','Left')]])}</select></label></div>
 <small>${tr('الموقع ثابت بعد الحفظ. اختر عضواً داخل شجرتك.','Placement is permanent. Choose a parent in your tree.')}</small>${send(tr('تثبيت الموقع','Confirm placement'))}</form>`;
}
function wire(el,boss,draw){
 const role=boss?'admin':'partner';
 let zoom=1;
 for(const b of el.querySelectorAll('[data-focus]'))b.onclick=()=>draw(b.dataset.focus);
 for(const b of el.querySelectorAll('[data-zoom]'))b.onclick=()=>{
  zoom=Math.max(.65,Math.min(2,zoom+Number(b.dataset.zoom)));
  el.querySelector('.binary-tree').style.zoom=zoom;
 };
 el.querySelector('[data-lang]').onclick=()=>{try{localStorage.setItem('qy-locale',lang()?'ar':'en');}catch{}draw();};
 for(const b of el.querySelectorAll('[data-copy]'))b.onclick=async()=>{
  const f=b.previousElementSibling;f.select();
  try{await navigator.clipboard.writeText(f.value);b.textContent=tr('نُسخ','Copied');}catch{b.textContent=tr('حدّد وانسخ','Select & copy');}
 };
 for(const f of el.querySelectorAll('form[data-op]'))bind(f,async d=>{
  const op=f.dataset.op;
  if(!confirm(tr('تأكيد حفظ هذا الإجراء؟','Confirm this action?')))return;
  try{
   await rpc(role,op,{...Object.fromEntries(d),...f.snapshot});
  }catch{throw Error(tr('لم يُحفظ الإجراء. راجع الصلاحية والموقع والبيانات وحدّث الصفحة.','Not saved. Check permissions, placement and inputs, then refresh.'));}
  await draw();
 });
}
const eventLabel=kind=>({pending:'استحقاق معلّق',approved:'عمولة معتمدة',void:'إلغاء معلّق',reversal:'عكس عمولة','withdrawal.pending':'حجز سحب','withdrawal.paid':'توثيق الدفع','withdrawal.rejected':'فك حجز','withdrawal.approved':'اعتماد سحب'})[kind]||kind;
// Export a partner's own existing read-only desk snapshot. No accrual or placement changes.
function statementCSV(r,now=new Date()){
 const member=String(r?.code||'');
 if(!/^qy[0-9]{4,12}$/i.test(member)||!Array.isArray(r?.referrals)||!r.wallet)throw Error('Incomplete statement');
 const refs=r.referrals.map(x=>String(x.code||''));
 if(refs.some(code=>!/^qy[0-9]{4,12}$/i.test(code)))throw Error('Invalid referral code');
 const amount=key=>{
  const v=r.wallet[key],n=Number(v);
  if(v==null||v===''||!Number.isSafeInteger(n))throw Error('Missing or invalid balance');
  return n;
 };
 const rows=[
 [tr('كشف حساب الشريك — سجل المنصة','Partner statement — platform record')],
 [tr('رقم العضوية','Member ID'),member],
 [tr('وقت الإصدار بتوقيت عدن','Issued at Aden time'),now.toLocaleString(lang()?'en-GB':'ar-YE',{timeZone:'Asia/Aden'})],
 [tr('حالة الاحتساب المالي','Financial accrual status'),r.live?tr('مفعّل','Active'):tr('غير مفعّل','Inactive')],
 [tr('إجمالي الإحالات المباشرة','Direct referrals total'),refs.length],
 [tr('إجمالي العمولات المسجلة (تشمل المعلقة)','Total recorded commissions (including pending)'),amount('earned'),'YER'],
 [tr('العمولات المعتمدة','Approved commissions'),amount('approved'),'YER'],
 [tr('العمولات المعلقة','Pending commissions'),amount('pending'),'YER'],
 [tr('المحجوز للسحب','Held for withdrawal'),amount('held'),'YER'],
 [tr('المبالغ الموثق صرفها','Recorded paid amounts'),amount('paid'),'YER'],
 [tr('رصيد المحفظة المتاح بعد الحجز والصرف','Available balance after holds and payments'),amount('available'),'YER'],
 [tr('الإحالة لا تعني استحقاق عمولة أو تفعيل الشراكة. لا يشمل الكشف تقديرات أو أرباحًا غير مقيدة.','A referral does not mean a commission or active partnership. No projections or unbooked earnings are included.')],
 [],
 [tr('أرقام العضويات المحالة مباشرة','Directly referred member IDs')],
 ...refs.map(code=>[code])
 ];
 const cell=v=>{const s=String(v??'');return '"'+((typeof v!=='number'&&/^[\s]*[=+\-@]/.test(s))?"'"+s:s).replace(/"/g,'""')+'"';};
 return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
function downloadStatement(csv,member){
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='QY-statement-'+member.toLowerCase()+'.csv';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function mountOffice(el,leave){
 let seq=0,page=0;
 async function draw(focus=''){
  const cur=++seq;
  let r;
  try{r=await rpc('partner','desk',{focus,page});}
  catch(e){if([401,403].includes(e.status))return leave(tr('تحقّق من حالة العضوية وسجّل الدخول مجدداً.','Check membership status and sign in again.'));el.innerHTML=`<section class="container page">${btn(tr('إعادة المحاولة','Retry'),'data-retry')}</section>`;el.querySelector('[data-retry]').onclick=()=>draw();return;}
  if(!el.isConnected||seq!==cur)return;
  const w=r.wallet;
  const leg=side=>{
   const x=r.legs?.[side]||{};
   return `<section class="panel"><h3>${side==='right'?tr('الفرع الأيمن','Right leg'):tr('الفرع الأيسر','Left leg')}</h3><strong class="leg-gross">${money(x.gross)}</strong>
    ${stat([[tr('النقاط','Points'),fmt(x.count)],[tr('المستخدمة','Used'),fmt(x.used)],[tr('المرحّلة','Carried'),fmt(x.remaining)]])}
    </section>`;
  };
  const locale=lang()?'en':'ar';
  el.innerHTML=`<section class="container page binary" dir="${lang()?'ltr':'rtl'}" lang="${locale}">
  <div class="row"><a href="/#home" class="inline">QY LERNEING</a><div class="actions">${linkBtn()}${btn(tr('تحديث','Refresh'),'data-refresh')}${btn(tr('خروج','Sign out'),'data-exit')}</div></div>
  <header class="binary-banner"><div><small>${tr('مكتب الشريك','Partner office')} · <bdi>${esc(r.code)}</bdi></small><h1>${esc(r.rank)}</h1>
  <p>${tr('مبيعات الفريق','Team volume')} ${money(r.amount)} · ${tr('مبيعات مباشرة','Direct sales')} ${fmt(r.direct)}</p></div>
  <div><small>${tr('المتاح للسحب','Available')}</small><strong>${money(Math.max(w.available,0))}</strong></div></header>
  <section class="panel"><h2>${tr('رقم عضويتي','My member number')}</h2>
  ${line(r.code,tr('شارك الرقم مع من تدعوه','Share this code with your invitees'))}
  <p>${tr('يكتب الطالب رقمك عند التسجيل. يُحجز اليمين ثم اليسار ثم أقرب مقعد متاح. عند امتلاء الفريق تنتظر الإحالة فتح مقعد. لا عمولة على التسجيل.','Enter the code at registration. Placement fills right, left, then the closest available slot. Referrals wait when full. No commission for signing up.')}</p></section>
  <div class="binary-pair">${leg('right')}${leg('left')}</div>
  <section class="panel"><h2>${tr('الموازنة','Matching')}</h2><p>${r.live?tr('احتساب مفعّل','Accrual active'):tr('الأرقام للتجربة فقط. الاحتساب المالي متوقف.','Preview only. Accrual is off.')} · ${r.cadence==='week'?tr('تسوية أسبوعية','Weekly review'):tr('تسوية شهرية','Monthly review')}</p>
  ${(r.live?r.targets:[]).map((t,i)=>`<div class="binary-line"><strong>${r.stage>i?'✓ ':''}${tr('المرحلة','Stage')} ${fmt(i+1)}</strong><bdi>${fmt(t)} + ${fmt(t)}</bdi><span>${money(r.rates[i])}</span></div>`).join('')}
  <p>${tr('كل مبيعة مؤهلة تمنح نقطة. يُشترط توفر ميزانية كل مبيعة عند الموازنة، وتُرحّل النقاط غير المستخدمة.','Each qualified sale earns a point. Unused points carry forward. Matching also requires sufficient budget on every sale.')}</p></section>
  <div data-level-preview></div>
  ${graph(r)}
  <section class="panel stack"><h2>${tr('كشف حساب الشريك','Partner statement')}</h2><p>${tr('نزّل أرقام الإحالات المباشرة والعمولات المعتمدة والمبالغ الموثق صرفها كما هي مسجّلة. لا يتضمن تقديرات أو معلومات شخصية لأعضاء آخرين.','Download direct referral IDs, approved commissions and recorded paid amounts. No estimates or other members’ personal information.')}</p>
  <div class="actions">${btn(tr('تنزيل كشف حساب (CSV)','Download statement (CSV)'),'data-statement')}</div><p role="status" aria-live="polite" data-statement-result></p></section>
  <details class="panel"><summary>${tr('إحالاتي','My referrals')} · ${fmt(r.referrals.length)}</summary>
  ${r.referrals.map(x=>`<p><bdi>${esc(x.code)}</bdi> · ${x.parent?esc(x.parent)+' · '+(x.side==='right'?tr('يمين','Right'):tr('يسار','Left')):tr('بانتظار التسكين','Awaiting placement')}</p>`).join('')}</details>
  <section class="panel"><h2>${tr('محفظتي','Wallet')}</h2>
  ${stat([[tr('إجمالي العمولات','Total'),money(w.earned)],[tr('معلّقة','Pending'),money(w.pending)],[tr('معتمدة','Approved'),money(w.approved)],[tr('محجوزة','Held'),money(w.held)],[tr('مسحوبة','Paid'),money(w.paid)],[tr('عجز بعد التسويات','Shortfall'),money(Math.max(0,-w.available))]])}
  <div data-wallet></div>
  <h3>${tr('سجل العمليات','Ledger')}</h3>
  ${r.ledger.slice(0,20).map(x=>`<div class="binary-line"><span>${esc(lang()?x.kind:eventLabel(x.kind))}</span><bdi>${money(x.amount)}</bdi><small>${new Date(x.posted).toLocaleDateString(locale,{timeZone:'Asia/Aden'})}</small></div>`).join('')||tr('لا توجد حركات بعد.','No activity yet.')}
  <div class="actions">${page?btn(tr('السابق','Previous'),'data-turn-ledger="-1"'):''}${r.ledger.length>20?btn(tr('التالي','Next'),'data-turn-ledger="1"'):''}</div></section></section>`;
  const level=el.querySelector('[data-level-preview]');
  import('./application.js').then(x=>x.preview(level,'partner'));
  wire(el,false,draw);
  const statement=el.querySelector('[data-statement]'),statementResult=el.querySelector('[data-statement-result]');
  statement.onclick=async()=>{
   statement.disabled=true;statementResult.textContent=tr('جارٍ تحديث كشف الحساب…','Refreshing statement…');
   try{
    const own=await rpc('partner','desk',{focus:'',page:0});
    if(!statement.isConnected||seq!==cur)return;
    if(own.code!==r.code)throw Error('Session changed');
    downloadStatement(statementCSV(own),own.code);
    statementResult.textContent=tr('تم إعداد الكشف. راجعه في التنزيلات وحافظ على خصوصيته.','Statement prepared. Check Downloads and keep it private.');
   }catch{if(statement.isConnected&&seq===cur)statementResult.textContent=tr('تعذّر إعداد كشف حديث؛ حدّث الصفحة أو سجّل الدخول مجددًا.','Unable to prepare a current statement. Refresh or sign in again.');}
   finally{if(statement.isConnected)statement.disabled=false;}
  };
  el.querySelector('[data-refresh]').onclick=()=>draw();
  el.querySelector('[data-exit]').onclick=async()=>{await logout('partner');leave();};
  for(const b of el.querySelectorAll('[data-turn-ledger]'))b.onclick=()=>{page+=Number(b.dataset.turnLedger);draw();};
  await mountFinance(el.querySelector('[data-wallet]'),'partner',lang());
 }
 await draw();
}
export {mountOffice,rpc,graph,wire,tr,lang,money,fmt,btn,linkBtn,stat,placement,send};
