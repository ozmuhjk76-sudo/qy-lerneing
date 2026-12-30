import {esc,field,bind,feedback} from '../../scripts/ui.js';
import {http,rest,token} from '../../scripts/service.js';
import {fmt,validateFile} from '../campus/models.js';

export async function payments(op,d={},role='student'){
 try{return await rest('rpc/qy_payments',await token(role),'POST',{op,d});}
 catch(e){
  if(e.code==='QY009')throw Error('أدخل مرجع حوالة واضحًا من ٤ إلى ٩٠ حرفًا دون المسافات.');
  if(e.code==='QY006')throw Error('يجب أن يطابق السند دفعة البداية البالغة ٣٠ دولارًا. تواصل مع الإدارة لمراجعة الفاتورة.');
  if(e.code==='23505')throw Error('يوجد سند قيد المراجعة أو مرجع مستخدم سابقًا. حدّث الصفحة.');
  if(['P0002','QY003'].includes(e.code))throw Error('تغيّر الطلب. حدّث الصفحة قبل اتخاذ القرار.');
  throw e;
 }
}
const files={guarantee:'إفادة الضمان الموقعة',guarantor_id:'هوية الضامن',location_file:'صورة موقع النشاط التجاري'};
const uploadField=(name,title)=>field(title,name,'file','required accept=".jpg,.jpeg,.png,.pdf"');
export const intro=`<section class="panel stack"><h2>تعلّم الآن وسدّد على دفعات</h2>
<p>نعلم أن الظروف المادية قد تكون صعبة وأن رسوم الدورة مبلغ كبير. نعمل جاهدين لنقدّم لك أفضل الدروس، ويمكنك طلب التقسيط إذا تعذّر عليك السداد كاملًا.</p>
<p>ادفع ١٠ دولارات من سعر الدورة و٢٠ دولارًا للتحقق من الضامن. ثم سدّد ٩٠ دولارًا خلال ٤٥ يومًا من اعتماد الطلب، بحد أقصى ١٥ دولارًا للدفعة. إجمالي التكلفة مع التحقق ١٢٠ دولارًا.</p>
<ol><li>ارفع هويتك أو جواز السفر في حسابك.</li><li>اختر التقسيط والتزم بالمواعيد.</li><li>أرفق إفادة ضامن يملك نشاطًا تجاريًا، وهويته وموقع النشاط. لا يُشترط سجل تجاري.</li><li>انتظر موافقة الإدارة على المستندات والدفع لفتح الدروس.</li></ol>
<small>يتوقف الوصول للدروس بعد ١٤ يومًا من آخر دفعة معتمدة أو عند انتهاء ٤٥ يومًا وبقاء رصيد. بعد التوقف يلزم اعتماد السداد ثم إعادة التنشيط من الإدارة.</small></section>`;
function guarantee(){
 return `<p>أرفق الملفات بصيغة JPG أو PNG أو PDF حتى ٨ ميغابايت لكل ملف. سنستخدم وثيقة هويتك المرفقة سابقًا.</p>
 ${field('اسم الضامن ونشاطه وعنوان المحل','place','text','required minlength="5" maxlength="300"')}
 ${Object.entries(files).map(([k,v])=>uploadField(k,v)).join('')}
 <label class="check"><input name="agreed" type="checkbox" required value="yes">ألتزم بالسداد خلال ٤٥ يومًا وأؤكد موافقة الضامن على مشاركة وثائقه مع الإدارة للتحقق.</label>`;
}
export const choice=`<div data-choice><fieldset class="bill-fields"><legend>كيف ستسدّد الرسوم؟</legend>
<label class="check"><input name="payment_mode" type="radio" value="direct" checked required>دفع مباشر · كامل رسوم الدورة</label>
<label class="check" data-split><input name="payment_mode" type="radio" value="installment">تقسيط · ٤٥ يومًا</label>
<p class="note" data-due aria-live="polite"></p></fieldset>
<fieldset class="bill-fields" data-guarantee hidden disabled><legend>مستندات التقسيط</legend>${guarantee()}<strong>أرفق في الفاتورة سند ٣٠ دولارًا أو ما يعادله بعملة التحويل.</strong></fieldset></div>`;
export function togglePlan(form,value,local){
 const docs=form.querySelector('[data-guarantee]'),split=form.querySelector('[data-split]'),modes=form.elements.payment_mode;
 split.hidden=value!==100;
 if(split.hidden)modes.value='direct';
 const show=()=>{
  const part=modes.value==='installment',amount=part?30:value;
  docs.disabled=docs.hidden=!part;
  const estimate=form.querySelector('[data-estimate]');
  if(estimate&&local)estimate.textContent='المقابل المحلي الاسترشادي للدفعة الحالية '+local(amount)+' · أكّد مبلغ التحويل مع الإدارة قبل الدفع.';
  form.querySelector('[data-due]').textContent=part?'المطلوب الآن ٣٠ دولارًا. منها ١٠ للدورة و٢٠ للتحقق. يتبقى ٩٠ دولارًا من الدورة.':'المطلوب الآن '+value+' دولارًا. لا توجد رسوم تقسيط.';
  const {reported,currency}=form.elements;
  const validate=()=>reported.setCustomValidity(currency.value==='USD'&&reported.value&&Number(reported.value)!==amount?'المبلغ المطلوب '+amount+' دولارًا.':'');
  reported.oninput=currency.onchange=validate;
  validate();
 };
 for(const mode of modes)mode.onchange=show;
 show();
}
async function uploadProof(file,uid,key){
 if(!file?.size||file.size>8388608)throw Error('اختر ملفًا صالحًا حتى ٨ ميغابايت.');
 const ext=await validateFile(file,'fee'),path=uid+'/'+key+'/'+crypto.randomUUID()+'.'+ext;
 await http('/storage/v1/object/qy-installments/'+path,{method:'POST',token:await token('student'),body:file,headers:{'x-upsert':'false','Content-Type':{jpg:'image/jpeg',png:'image/png',pdf:'application/pdf'}[ext]}});
 return path;
}
export async function collectPlan(d,uid){
 if(!d.get('split')&&d.get('payment_mode')!=='installment')return;
 if(d.get('currency')==='USD'&&Number(d.get('reported'))!==30)throw Error('أدخل ٣٠ دولارًا لدفعة البداية.');
 const plan={place:d.get('place').trim(),agreed:d.get('agreed')};
 if(plan.place.length<5)throw Error('اكتب مكان النشاط بوضوح.');
 for(const k of Object.keys(files))plan[k]=await uploadProof(d.get(k),uid,k);
 if(d.has('payment'))plan.payment=await uploadProof(d.get('payment'),uid,'payment');
 return plan;
}
const money=n=>Number(n).toFixed(2);
export function ledger(p){
 const pending=p.proofs.some(x=>x.state==='pending'),left=100-p.paid;
 const state=p.expired?'الدروس موقوفة لتأخر السداد':p.restart?'الدفع معتمد · بانتظار إعادة التنشيط':pending?'سند قيد المراجعة':!p.started?'الطلب بحاجة إلى تصحيح':left?'تقسيط جارٍ':'تم السداد كاملًا';
 return `<h3>${state}</h3><p>رسوم الدورة المسدّدة ${money(p.paid)} $ · المتبقي ${money(left)} $</p>
 <p>رسوم التحقق المنفصلة ${p.started?'٢٠ دولارًا معتمدة':'٢٠ دولارًا غير معتمدة'}</p>
 ${p.started&&left?`<details><summary>جدول السداد المقترح · ٦ دفعات</summary><ol>${[7,15,22,30,37,45].map((day,i)=>'<li>'+fmt(Date.parse(p.started)+86400000*day)+' · ١٥ دولارًا '+(p.paid>=10+(i+1)*15?'✓':'')+'</li>').join('')}</ol></details>
 <p>${p.expired?'توقف الوصول في':'موعد الإيقاف إذا لم تُعتمد دفعة'} ${fmt(p.until)} بتوقيت عدن</p>`:''}
 <details><summary>سجل الطلبات والسداد</summary>${p.proofs.map(x=>`<p>${fmt(x.submitted)} · ${money(x.tuition+x.verification)} $ · ${({pending:'قيد المراجعة',approved:'معتمد',rejected:'مرفوض'})[x.state]} ${esc(x.note)}</p>`).join('')}</details>`;
}
export function studentFees(info,row){
 const p=info.plan,reason=info.holds.all||info.holds.student;
 if(reason)return '<section class="panel"><h2>الدراسة موقوفة إداريًا</h2><p>'+esc(reason)+'</p><a href="/#support">تواصل مع الإدارة</a></section>';
 if(!p&&(!row||row.status!=='pending'||Number(info.quote)!==100||info.currency==='USD'&&Number(info.reported)!==30))return '';
 const waiting=p?.proofs.some(x=>x.state==='pending'),reapply=!p?.started;
 const max=Math.min(15,100-(p?.paid||0)).toFixed(2);
 return `<section class="panel stack"><h2>التقسيط</h2>${p?ledger(p):''}
 ${p?.proofs[0]?.state==='rejected'?'<p class="note">'+esc(p.proofs[0].note)+'</p>':''}
 ${waiting||p?.paid===100||row.status==='rejected'?'':reapply?`<details><summary>إرفاق طلب تقسيط لسند دفعة البداية</summary>
 <form class="stack" id="apply-again"><input type="hidden" name="split" value="yes">${guarantee()}${uploadField('payment','سند دفعة البداية ٣٠ دولارًا')}<button type="submit" class="btn primary">إرسال للمراجعة</button>${feedback}</form></details>`:
 row.status==='approved'?`<form class="stack" id="pay-part"><section data-repeat-payment></section>${field('قيمة القسط بالدولار حتى '+max,'amount','number','min="0.01" step="0.01" required max="'+max+'" value="'+max+'"')}${uploadField('payment','سند القسط · حتى ٨ ميغابايت')}<button class="btn primary" type="submit">إرسال سند القسط</button>${feedback}</form>`:''}</section>`;
}
export function bindFees(el,uid,reload){
 const retry=el.querySelector('#apply-again'),part=el.querySelector('#pay-part');
 if(retry)bind(retry,async d=>{await payments('apply',await collectPlan(d,uid));await reload();});
 if(part){
  const box=part.querySelector('[data-repeat-payment]');
  box.textContent='جارٍ تحميل تعليمات السداد…';
  (async()=>{
   const t=await token('student');
   const bill=await rest('rpc/qy_billing',t,'POST',{op:'invoice',d:{}});
   const rows=await rest('rpc/qy_billing',t,'POST',{op:'routes',d:{country:bill.country}});
   const route=rows.find(x=>x.provider===bill.provider&&x.enabled);
   const {providerName}=await import('./routes.js');
   box.style.whiteSpace='pre-line';
   box.textContent=route?providerName(route.provider)+'\n'+route.instructions:'تواصل مع الإدارة لتأكيد وجهة السداد.';
  })().catch(()=>{box.textContent='تعذر تحميل تعليمات السداد.';});
 }
 if(part)bind(part,async d=>{await payments('pay',{amount:d.get('amount'),payment:await uploadProof(d.get('payment'),uid,'payment')});await reload();});
}
