import {rest,token} from '../scripts/service.js';
import {esc} from '../scripts/ui.js';
const fmt=n=>Number(n||0).toLocaleString('ar-YE',{maximumFractionDigits:2});
const metric=(title,n,href='')=>`<${href?'a href="'+href+'"':'div'} class="kpi"><span>${title}</span><strong>${fmt(n)}</strong></${href?'a':'div'}>`;
const grid=rows=>'<div class="metrics">'+rows.map(x=>metric(...x)).join('')+'</div>';
export async function overview(root,compact=false){
 try{
  const r=await rest('rpc/qy_management',await token('admin'),'POST',{op:'overview'});
  const q=grid([['طلبات الدورات المعلّقة',r.requests,'/admin/#requests'],['طلبات الشراكة',r.applications,'/admin/#enroll'],['طلبات التدريس',r.teachers,'/admin/#campus'],['الرسائل المفتوحة',r.tickets,'/admin/#support'],['البلاغات المفتوحة',r.reports,'/admin/#support'],['الاجتماعات الحالية والقادمة',r.meetings,'/admin/#meeting']]);
  if(compact){root.innerHTML=q;return;}
  const f=r.financial;
  root.innerHTML=`<section class="container page stack">
   <div class="row"><a class="inline" href="/admin/">إدارة القبول</a><button class="btn outline" data-reload>تحديث</button></div>
   <header class="hq-banner"><h1>الأداء والتقارير</h1><p>طلبات بانتظار المتابعة ومؤشرات التعليم والتحصيل</p></header>${q}
   <section class="panel"><h2>النشاط التعليمي</h2>${grid([['الحسابات التعليمية دون المدير',r.students],['اشتراكات معتمدة',r.approved],['الدورات',r.courses],['الدروس',r.lessons],['الملفات',r.files],['شهادات الإتمام',r.certificates]])}</section>
   <section class="panel stack"><h2>التحصيل من فواتير الدورات المعتمدة</h2>
   ${r.receipts.map(x=>`<div class="row"><strong dir="ltr">${fmt(x.amount)} ${esc(x.currency)}</strong><span>${fmt(x.sales)} فاتورة</span></div>`).join('')||'<p>لا توجد مبالغ موثّقة لفواتير معتمدة بعد.</p>'}
   <h3>الأقساط والتدريس بالدولار</h3>${grid([['اشتراكات التدريس',r.teaching_usd||0],['المحصّل للدورات',r.installment_usd||0],['مخصص التحقق من الضامن',r.verifier_usd||0]])}
   <p>المبالغ حسب عملة السداد. تُستبعد المبيعات المستردة والفواتير التي لم يُسجّل فيها مبلغ.</p>
   <h3>نتيجة المبيعات المؤهلة بالريال اليمني</h3>
   ${grid([['عدد المبيعات المؤهلة',f.sales],['الإيراد',f.gross],['التكاليف المسجلة',f.costs],['التزامات العمولات',f.liability],['المحوّل',f.paid],['المحجوز للسحب',f.held]])}
   <p class="note">${f.sales?'المتبقي بعد التكاليف والعمولات المسجّلة '+fmt(f.net-f.liability)+' ر.ي. لا يشمل المصاريف غير المسجّلة.':'لا توجد مبيعات مؤهلة لحساب الربح. لا يمكن تحديد صافي ربح المنصة من الفواتير وحدها.'}</p></section>
   <section class="panel"><div class="row"><h2>أداء هيئة التدريس</h2><a href="/admin/#campus" class="inline">إدارة التدريس</a></div>
   ${r.teaching.map(t=>`<article class="request"><h3>${esc(t.name)} · <bdi>${esc(t.code)}</bdi></h3><p>${esc(t.specialty)}</p>${grid([['المقررات',t.assigned],['مواعيد انتهت',t.ended],['مواعيد قادمة',t.upcoming],['نقرات دخول الطلاب',t.visits],['التكاليف',t.tasks],['التسليمات',t.submissions],['تم تصحيحها',t.graded],['بانتظار التصحيح',t.submissions-t.graded]])}</article>`).join('')||'<p>لا يوجد مدرسون معتمدون حاليًا.</p>'}
   <small>انتهاء موعد المحاضرة أو الضغط على رابطها لا يثبت مدة الحضور داخل Zoom أو Meet.</small></section></section>`;
  root.querySelector('[data-reload]').onclick=()=>overview(root);
 }catch{root.innerHTML='<div class="panel">تعذّر تحميل المؤشرات. <button type="button" class="btn outline">أعد المحاولة</button> <a href="/admin/">القبول</a></div>';root.querySelector('button').onclick=()=>overview(root,compact);}
}
