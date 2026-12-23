import {api,submit,frame,fill,fmt,area,select} from '../campus/models.js';
import {esc,field,bind} from '../../scripts/ui.js';
async function supportPage(el,admin=false){
 const mode=admin?'admin':'student',role=mode;
 const rows=await api('tickets',{mode},role);
 if(!el.isConnected)return;
 const tickets=rows.map(r=>`<details class="panel" ${rows.length===1?'open':''}><summary>${r.kind==='report'?'بلاغ':'استفسار'} · ${esc(r.subject)} · ${r.closed?'مغلق':r.messages.at(-1).manager?'ردّت الإدارة':'بانتظار الإدارة'}</summary>
 ${admin?`<p>${esc(r.name)}</p>`:''}
 ${r.messages.map(m=>`<div class="camp-message ${m.manager?'staff':''}"><b>${m.manager?'إدارة الأكاديمية':admin?'المرسل':'أنت'}</b><small>${fmt(m.created)}</small><p>${esc(m.body)}</p></div>`).join('')}
 ${r.closed?'':`<form class="stack" data-reply="${esc(r.id)}">${area('رد جديد')}${submit('إرسال الرد')}<button type="button" class="btn outline" data-close>إغلاق المحادثة</button></form>`}</details>`).join('');
 fill(el,frame(admin?'صندوق الإدارة':'تواصل مع الإدارة',admin?'راجع الاستفسارات والبلاغات وردّ من حساب الإدارة.':'تابع الردود هنا. لا تُرسل كلمة المرور أو رمز التحقق أو رقم الهوية.',`<div class="camp-split">${admin?'':`<section class="panel"><h2>رسالة جديدة</h2><form class="stack" id="compose">${select('kind','نوع الرسالة',[['question','استفسار'],['report','بلاغ']])}${field('الموضوع','title','text','minlength="2" maxlength="140" required')}${area()}${submit('إرسال للإدارة')}</form></section>`}<section ${admin?'class="camp-wide"':''}><h2>المحادثات · ${rows.length}</h2>${tickets||'<p class="panel">لا توجد رسائل حتى الآن.</p>'}</section></div>`,admin),role);
 for(const form of el.querySelectorAll('form')){
  const id=form.dataset.reply;
  bind(form,async d=>{await api(id?'reply':'ticket',{...Object.fromEntries(d),mode,id},role);await supportPage(el,admin);});
  const b=form.querySelector('[data-close]');
  if(b)b.onclick=async()=>{if(!confirm('إغلاق المحادثة؟'))return;try{await api('close',{mode,id},role);await supportPage(el,admin);}catch(e){alert(e.message);}};
 }
}
export {supportPage};
