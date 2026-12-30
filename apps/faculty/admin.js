import {adminDocuments,bindRetry} from '../admissions/documents.js';
import {api,doc,select,submit,frame,fill} from '../campus/models.js';
import {esc,link,field,bind} from '../../scripts/ui.js';
import {statusText} from '../../scripts/data.js';
import {providerName} from '../../scripts/billing.js';
import {certificate} from '../../scripts/certificate.js';
import {roles,roleLabel,courseLinks} from './views.js';
function entry(f,r){
 const names=new Map(r.courses.map(c=>[c.id,c.title])),choices=r.courses.map(c=>[c.id,c.title]);
 const candidate=r.nominations.find(n=>n.person===f.person);
 const status={pending:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',suspended:'موقوف'}[f.status];
 const idDoc=(key,name)=>doc(f.paths?.[key]||f.person+'/'+key+'.jpg',name,'qy-identity');
 const active=f.status==='approved';
 return `<details class="panel"><summary>${esc(f.name)} · ${roleLabel(f.kind)} · ${status}</summary>
 <p>${esc(f.name_en)} · ${esc(f.email)} · <bdi>${esc(f.phone)}</bdi></p>
 <p>الجنسية ${esc(f.nationality)} · الإقامة ${esc(f.residence)} · تاريخ الميلاد <bdi>${esc(f.dob)}</bdi></p>
 <p>${f.id_type==='passport'?'جواز سفر':'بطاقة شخصية'} · <bdi>${esc(f.id_number)}</bdi> · ${statusText(f.identity_status)}</p>
 <h3>${esc(f.specialty)}</h3><p class="camp-text">${esc(f.bio)}</p>
 <p>اشتراك التدريس ${f.fee_usd} USD · ${esc(providerName(f.provider))} · ${esc(f.country)}</p>
 ${f.reported?`<p>بيانات الحوالة · ${esc(f.full_name)} · <bdi>${esc(f.billing_phone)}</bdi> · <bdi>${esc(f.reported)} ${esc(f.currency)}</bdi></p>`:''}
 ${adminDocuments(f.documents,f.person)||'<p class="qualification-info">لم تُرفق السيرة الذاتية والشهادات بعد.</p>'}
 <div class="actions">${idDoc('id','الهوية')}${idDoc('selfie','الصورة')}${doc(f.receipt,'سند الاشتراك')}</div>
 ${f.note?`<p class="review-note">${esc(f.note)}</p>`:''}
 ${active?`<h3>المقررات المسندة</h3>${f.courses.map(c=>`<div class="row"><span>${esc(names.get(c))}</span><button class="btn outline small" data-remove="${c}" data-person="${f.person}">إلغاء الإسناد</button></div>`).join('')}
 <form class="stack" data-op="assign" data-person="${f.person}">${select('course','إسناد مقرر',choices)}${submit('إضافة للمقرر')}</form>`:''}
 ${f.status==='rejected'?'':`<form class="stack" data-op="approve" data-person="${f.person}" data-updated="${esc(f.updated)}">
 ${select('status','القرار',active?[['suspended','إيقاف صلاحية التدريس']]:f.status==='suspended'?[['approved','إعادة التفعيل']]:[['approved','اعتماد وإضافة إلى الطاقم'],['rejected','رفض مع توضيح']])}
 <div data-approval>${f.status==='pending'?field('مرجع الحوالة بعد مطابقة الاستلام','payment_ref','text','minlength="4" maxlength="90" autocomplete="off"'):''}${select('course','المقرر',choices,candidate?.course)}<label class="check"><input type="checkbox" name="paid" value="yes">راجعت الهوية وتحققت من استلام رسوم التدريس ٥٠ دولاراً.</label></div>
 ${field('ملاحظة تظهر للمتقدّم','note','text','maxlength="500"')}${submit('تأكيد القرار')}</form>`}</details>`;
}
async function management(el){
 const r=await api('manage',{},'admin');if(!el.isConnected)return;
 fill(el,frame('إدارة التعليم','إسناد المقررات ومراجعة اشتراكات التدريس ومتابعة المحاضرات والشهادات.',
 `<div class="actions">${link('/admin/#content','إضافة مقرر أو مادة مسجلة','primary','book')}${link('/admin/#support','صندوق الاستفسارات والبلاغات','outline')}</div>
 <section class="panel"><h2>المحاضرات والتكاليف والحضور</h2><p>اختر مقرراً لإضافة رابط Zoom أو Meet أو تكليف ومراجعة التسليمات.</p>${courseLinks(r.courses,'admin')}</section>
 <section class="camp-split"><div><h2>المدرّسون والمدرّبون · ${r.faculty.length}</h2>
 ${r.faculty.map(f=>entry(f,r)).join('')||'<p class="panel">لم تصل طلبات تدريس بعد.</p>'}</div>
 <div><h2>إضافة مدرّس أو مدرّب</h2><section class="panel"><p>أدخل رقم عضو مسجّل. تظهر له دعوة في المنصة لاستكمال البيانات والسند قبل الاعتماد.</p>
 <form class="stack" data-op="nominate">${field('رقم العضوية','code','text','dir="ltr" placeholder="qy0002" required pattern="[Qq][Yy][0-9]{4,12}"')}${select('kind','الصفة',roles)}${select('course','المقرر',r.courses.map(c=>[c.id,c.title]))}${submit('إضافة دعوة داخل المنصة')}</form>
 ${r.nominations.map(n=>`<p>${esc(n.name)} · ${esc(r.courses.find(c=>c.id===n.course)?.title)} · بانتظار التفعيل</p>`).join('')}</section>
 <section class="panel"><h2>شهادات الإتمام · ${r.awards.length}</h2>${r.awards.map((a,i)=>`<div class="camp-entry"><strong>${esc(a.ar)}</strong><span>${esc(a.title_ar)} · ${esc(a.issued)}</span><div class="actions">${['ar','en'].map(l=>`<button class="btn outline" data-award="${i}" data-lang="${l}">${l==='ar'?'عرض بالعربية':'English PDF'}</button>`).join('')}</div></div>`).join('')||'<p>تظهر الشهادات هنا بعد اجتياز الاختبارات وإصدارها.</p>'}</section></div></section>`,true),'admin');
 bindRetry(el);
 for(const f of el.querySelectorAll('form')){
  const op=f.dataset.op;
  if(op==='approve'){
   const update=()=>{const approval=f.elements.status.value==='approved';f.querySelector('[data-approval]').hidden=!approval;f.elements.paid.required=approval;if(f.elements.payment_ref)f.elements.payment_ref.required=approval;f.querySelector('button[type=submit]').textContent=approval?'تأكيد دفع المدرّس واعتماده':'تأكيد القرار';f.elements.note.required=!approval;};
   f.elements.status.onchange=update;update();
  }
  bind(f,async d=>{
   if(!confirm('تأكيد حفظ هذا الإجراء؟'))return;
   try{await api(op,{...Object.fromEntries(d),person:f.dataset.person,updated:f.dataset.updated},'admin');}
   catch(e){if(e.code==='QY009')throw Error('راجع مرجع الحوالة وأعد المحاولة.');if(e.code==='23505')throw Error('سبق اعتماد مرجع الحوالة.');throw e;}
   await management(el);
  });
 }
 for(const b of el.querySelectorAll('[data-remove]'))b.onclick=async()=>{
  if(!confirm('إلغاء صلاحية المدرّس لهذا المقرر؟'))return;
  try{await api('assign',{mode:'remove',course:b.dataset.remove,person:b.dataset.person},'admin');await management(el);}catch(e){alert(e.message);}
 };
 for(const b of el.querySelectorAll('[data-award]'))b.onclick=async()=>{
  b.disabled=true;
  try{
   const a=r.awards[b.dataset.award],url=URL.createObjectURL(await certificate(a,b.dataset.lang));
   const modal=document.createElement('dialog');modal.className='camp-pdf';
   modal.innerHTML=`<div class="row"><button type="button" class="btn outline">إغلاق</button><a class="btn primary" download="QY-${esc(a.serial)}-${b.dataset.lang}.pdf" href="${url}">حفظ PDF</a></div><iframe src="${url}" title="معاينة الشهادة"></iframe>`;
   document.body.append(modal);modal.querySelector('button').onclick=()=>modal.close();modal.onclose=()=>{URL.revokeObjectURL(url);modal.remove();};modal.showModal();
   el.addEventListener('qy-leave',()=>modal.close(),{once:true});
  }catch(e){alert(e.message);}finally{b.disabled=false;}
 };
}
export {management,entry};
