import {locations,providerName,countryLabel} from './routes.js';
import {statusText} from '../../scripts/data.js';
import {esc,field,opts,bind,msg,feedback} from '../../scripts/ui.js';
import {token,rest} from '../../scripts/service.js';
const countryField=(selected='')=>`<label class="field">دولة إرسال الحوالة<select name="country" required>${opts([['','اختر الدولة'],...locations],selected)}</select></label>`;
const birthday=()=>field('تاريخ الميلاد','dob','date',`required min="1900-01-01" max="${new Date(Date.now()+10800000).toISOString().slice(0,10)}" autocomplete="bday"`);
const nameField=(value='')=>field('الاسم كما في وثيقة الهوية','full_name','text',`value="${esc(value)}" minlength="2" maxlength="150" required`);
const phoneField=(value='')=>field('رقم الهاتف','phone','tel',`value="${esc(value)}" dir="ltr" minlength="5" maxlength="32" required`);
const rpc=async(role,op,d)=>rest('rpc/qy_billing',await token(role),'POST',{op,d});
const routeFields=`<label class="field">وسيلة التحويل<select name="provider" required><option value="">اختر الدولة أولاً</option></select></label>`;
function paymentFields(meta){
 const country=String(meta.country||'').split('-')[0];
 const currencies=Array.from(new Set(['YER','USD','SAR','AED','EUR',...(Intl.supportedValuesOf?.('currency')||[])]));
 return `<fieldset class="bill-fields"><legend>بيانات الفاتورة</legend><div class="pair">${nameField(meta.name_ar||meta.name_en)}${birthday()}${phoneField(meta.phone)}${countryField(country)}</div>
 ${routeFields}<p class="note">حوّل المبلغ يدويًا ثم ارفع السند. تراجع الإدارة الحوالة وتوافق على الدفع. رفع السند وحده لا يفعّل الاشتراك.</p><div class="bill-note" style="white-space:pre-line;overflow-wrap:anywhere" data-instructions aria-live="polite"></div>
 <div class="pair">${field('المبلغ المحوّل دون الرسوم','reported','number','min="0.01" step="0.01" max="999999999999.99" inputmode="decimal" required')}<label class="field">عملة السند<select name="currency" required>${opts([['','اختر العملة'],...currencies])}</select></label></div>
 <label class="check"><input type="checkbox" name="confirmation" value="yes" required>أؤكد أن بيانات الحوالة صحيحة وأنني أرفقت السند الخاص بها.</label>
 ${field('سند التحويل · JPG أو PNG أو PDF حتى ٢٥ ميغابايت','receipt','file','accept=".jpg,.jpeg,.png,.pdf" required')}</fieldset>`;
}
function wireRoutes(form,manager=false){
 const {country,provider}=form.elements,box=form.querySelector('[data-instructions]');
 const controls=form.querySelector('[data-controls]');
 let revision=0,rows=[];
 const preview=form.querySelector('[data-preview]');
 function showDraft(){
  if(!preview)return;
  const current=rows.find(r=>r.provider===provider.value);
  const content=form.elements.instructions.value.trim();
  preview.textContent=current?countryLabel(country.value)+' · '+providerName(current.provider)+'\n'+(form.elements.enabled.checked?(content||'أدخل بيانات الاستلام المعتمدة أعلاه.'):'ستظهر وسيلة التحويل فقط، دون بيانات المستفيد.'):'';
 }
 if(preview){
  form.elements.instructions.oninput=showDraft;
  form.elements.enabled.onchange=showDraft;
 }
 function select(){
  const row=rows.find(r=>r.provider===provider.value);
  if(controls)controls.hidden=!row;
  if(!row){if(preview)preview.textContent='';box.textContent=manager?'اختر الدولة لعرض الوسائل الخاصة بها.':'';return;}
  if(manager){
   form.elements.instructions.value=row.instructions||'';
   form.elements.enabled.checked=row.enabled;
   showDraft();
   box.textContent=row.enabled?'تظهر التعليمات للطلاب في هذه الدولة.':'التعليمات متوقفة لهذه الدولة.';
  }else box.textContent=row.enabled?row.instructions:'لم تنشر الإدارة بيانات الاستلام لهذه الطريقة بعد. تواصل معها قبل أي تحويل.';
 }
 async function loadRoutes(){
  const rev=++revision;
  rows=[];provider.innerHTML=opts([['','اختر الدولة أولاً']]);select();
  if(!country.value)return;
  box.textContent='جارٍ التحقق من وسائل التحويل…';
  try{
   const list=await rpc(manager?'admin':'student','routes',{country:country.value});
   if(rev!==revision)return;
   rows=list.filter(r=>manager||r.enabled).sort((a,b)=>Number(b.provider==='kuraimi')-Number(a.provider==='kuraimi'));
   if(!rows.length&&!manager){
    provider.innerHTML=opts([['','لا توجد وسيلة مفعّلة']]);
    box.textContent='لا تحوّل أي مبلغ الآن. تواصل مع الإدارة لتأكيد وسيلة السداد المتاحة في بلدك.';
    return;
   }
   provider.innerHTML=opts(rows.map(r=>[r.provider,providerName(r.provider)+(manager?(r.enabled?' · متاحة':' · متوقفة'):'')]));
   select();
  }catch(e){if(rev===revision)box.textContent=e.message+' أعد اختيار الدولة للمحاولة مجدداً.';}
 }
 provider.onchange=select;
 country.onchange=()=>{if(!manager&&form.elements.currency){form.elements.currency.value='';form.elements.reported?.setCustomValidity('');}loadRoutes();};
 loadRoutes();
 return data=>{
  const row=rows.find(r=>r.provider===data.provider);
  if(country.value!==data.country||!row)return;
  row.enabled=data.enabled==='yes';
  row.instructions=data.instructions.trim();
  for(const option of provider.options)if(option.value===row.provider)option.textContent=providerName(row.provider)+(row.enabled?' · متاحة':' · متوقفة');
  if(provider.value===data.provider)select();
 };
}
function managePayments(root){
 root.innerHTML=`<p>الوجهة هي اليمن. خصّص تعليمات الكريمي والمحافظ اليمنية لليمن، وويسترن يونيون وموني جرام لكل دولة أخرى على حدة. تفعيل التعليمات لا يربط حساباً مصرفياً ولا يؤكد استلام الأموال.</p>
 <form class="stack"><div class="pair">${countryField('YE')}${routeFields}</div><div class="bill-note" style="white-space:pre-line;overflow-wrap:anywhere" data-instructions></div>
 <div class="stack" data-controls hidden><label class="field">تعليمات للطلاب واسم المستفيد الرسمي<textarea name="instructions" maxlength="800" rows="4" placeholder="أدخل فقط تفاصيل الاستلام المسموح بمشاركتها، دون كلمات مرور أو رموز."></textarea></label>
 <label class="check"><input type="checkbox" name="enabled" value="yes">تحققت من قبول الرسوم التعليمية من هذه الدولة وأريد عرض التعليمات للطلاب.</label>
 <section class="note"><strong>معاينة قبل الحفظ · للطالب والمدرّس</strong><p data-preview style="white-space:pre-wrap;overflow-wrap:anywhere" dir="auto"></p></section>
 <button type="submit" class="btn primary">حفظ وسيلة التحويل</button></div>${feedback}</form>`;
 const form=root.querySelector('form');
 const saved=wireRoutes(form,true);
 bind(form,async(d,out)=>{
  const data=Object.fromEntries(d);
  if(data.enabled&&data.instructions.trim().length<10)throw Error('اكتب تعليمات استلام واضحة قبل التفعيل.');
  data.enabled=data.enabled||'no';
  if(!data.provider||!data.country)throw Error('اختر الدولة ووسيلة التحويل.');
  const lock=[form.elements.instructions,form.elements.enabled,form.elements.country,form.elements.provider];
  lock.forEach(control=>control.disabled=true);
  try{await rpc('admin','configure',data);saved(data);}
  finally{lock.forEach(control=>control.disabled=false);}
  msg(out,`حُفظت إعدادات ${providerName(data.provider)} · ${countryLabel(data.country)}.`);
  if(form.elements.country.value===data.country&&form.elements.provider.value===data.provider)form.querySelector('[data-instructions]').textContent=data.enabled==='yes'?'تم تفعيل التعليمات.':'تم إيقاف التعليمات.';
 });
}
function invoiceSheet(i){
 const money=i.usd==null?'بانتظار توثيق المبلغ':Number(i.usd).toFixed(2)+' USD';
 const missing='بانتظار الاستكمال';
 const labels=[['الاسم',i.full_name],['تاريخ الميلاد',i.dob||(i.has_dob?'•••• / •• / ••':null)],['الدولة',countryLabel(i.country)],['رقم العضوية',i.member],['رقم عضوية الداعي',i.inviter||'لا يوجد'],['اسم عضوية الداعي',i.inviter?i.sponsor_name||'لم يُوثّق الارتباط بعد':'لا يوجد'],['رقم الهاتف',i.phone],['نوع الهوية',i.id_type==='passport'?'جواز سفر':i.id_type==='national_id'?'بطاقة شخصية':i.id_type],['رقم الهوية',i.id_number],['نظام السداد',i.plan_paid!=null?'تقسيط':'دفع مباشر'],['وسيلة التحويل',providerName(i.provider)],['تاريخ الطلب',new Date(i.ordered).toLocaleDateString('ar-YE',{timeZone:'Asia/Aden'})],['المبلغ حسب السند',i.reported?Number(i.reported).toFixed(2)+' '+i.currency:'غير مسجّل']];
 return `<article class="bill-sheet"><div class="row"><strong dir="ltr">QY LERNEING</strong><bdi>QY-INV-${esc(String(i.serial).padStart(6,'0'))}</bdi></div>
 <h2>فاتورة اشتراك تعليمي</h2><p>تاريخ الإصدار ${esc(new Date(i.issued).toLocaleDateString('ar-YE',{timeZone:'Asia/Aden'}))} · الطلب ${esc(statusText(i.status))}</p>
 <div class="bill-grid">${labels.map(([key,value])=>`<div><small>${key}</small><bdi>${esc(value||missing)}</bdi></div>`).join('')}</div>
 <div class="bill-total row"><strong>${esc(i.course)}</strong><strong><bdi>${esc(money)}</bdi></strong></div>
 ${i.plan_paid!=null?'<p>التقسيط · المدفوع من الدورة '+Number(i.plan_paid).toFixed(2)+' دولار · المتبقي من الدورة '+Math.max(0,Number(i.usd)-Number(i.plan_paid)).toFixed(2)+' دولار · رسوم التحقق المنفصلة '+(i.plan_paid>0?'٢٠ دولارًا':'٢٠ دولارًا قيد المراجعة')+' · الإجمالي مع التحقق '+(Number(i.usd)+20).toFixed(2)+' دولار</p>':''}
 ${i.plan_paid==null&&i.status==='approved'&&i.reported&&i.usd?'<p>الدفع المباشر معتمد من الإدارة.</p>':''}
 <small>فاتورة للرسوم التعليمية. يتولى فريق الإدارة مطابقة السند مع الاستلام. هذه الوثيقة لا تُثبت وصول الحوالة إلى المستفيد.</small></article>`;
}
function printSheet(root){
 const copy=root.querySelector('.bill-sheet').cloneNode(true);
 copy.classList.add('qy-print');document.body.append(copy);
 try{window.print();}finally{copy.remove();}
}
async function showInvoice(root,student=null,reveal=false){
 const role=student?'admin':'student';
 root.innerHTML='<p>تحميل الفاتورة…</p>';
 root.onclick=e=>e.stopPropagation();
 try{
  const i=await rpc(role,'invoice',{student,reveal:reveal?'yes':'no'});
  if(!root.isConnected)return;
  const finish=!student&&i.legacy&&!i.has_dob;
  root.innerHTML=invoiceSheet(i)+`<div class="actions spaced"><button type="button" class="btn outline" data-reveal>${reveal?'إخفاء البيانات الحساسة':'إظهار الهوية والميلاد والهاتف'}</button><button class="btn primary" type="button" data-print>طباعة أو حفظ PDF</button></div>
  <small>تُطبع البيانات كما تظهر الآن. حافظ على خصوصية النسخة.</small>
  ${finish?`<form class="stack"><h3>أكمل فاتورتك القديمة</h3><div class="pair">${!i.full_name?nameField():''}${birthday()}${!i.country?countryField():''}${!i.has_phone?phoneField():''}</div><small>تحقق من البيانات قبل حفظها. تُستكمل مرة واحدة.</small><button class="btn primary" type="submit">حفظ البيانات</button>${feedback}</form>`:''}
  ${student&&i.legacy&&i.usd==null?`<form class="stack">${field('السعر الأصلي الموثق بالدولار','usd','number','step="0.01" min="0.01" max="99999" required')}<label class="check"><input type="checkbox" required>راجعت سجل الرسوم الأصلي. يُثبت السعر في الفاتورة فقط.</label><button type="submit" class="btn outline">توثيق السعر مرة واحدة</button>${feedback}</form>`:''}`;
  root.querySelector('[data-reveal]').onclick=()=>showInvoice(root,student,!reveal);
  root.querySelector('[data-print]').onclick=()=>printSheet(root);
  const form=root.querySelector('form');
  if(form)bind(form,async d=>{
   await rpc(role,student?'amount':'complete',{...Object.fromEntries(d),student});
   await showInvoice(root,student);
  });
 }catch(e){root.textContent=e.message;}
}
async function sendInvoice(d,access,price,fee_object,plan){
 const fields=Object.fromEntries(['full_name','dob','phone','country','provider','reported','currency','confirmation','specialty','course'].map(k=>[k,String(d.get(k)||'').trim()]));
 try{await rest('rpc/qy_submit_invoice',access,'POST',{d:{...fields,usd:price,fee_object,plan}});}
 catch(e){
  if(e.code==='QY008')throw Error('يجب مطابقة مبلغ السند مع الدفعة المطلوبة بالدولار.');
  if(e.code==='QY006')throw Error('راجع مبلغ الدفعة الأولى ووثائق الضمان.');
  if(e.code==='QY001')throw Error('تحقّق من الاسم وتاريخ الميلاد والهاتف والدولة.');
  if(e.code==='QY002')throw Error('راجع المبلغ ووسيلة الدفع وحدّث الصفحة للتحقق من السعر.');
  if(plan||e.status!==409)throw e;
  await rest('rpc/qy_billing',access,'POST',{op:'invoice',d:{}});
 }
}
export {birthday,routeFields,countryField,providerName,paymentFields,wireRoutes,managePayments,showInvoice,sendInvoice,invoiceSheet};
