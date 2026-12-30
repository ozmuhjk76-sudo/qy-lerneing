import {rest,token} from '../../scripts/service.js';
import {mountCollections} from './collections.js';
import {esc,field} from '../../scripts/ui.js';
import {doc,connectDocs} from '../campus/models.js';
import {payments,ledger} from './installments.js';
import {providerName} from './routes.js';

const scopes={student:'الدراسة',teacher:'التدريس',partner:'الشراكة',all:'جميع الصلاحيات لهذا المعرّف'};
const action=(op,label,scope='',primary=false)=>`<button type="button" class="btn ${primary?'primary':'outline'}" data-operation="${op}" data-scope="${scope}">${label}</button>`;
const pending=r=>r.plan?.proofs.find(x=>x.state==='pending');
function review(r){
 const p=r.plan,x=pending(r);
 if(!p)return '';
 return `<section class="stack">${ledger(p)}
 <details ${x?.initial?'open':''}><summary>الضامن ومستندات الطالب</summary><p>${esc(p.place)}</p>
 <div class="actions">${doc(r.document,'وثيقة الطالب','qy-identity')}${doc(p.guarantee,'إفادة الضمان','qy-installments')}${doc(p.guarantor_id,'هوية الضامن','qy-installments')}${doc(p.location_file,'موقع النشاط','qy-installments')}</div>
 <p>السند الأول · ${esc(providerName(r.provider))} · <bdi>${esc(r.reported)} ${esc(r.currency)}</bdi></p></details>
 ${x?`<section class="note stack"><strong>${x.initial?'دفعة البداية · ١٠ دولارات للدورة و٢٠ للتحقق':'قسط بقيمة '+Number(x.tuition).toFixed(2)+' دولار'}</strong>
 <div class="actions">${doc(x.receipt,'مراجعة السند',x.bucket)}</div>
 ${field('مرجع الحوالة كما يظهر في سجل الاستلام','transfer','text','minlength="4" maxlength="90" autocomplete="off"')}
 <label class="check"><input type="checkbox" name="checked">طابقت السند مع المبلغ المستلم${x.initial?' وتحققت من الهوية والضامن وموقع النشاط':''}.</label>
 <div class="actions">${action('approve',x.initial?'تأكيد الدفع وقبول التقسيط':'تأكيد دفع القسط','',true)}${action('reject','رفض مع السبب')}</div></section>`:''}
 ${p.restart&&!p.expired?action('restart','إعادة تنشيط الدراسة','',true):''}
 <details><summary>السندات السابقة</summary><div class="actions">${p.proofs.filter(v=>v.state!=='pending').map(v=>doc(v.receipt,v.state==='approved'?'سند معتمد':'سند مرفوض',v.bucket)).join('')||'لا توجد سندات سابقة'}</div></details></section>`;
}
export function receipts(rows){
 const entries=rows.flatMap(r=>r.collections||[]).filter(x=>x.active);
 const sum=kind=>entries.reduce((v,x)=>v+(x.kind===kind?Number(x.usd):0),0).toFixed(2);
 const verification=entries.reduce((v,x)=>v+Number(x.verification),0).toFixed(2);
 return `<section class="panel stack" data-totals><h2>التحصيل المعتمد بالدولار</h2><div class="metrics">
 ${[['الدفع المباشر',sum('direct')],['دفعات التقسيط',sum('installment')],['اشتراكات التدريس',sum('teaching')],['مخصص التحقق من الضامن',verification]].map(([k,v])=>'<div class="kpi"><span>'+k+'</span><strong dir="ltr">$'+v+'</strong></div>').join('')}</div>
 <small>القيم المعتمدة بحسب أسعار الاشتراك. رسوم التحقق منفصلة عن إيراد التعليم. كل عملية تظهر مرة واحدة.</small></section>`;
}
export function record(r){
 const charges=r.collections||[];
 return `<p>${r.plan?'تقسيط':r.course?'دفع مباشر':''}${r.inviter?' · عضوية الداعي <bdi>'+esc(r.inviter)+'</bdi>':''}</p>
 ${charges.map(x=>`<div class="note"><strong>${({direct:'دفع مباشر',installment:'دفعة تقسيط',teaching:'رسوم تدريس'})[x.kind]} · <bdi>$${Number(x.usd).toFixed(2)}</bdi>${x.verification?' + ٢٠ للتحقق':''} · ${x.active?'معتمد':'مستبعد من الإجمالي'}</strong><br>
 <small>${esc(providerName(x.provider))} · ${new Date(x.confirmed).toLocaleDateString('ar-YE',{timeZone:'Asia/Aden'})} · ${x.reference?'المرجع ينتهي بـ '+esc(x.reference):'اعتماد سابق دون مرجع مسجّل'}</small></div>`).join('')}`;
}
export function manualReference(r){
 const x=r.collections?.find(x=>x.active&&x.kind==='direct'&&x.historical&&!x.reference&&x.provider==='kuraimi');
 if(!x||r.currency!=='USD'||Number(x.usd)!==Number(r.reported))return '';
 return `<details data-reconcile><summary>تسجيل مرجع حوالة قديمة · الكريمي</summary>
 <div class="stack">
 <a class="inline" href="/admin/#requests?member=${encodeURIComponent(r.code)}" target="_blank" rel="noopener">فتح الطلب ومراجعة السند</a>
 <small>راجع السند والحوالة الواردة في حساب المستفيد. يُحفظ المرجع مرة واحدة فقط دون تسجيل مبلغ جديد.</small>
 ${field('مرجع الحوالة من سجل الاستلام','historic_ref','text','autocomplete="off" maxlength="90" minlength="4"')}
 ${field('المبلغ المستلم بالدولار','historic_amount','number','min="0.01" step="0.01" inputmode="decimal"')}
 <label class="check"><input type="checkbox" name="matched">طابقت السند مع الحوالة الواردة للعضوية <bdi>${esc(r.code)}</bdi></label>
 <div class="actions">${action('reconcile','حفظ مرجع الحوالة','',true)}</div></div></details>`;
}
async function reconcile(d){
 try{
  return await rest('rpc/qy_reconcile_historical',await token('admin'),'POST',{d});
 }catch(e){
  if(e.code==='23505')throw Error('هذا المرجع مسجّل لحوالة أخرى. راجع سجل الاستلام.');
  if(e.code==='QY003')throw Error('المبلغ غير مطابق أو تم تحديث القيد. حدّث الصفحة قبل المراجعة.');
  if(e.code==='QY009')throw Error('راجع صيغة مرجع الحوالة واكتب الأرقام والحروف كما وردت.');
  throw e;
 }
}
function row(r,i){
 const h=r.holds;
 return `<article class="panel stack" data-index="${i}" style="overflow-wrap:anywhere;min-width:0">
 <div class="row"><h2>${esc(String(r.name||'').split(' · ')[0])} · <bdi>${esc(r.code)}</bdi></h2><strong>${r.manager?'المدير':r.allowed?'الدراسة متاحة':'الدروس مغلقة'}</strong></div>
 <p>${esc(r.course||'لم يحدّد دورة')}${r.partner?' · شريك معتمد':''}</p>
 ${record(r)}${manualReference(r)}${review(r)}
 <div class="actions">${!r.plan&&r.status==='pending'?'<a class="btn primary" href="/admin/#requests?member='+encodeURIComponent(r.code)+'">تأكيد دفع الطالب من القبول</a>':''}
 ${r.teacher==='pending'?'<a class="btn primary" href="/admin/#campus">تأكيد دفع المدرّس</a>':''}
 ${action('preview','معاينة احتساب العمولة')}</div>
 ${r.manager?'':`<details><summary>الحظر وإدارة الصلاحيات · ${Object.keys(h).length} موقوفة</summary>
 <small>يرتبط الحظر بمعرّف العضو. يبقى تسجيل الدخول والتواصل مع الإدارة متاحين.</small>
 ${Object.entries(scopes).map(([key,title])=>'<div class="row"><span>'+title+(h[key]?' · '+esc(h[key]):'')+'</span>'+action(h[key]?'resume':'hold',h[key]?'رفع الحظر':({student:'حظر الطالب',teacher:'حظر المدرّس',partner:'إيقاف الشريك',all:'حظر المعرّف'})[key],key)+'</div>').join('')}</details>`}
 <p role="status" aria-live="polite"></p></article>`;
}
export async function desk(el,query){
 const call=(op,d)=>payments(op,d,'admin');
 const data=await call('list');if(!el.isConnected)return;
 el.innerHTML=`<section class="container page stack admissions"><div class="row"><a class="inline" href="/admin/">إدارة القبول</a>${action('refresh','تحديث')}</div>
 <header class="hq-banner"><h1>المدفوعات والصلاحيات</h1><p>${data.filter(pending).length} طلبات تقسيط وسندات بانتظار المراجعة · ${data.filter(r=>r.plan?.expired||r.plan?.restart).length} متوقفة بسبب السداد</p></header>
 <section class="panel stack" data-collections></section><details><summary>تفصيل الدفع المباشر والتقسيط لجميع الأعضاء</summary>${receipts(data)}</details><section class="panel stack">${field('البحث بالاسم أو رقم العضوية','member','search','autocomplete="off"')}<label class="check"><input type="checkbox" name="pending">طلبات التقسيط المعلّقة فقط</label>
 <small>احتساب العمولات متوقف. المعاينة لا تضيف رصيدًا للمحفظة.</small></section><div role="status" aria-live="polite" data-result></div><div class="stack" data-items></div></section>`;
 mountCollections(el.querySelector('[data-collections]'),data);
 const find=el.querySelector('[name=member]'),filter=el.querySelector('[name=pending]'),list=el.querySelector('[data-items]');
 find.value=new URLSearchParams(query).get('member')||'';
 const render=()=>{
  const q=find.value.trim().toLowerCase();
  list.innerHTML=data.map((r,i)=>(!filter.checked||pending(r))&&[r.name,r.code].join(' ').toLowerCase().includes(q)?row(r,i):'').join('')||'<p>لا توجد نتائج مطابقة.</p>';
  connectDocs(list,'admin');
 };
 find.oninput=filter.onchange=render;render();
 const reload=()=>desk(el,new URLSearchParams({member:find.value}));
 el.querySelector('[data-operation=refresh]').onclick=()=>window.dispatchEvent(new Event('qy-render'));
 list.onclick=async e=>{
  const b=e.target.closest('[data-operation]');if(!b||b.disabled)return;
  const box=b.closest('[data-index]'),r=data[box.dataset.index],out=box.querySelector('[role=status]'),op=b.dataset.operation;
  const d={person:r.person,id:pending(r)?.id,review:r.review,last:r.plan?.last,scope:b.dataset.scope};
  if(op==='reconcile'){
   const ref=box.querySelector('[name=historic_ref]').value.trim();
   const amount=box.querySelector('[name=historic_amount]').value;
   if(!box.querySelector('[name=matched]').checked||ref.replace(/\s/g,'').length<4||!amount||Number(amount)!==Number(r.reported)){
    out.textContent='طابق المبلغ بالدولار وأدخل مرجع الحوالة وأكّد الاستلام.';return;
   }
   Object.assign(d,{amount,currency:'USD',ref,confirmed:'yes'});
  }
  if(op==='approve'){
   const ref=box.querySelector('[name=transfer]').value.trim();
   if(!box.querySelector('[name=checked]').checked||ref.length<4){out.textContent='راجع السند، اكتب مرجع الحوالة وأكّد المطابقة.';return;}
   d.ref=ref;d.confirmed='yes';
  }
  if(['hold','resume','reject'].includes(op)){
   const reason=prompt('اكتب السبب من ٣ إلى ٢٥٠ حرفًا دون معلومات حساسة')?.trim();
   if(!reason)return;
   if(reason.length<3||reason.length>250){out.textContent='راجع طول السبب.';return;}
   d.reason=reason;
  }
  const summary=op==='reconcile'?' · '+d.amount+' USD · '+d.ref+' · لا يمكن تغيير المرجع بعد حفظه':(scopes[d.scope]||'');
  if(op!=='preview'&&!confirm(b.textContent+' · '+r.code+' '+summary+'؟'))return;
  b.disabled=true;out.textContent='جارٍ التحقق…';
  try{
   const v=op==='reconcile'?await reconcile(d):await call(op,d);
   if(op==='preview'){
    out.textContent=v.eligible===false?'غير مؤهل حاليًا. راجع اعتماد الشراكة وسداد الدورة.':'المستويات المكتملة '+v.depth+' · الإجمالي التقديري '+v.preview_usd+' دولار. لا يوجد قيد مالي جديد.';
    out.scrollIntoView({block:'nearest'});return;
   }
   if(el.isConnected){
    await reload();
    const notice=el.querySelector('[data-result]');
    if(notice){notice.textContent='تم حفظ القرار للعضوية '+r.code+' · '+b.textContent;notice.scrollIntoView({block:'nearest'});}
   }
  }catch(err){out.textContent=err.message;}
  finally{b.disabled=false;}
 };
}
