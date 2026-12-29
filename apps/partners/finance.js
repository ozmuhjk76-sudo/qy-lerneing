import {countryLabel,providerName,receivingFields,wireReceiving,receivingMethods} from '../billing/routes.js';
import {translate} from './locale.js';
import {verified} from './application.js';
import {digits} from '../../scripts/data.js';
import {token,rest} from '../../scripts/service.js';
import {esc,field,bind,msg,feedback} from '../../scripts/ui.js';
import {num} from '../partners/templates.js';

const states={pending:'قيد المراجعة',approved:'معتمد بانتظار التحويل',paid:'تم توثيق التحويل',rejected:'مرفوض'};
const events={'billing.read':'عرض فاتورة','billing.complete':'استكمال بيانات فاتورة','billing.amount':'توثيق رسوم سابقة','billing.route':'تعديل تعليمات التحويل','withdrawal.approved':'اعتماد سحب','withdrawal.rejected':'رفض سحب','withdrawal.paid':'توثيق تحويل','qy_course_requests.UPDATE':'مراجعة شراء','qy_courses':'الدورات','qy_course_sections':'الأقسام','qy_course_lessons':'الدروس','qy_course_files':'ملفات الدروس'};
const day=value=>new Date(value).toLocaleString('ar-YE',{timeZone:'Asia/Aden',dateStyle:'medium',timeStyle:'short'});
const cash=value=>num(value)+' ر.ي';
async function request(role,operation,payload){
 const data=await rest('rpc/qy_finance',await token(role),'POST',{operation,payload});
 if(data?.error)throw Error(data.error);
 return data;
}
function stats(values){
 return '<div class="net-stats">'+values.map(([label,value])=>'<article><span>'+label+'</span><strong>'+num(value)+' <small>ر.ي</small></strong></article>').join('')+'</div>';
}
function claim(row,admin,english){
 const review=admin&&['approved','pending'].includes(row.status);
 const choices=row.status==='pending'?[['approved','اعتماد الطلب'],['rejected','رفض الطلب']]:[['paid','توثيق تحويل منفّذ'],['rejected','رفض الطلب']];
 return `<article class="request"><div class="row"><h3>${cash(row.amount)}</h3><span class="pill">${states[row.status]}</span></div>
 <p><bdi>${esc(row.code)}</bdi> · ${esc(row.beneficiary)} · ${esc(countryLabel(row.country,english)||row.country)} · ${esc(providerName(row.method,english))}</p>
 <small>${day(row.created_at)}</small>
 ${row.reference?'<p>'+esc(row.reference)+'</p>':''}
 ${review?`<div class="actions">${choices.map(([status,label])=>'<button class="btn outline" data-review="'+status+'" data-id="'+esc(row.id)+'">'+label+'</button>').join('')}</div>`:''}</article>`;
}
function history(row){
 const [table,action]=row.action.split('.');
 const title=events[row.action]||((action==='INSERT'?'إضافة · ':'تحديث · ')+(events[table]||table));
 return `<article class="request"><b>${esc(title)}</b> · ${day(row.at)}<p>${esc(row.detail)}</p><small>السجل <bdi>${esc(row.subject)}</bdi> · المسؤول <bdi>${esc(row.actor)}</bdi></small></article>`;
}
function member(row){
 return `<article class="request"><div class="row"><h3>${esc(row.name||row.code)}</h3><bdi>${esc(row.code)}</bdi></div>
 <p>${esc(row.course||'لم يختر دورة')} · ${row.status==='approved'?'شراء معتمد':row.status==='rejected'?'مرفوض':row.status?'قيد المراجعة':'عضوية طالب'}</p>
 ${row.partner?'<p>شريك · العمولات '+cash(row.balance.earned)+' · المتاح '+cash(row.balance.available)+' · المحوّل '+cash(row.balance.paid)+'</p>':''}</article>`;
}
export async function mountFinance(root,role,english=false){
 const admin=role==='admin';
 let view=admin?'withdrawals':'wallet',page=0,revision=0;
 const views=[['withdrawals','طلبات السحب'],['members','الطلاب'],['partners','الشركاء'],['audit','سجل الإدارة']];
 root.innerHTML=`<section class="net-panel money-view">${admin?'<nav class="net-tabs">'+views.map(([v,label])=>'<button data-view="'+v+'">'+label+'</button>').join('')+'</nav>':'<h2>محفظتي</h2>'}${feedback}<div class="money-body"></div></section>`;
 if(english)translate(root);
 const body=root.querySelector('.money-body'),notice=root.querySelector('[role=status]');
 async function draw(note=''){
  const rev=++revision;
  root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  body.innerHTML='<p>جارٍ التحميل…</p>';msg(notice,note);
  try{
   const data=await request(role,view==='partners'?'members':view,{filter:view,page});
   if(!root.isConnected||rev!==revision)return;
   const wallet=data.balance;
   const canRequest=wallet?.available>0&&!wallet.held;
   const form=canRequest?`<details><summary>تقديم طلب سحب</summary><form class="stack">
    ${field('المبلغ بالريال اليمني','amount','number','min="1" max="'+wallet.available+'" step="1" required')}
    ${field('اسم المستفيد كما في الهوية','beneficiary','text','minlength="3" maxlength="150" required')}
    ${receivingFields(english)}
    ${field('كلمة مرور الشريك','password','password','autocomplete="current-password" minlength="10" required')}
    <div hidden data-confirm>${field('رمز التحقق المرسل لبريد الطالب','otp','text','autocomplete="one-time-code" inputmode="numeric" maxlength="12"')}
    <button class="btn outline" type="button" data-reset>تعديل التفاصيل أو طلب رمز جديد</button></div>
    <small>يُحجز المبلغ إلى حين مراجعة الإدارة. تواصل مع الإدارة لتأكيد بيانات الاستلام.</small><button type="submit" class="btn primary">إرسال الطلب</button>${feedback}</form></details>`:'';
   const summary=wallet?stats([['المتاح للسحب',Math.max(wallet.available,0)],['محجوز للطلبات',wallet.held],['تم تحويله',wallet.paid]])+form+'<h3>طلبات السحب</h3>':'';
   const render=view==='audit'?history:['members','partners'].includes(view)?member:r=>claim(r,admin,english);
   body.innerHTML=summary+(data.rows.length?data.rows.slice(0,20).map(render).join(''):'<p class="net-empty">لا توجد سجلات هنا بعد.</p>')+
    `<div class="net-pager">${page?'<button class="btn outline" data-turn="-1">السابق</button>':''}${data.rows.length>20?'<button class="btn outline" data-turn="1">التالي</button>':''}</div>`;
   if(english)translate(body);
   if(canRequest){
    let challenge;
    const form=body.querySelector('form');
    wireReceiving(form,english);
    const submit=form.querySelector('button[type=submit]');
    submit.textContent='التحقق وإرسال رمز البريد';
    form.querySelector('[data-reset]').onclick=()=>draw();
    bind(form,async (d,s)=>{
     if(challenge){
      await verified(role,{action:'finish',id:challenge,otp:digits(d.get('otp'))});
      page=0;await draw('تم استلام طلب السحب وهو بانتظار موافقة الإدارة.');return;
     }
     const input=Object.fromEntries(d);
     if(!receivingMethods(input.country).includes(input.method))throw Error(english?'Check the country and method.':'راجع الدولة ووسيلة الاستلام.');
     const result=await verified(role,{...input,action:'start',amount:Number(input.amount)});
     challenge=result.id;
     if(!challenge)throw Error('تعذر طلب رمز البريد.');
     form.elements.password.value='';
     for(const field of form.querySelectorAll('input:not([name=otp]),select'))field.disabled=true;
     form.querySelector('[data-confirm]').hidden=false;
     form.elements.otp.required=true;form.elements.otp.focus();
     submit.textContent='تأكيد السحب وإرساله للإدارة';
     msg(s,'أدخل رمز البريد خلال خمس دقائق.');
    });
   }
  }catch(error){if(rev===revision){body.innerHTML='<button class="btn outline" data-turn="0">إعادة المحاولة</button>';msg(notice,error.message,true);}}
 }
 root.onclick=async event=>{
  const b=event.target.closest('button');if(!b||b.disabled)return;
  const {view:next,turn,review,id}=b.dataset;
  if(next){view=next;page=0;return draw();}
  if(turn!==undefined){page=Math.max(0,page+Number(turn));return draw();}
  if(!review||!admin)return;
  let reference='';
  if(review!=='approved'){
   reference=window.prompt(review==='paid'?'أدخل مرجع التحويل المنفّذ خارج المنصة لتوثيقه.':'أدخل سبب الرفض الذي سيظهر للشريك.');
   if(!reference?.trim())return;
  }else if(!confirm('اعتماد طلب السحب لمتابعة التحويل يدوياً؟'))return;
  b.disabled=true;
  try{await request(role,'review',{id,status:review,reference});await draw('حُفظ القرار وأُضيف إلى سجل الإدارة.');}
  catch(error){msg(notice,error.message,true);b.disabled=false;}
 };
 await draw();
}
