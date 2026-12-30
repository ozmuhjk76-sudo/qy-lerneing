import {adminDocuments} from './documents.js';
import {doc} from '../campus/models.js';
import {field,feedback,esc,bind,opts} from '../../scripts/ui.js';
import {simplify,statusText} from '../../scripts/data.js';
import {rest,token,upload,checkJPEG} from '../../scripts/service.js';
import {providerName} from '../billing/views.js';
const reasons={
 selfie:'أعد رفع صورة شخصية واضحة وأنت تحمل وثيقة الهوية.',
 card:'أعد رفع صورة البطاقة الشخصية كاملة وواضحة.',
 passport:'أعد رفع صورة صفحة البيانات في جواز السفر.',
 amount:'المبلغ لا يطابق الرسوم المطلوبة. راجع الإدارة قبل أي تحويل، ثم صحّح المبلغ وأرفق السند.',
 receipt:'أعد رفع صورة واضحة لسند التحويل تشمل المبلغ والتاريخ.',
 different:'الوثائق غير متطابقة. أعد رفع وثيقة الهوية وصورتك وأنت تحمل الوثيقة نفسها.',
 other:'راجع ملاحظة الإدارة وأرسل توضيحك.'
};
const requested={selfie:['selfie'],card:['id'],passport:['id'],different:['id','selfie'],amount:['receipt'],receipt:['receipt'],other:[]};
const files={id:'وثيقة الهوية',selfie:'الصورة الشخصية مع الهوية',receipt:'سند التحويل'};
const details=j=>`<div class="review-note"><strong>سبب الرفض</strong><p>${esc(reasons[j.reason]||'تواصل مع إدارة القبول لمراجعة الطلب.')}</p>${j.review_note?`<p>${esc(j.review_note)}</p>`:''}</div>`;
function correction(j){
 const names=requested[j.reason];
 return `<section class="panel"><h2>طلبك يحتاج إلى تصحيح</h2>${details(j)}${names?`<form class="stack" id="correct"><small>تعود المعاملة إلى الإدارة بعد الإرسال. لن تحتاج إلى تسجيل حساب جديد.</small>
 ${names.map(n=>field(files[n]+' · JPG',n,'file','accept="image/jpeg,.jpg,.jpeg" required')).join('')}
 ${j.reason==='amount'?`<div class="pair">${field('إجمالي المبلغ المحوّل دون رسوم','reported','number','min="0.01" max="999999999999.99" step="0.01" required')}<label class="field">العملة<select name="currency" required>${opts([['','اختر العملة'],...new Set(['YER','USD','SAR','AED','EUR',...(Intl.supportedValuesOf?.('currency')||[])])])}</select></label></div>`:''}
 <label class="field">ردك للإدارة ${j.reason==='other'?'':'(اختياري)'}<textarea name="note" maxlength="400" rows="3" ${j.reason==='other'?'required':''}></textarea></label>
 <button type="submit" class="btn primary">إعادة الإرسال للمراجعة</button>${feedback}</form>`:''}</section>`;
}
async function reviewApi(access,d){
 try{return await rest('rpc/qy_review',access,'POST',{d});}
 catch(e){if(['23505','QY009','QY007'].includes(e.code))throw e;throw Error(({QY003:'تغيّرت حالة الطلب. حدّث الصفحة لمراجعة آخر نسخة.',QY004:'اختر سبباً مناسباً للطلب وأكمل التفاصيل.',QY005:'أعد رفع الملفات المطلوبة قبل الإرسال.'})[e.code]||e.message);}
}
function wireCorrection(root,j,uid,refresh){
 const form=root.querySelector('#correct');if(!form)return;
 bind(form,async d=>{
  const access=await token('student'),names=requested[j.reason],note=d.get('note').trim();
  if(j.reason==='other'&&!note)throw Error('اكتب توضيحاً للإدارة.');
  await Promise.all(names.map(k=>checkJPEG(d.get(k))));
  for(const k of names)await upload(k==='receipt'?'qy-receipts':'qy-identity',uid,`corrections/${j.review_id}/${k}.jpg`,d.get(k),access);
  await reviewApi(access,{op:'resubmit',review_id:j.review_id,note,reported:d.get('reported'),currency:d.get('currency')});
  if(root.isConnected)await refresh();
 });
}
export const portraitButton=r=>r.portrait?
 '<button type="button" class="btn outline" data-doc="portrait"><img class="portrait-thumb" hidden data-portrait alt="صورة البطاقة">صورة الطالب الشخصية</button>':
 '<small>لم تُرفع صورة مستقلة للبطاقة الدراسية.</small>';
function requestCard(r){
 const id=r.identity,withCourse=!!r.course;
 const options=['selfie',id.id_type==='passport'?'passport':'card','different',...(withCourse?['amount','receipt']:[]),'other'];
 return `<article class="request" data-id="${esc(r.user_id)}">
 <div class="row"><h3>${esc(r.name)} · <bdi>${esc(r.member)}</bdi></h3><span class="pill ${esc(r.status)}">${statusText(r.status)}</span></div>
 <p>${esc(r.course||'وثائق هوية قبل اختيار الدورة')} · ${id.id_type==='passport'?'جواز سفر':'بطاقة شخصية'}</p>
 ${withCourse?`<p>${r.quoted_usd==null?'راجع الفاتورة':esc(r.quoted_usd)+' دولاراً'} · ${esc(providerName(r.payment_provider))}</p>`:''}
 ${id.reason?details(id):id.revised_at&&r.status==='pending'?`<div class="review-note updated"><strong>أعاد الطالب الإرسال</strong><p>${esc(new Date(id.revised_at).toLocaleString('ar-YE'))}</p><p>${esc(id.review_note)}</p></div>`:''}
 ${withCourse?`<p>${r.split_plan||r.installments?'تقسيط':'سداد مباشر'} · ${r.reported?esc(r.reported)+' '+esc(r.currency):'راجع السند'}</p>`:''}
 ${withCourse&&!r.split_plan&&!r.installments&&r.status!=='approved'&&!r.has_charge?field('مرجع الحوالة بعد مطابقة الاستلام','payment_ref','text','minlength="4" maxlength="90" autocomplete="off"'):''}
 ${portraitButton(r)}
 ${adminDocuments(r.documents,r.user_id)}
 <div class="actions">${withCourse?'<button type="button" class="btn outline" data-bill>الفاتورة</button>':''}
 ${Object.keys(files).filter(k=>k!=='receipt'||withCourse).map(k=>k==='receipt'&&r.fee_object&&!id.latest_files?.receipt?doc(r.fee_object,'سند التحويل'):`<button class="btn outline" data-doc="${k}">${files[k]}${id.latest_files?.[k]?' · محدّث':''}</button>`).join('')}</div>
 <div class="actions">${r.installments?'<a class="btn primary" href="/admin/#payments?member='+encodeURIComponent(r.member)+'">مراجعة دفع التقسيط</a>':r.status!=='approved'?`<button class="btn primary" data-status="approved">${withCourse?'تأكيد دفع الطالب وقبول الطلب':'قبول الوثائق'}</button>`:''}
 <button class="btn outline" data-reject>${r.status==='rejected'?'تعديل سبب الرفض':'رفض مع توضيح'}</button>
 ${r.status!=='pending'?'<button class="btn outline" data-status="pending">إعادة للمراجعة</button>':''}
 ${withCourse&&r.status==='approved'?'<button type="button" class="btn outline" data-certificate>التقدّم والشهادة</button>':''}</div>
 <section data-refusal hidden><label class="field">سبب الرفض الذي سيراه الطالب<select name="reason">${opts([['','اختر السبب'],...options.map(k=>[k,({selfie:'الصورة الشخصية',card:'صورة البطاقة',passport:'صورة الجواز',different:'اختلاف الوثائق',amount:'اختلاف المبلغ',receipt:'صورة السند',other:'سبب آخر'})[k]])],id.reason)}</select></label>
 <p data-preview>${esc(reasons[id.reason])}</p>
 <label class="field">ملاحظة للطالب<textarea maxlength="400" placeholder="اكتب المطلوب بوضوح دون إدراج بيانات حساسة" rows="3">${esc(id.reason?id.review_note:'')}</textarea></label>
 <div class="actions"><button class="btn deny" data-status="rejected">تأكيد الرفض وإبلاغ الطالب في حسابه</button><button class="btn outline" data-reject>إلغاء</button></div><p role="alert"></p></section>
 <section data-invoice hidden></section><div data-names hidden></div></article>`;
}
function openRefusal(b){
 const slot=b.closest('[data-id]').querySelector('[data-refusal]');
 slot.hidden=!slot.hidden;
 const reason=slot.querySelector('select');
 reason.onchange=()=>slot.querySelector('[data-preview]').textContent=reasons[reason.value]||'';
 if(!slot.hidden)reason.focus();
}
async function decide(b,row,decision){
 const slot=b.closest('[data-id]').querySelector('[data-refusal]'),reason=slot.querySelector('select').value,note=slot.querySelector('textarea').value.trim();
 if(decision==='rejected'&&(!reason||(reason==='other'&&!note))){
  slot.querySelector('[role=alert]').textContent=reason?'أدخل السبب في الملاحظة.':'اختر سبب الرفض أولاً.';return false;
 }
 const input=b.closest('[data-id]').querySelector('[name=payment_ref]');
 const payment_ref=input?.value.trim();
 if(input&&decision==='approved'&&(!payment_ref||payment_ref.length<4)){
  input.setCustomValidity('أدخل مرجع الحوالة من سجل الاستلام قبل تأكيد الدفع.');input.reportValidity();input.oninput=()=>input.setCustomValidity('');return false;
 }
 const description=decision==='rejected'?'سيظهر للطالب سبب الرفض مع طلب التصحيح.':decision==='approved'?(row.course?'تأكد من صحة الوثائق واستلام الرسوم قبل الاعتماد.':'سيتم قبول الوثائق فقط.'):'سيعود الطلب إلى المراجعة.';
 if(!confirm(description+(row.course?' قد تتغير صلاحية الدورة والعمولات المرتبطة بها.':'')+' هل تريد المتابعة؟'))return false;
 try{await reviewApi(await token('admin'),{student:row.user_id,op:'decision',decision,payment_ref,previous:row.status,has_course:!!row.course,review_id:row.identity.review_id,reason,note});}
 catch(e){if(e.code==='QY009')throw Error('راجع مرجع الحوالة وأعد المحاولة.');if(e.code==='23505')throw Error('سبق اعتماد مرجع الحوالة. راجع السند قبل المحاولة.');if(e.code==='QY007')throw Error('تحقق من مبلغ السداد وحالة الحساب وطلب التقسيط.');if(decision!=='rejected')throw e;slot.querySelector('[role=alert]').textContent=e.message;return false;}
 return true;
}
function teams(root,people){
 const bySponsor=new Map(),lookup=new Map(people.map(p=>[p.member,p]));
 for(const p of people){
  if(!p.sponsor)continue;
  if(!bySponsor.has(p.sponsor))bySponsor.set(p.sponsor,[]);
  bySponsor.get(p.sponsor).push(p);
 }
 const total=people.filter(p=>p.partner).length,confirmed=people.filter(p=>p.side).length;
 root.innerHTML=`<div class="row"><div><h2>الشركاء ودعواتهم</h2><p>تتبّع من دعا كل عضو وحالة طلبه.</p></div><a class="btn outline" href="/admin/">إدارة القبول</a></div>
 <div class="stats">${[['حسابات الشركاء',total],['دعوات بفروع موثقة',confirmed],['أرقام أدخلها الطلاب',people.filter(p=>p.sponsor&&!p.side).length]].map(([k,n])=>`<div><span>${k}</span><strong>${n}</strong></div>`).join('')}</div>
 <section class="panel"><div class="toolbar"><label class="field">ابحث باسم الداعي أو المدعو أو رقم العضوية<input type="search" placeholder="qy0001"></label><label class="field">التصفية<select>${opts([['partners','الشركاء والداعون'],['all','جميع الأعضاء'],['invited','من لديهم دعوات'],['manual','دعوات بالرقم فقط']])}</select></label></div>
 <p class="soft">قد يختلف المُحيل عن العضو الأب. راجع التسكين في <a class="inline" href="/admin/#binary">إدارة الشركاء</a>.</p><div data-list></div><div class="actions" data-pages></div></section>`;
 const search=root.querySelector('input'),filter=root.querySelector('select'),out=root.querySelector('[data-list]'),pages=root.querySelector('[data-pages]');
 let page=0;
 function render(){
  const query=simplify(search.value),matches=p=>simplify(p.member+' '+p.name).includes(query);
  const rows=people.filter(p=>{
   const guests=bySponsor.get(p.member)||[];
   return (filter.value==='all'||(filter.value==='partners'&&(p.partner||guests.length))||(filter.value==='invited'&&guests.length)||(filter.value==='manual'&&guests.some(g=>!g.side)))&&(matches(p)||guests.some(matches));
  });
  out.innerHTML=rows.slice(page*12,page*12+12).map(p=>{
   const guests=bySponsor.get(p.member)||[];
   const who=lookup.get(p.sponsor);
   const branch=(key,title)=>{
    const group=guests.filter(g=>key?g.side===key:!g.side);
    if(!key&&!group.length)return '';
    return `<section class="branch ${key?'':'manual'}"><strong>${title} · ${group.length}</strong>${group.map(g=>`<button type="button" data-focus="${esc(g.member)}">${esc(g.name)} <bdi>${esc(g.member)}</bdi><small>${esc(g.course||'لم يختر دورة')} · ${statusText(g.status)}${g.partner?' · شريك':''}</small></button>`).join('')||'<p>لا توجد دعوة مسجّلة</p>'}</section>`;
   };
   return `<details class="team-card" ${rows.length===1||query?'open':''}><summary>${esc(p.name)} <bdi>${esc(p.member)}</bdi> · ${p.partner?'شريك':'عضو'} · الدعوات المباشرة ${guests.length}</summary>
   <p>${p.sponsor?'الداعي '+esc(who?.name||'غير موثّق')+' <bdi>'+esc(p.sponsor)+'</bdi>':'من دون داعٍ'} · ${statusText(p.status)}</p>
   <div class="branch-grid">${branch('right','اليمين')}${branch('left','اليسار')}${branch(null,'بالرقم فقط')}</div></details>`;
  }).join('')||'<p class="empty">لا توجد نتائج حالياً. اختر «جميع الأعضاء» لعرض المسجلين.</p>';
  pages.innerHTML=rows.length>12?`<button class="btn outline" data-step="-1" ${page===0?'disabled':''}>السابق</button><span>${page+1} / ${Math.ceil(rows.length/12)}</span><button class="btn outline" data-step="1" ${(page+1)*12>=rows.length?'disabled':''}>التالي</button>`:'';
 }
 search.oninput=filter.onchange=()=>{page=0;render();};
 pages.onclick=e=>{if(e.target.dataset.step){page+=Number(e.target.dataset.step);render();}};
 out.onclick=e=>{const b=e.target.closest('[data-focus]');if(!b)return;filter.value='all';search.value=b.dataset.focus;page=0;render();};
 render();
}
export {requestCard,openRefusal,decide,correction,wireCorrection,teams};
