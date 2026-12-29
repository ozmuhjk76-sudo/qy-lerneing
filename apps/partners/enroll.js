import {rest,token} from '../../scripts/service.js';
import {esc} from '../../scripts/ui.js';
import {digits} from '../../scripts/data.js';

export function enrollmentState(row){
 if(row.state==='rejected')return 'مرفوض';
 if(!row.eligible)return 'موقوف لحين مراجعة السداد';
 if(row.activated)return 'الدخول مفعّل';
 return row.registered?'مسجّل بانتظار تعيين كلمة المرور':'مؤهّل للتسجيل';
}
export function canEnroll(row){
 return row.state==='pending'&&row.eligible===true&&!row.registered&&!row.activated&&row.code!=='qy0001';
}
async function request(args={}){
 return rest('rpc/qy_admin_partner_enrollment',await token('admin'),'POST',args);
}
export async function enrollment(el){
 el.innerHTML=`<section class="container page admissions" dir="rtl">
  <div class="row"><a class="inline" href="/admin/">إدارة القبول</a><button class="btn outline" data-refresh>تحديث</button></div>
  <h1>طلبات الشراكة</h1>
  <p class="intro">تظهر الطلبات المؤكدة بالبريد فقط. اقبل طلب الطالب بعد اعتماد دفع 100 دولار والتحقق من الإيصال. يحتفظ الطالب برقم عضويته ويعيّن كلمة مرور الشريك بنفسه من بوابة الشركاء.</p>
  <section class="panel stack">
   <label class="field">بحث بالاسم أو رقم العضوية<input type="search" placeholder="qy0002" autocomplete="off"></label>
   <p role="status" aria-live="polite"></p><div data-list></div>
  </section></section>`;
 const find=s=>el.querySelector(s),search=find('input'),list=find('[data-list]'),status=find('[role=status]'),refresh=find('[data-refresh]');
 let rows=[],busy=false;
 function render(){
   const term=digits(search.value).trim().toLowerCase();
   const cards=rows.map((r,i)=>{
     if(![r.code,r.name].join(' ').toLowerCase().includes(term))return '';
     return `<article class="request" style="overflow-wrap:anywhere">
      <h3>${esc(r.name||'طالب الأكاديمية')} · <bdi>${esc(r.code)}</bdi></h3>
      <p>${esc(r.course)} · ${enrollmentState(r)}</p>
      ${canEnroll(r)?`<button class="btn primary" data-index="${i}">قبول الطلب</button>`:''}${r.state==='pending'?` <button class="btn outline" data-reject data-index="${i}">رفض مع توضيح</button>`:''}${r.reason?`<p>${esc(r.reason)}</p>`:''}</article>`;
   }).join('');
   list.innerHTML=cards||'<p class="soft">'+(rows.length?'لا توجد نتائج مطابقة.':'لا توجد طلبات شراكة حتى الآن.')+'</p>';
 }
 async function load(){
   if(busy)return;
   busy=refresh.disabled=search.disabled=true;
   status.textContent='جارٍ التحقق من الأهلية…';list.replaceChildren();rows=[];
   try{
     rows=await request();
     status.textContent='المؤهّلون للتسجيل '+rows.filter(canEnroll).length+' · المسجّلون '+rows.filter(r=>r.registered).length;
     render();
   }catch{rows=[];status.textContent='تعذّر تحميل القائمة. تحقّق من جلسة الإدارة ثم اضغط تحديث.';}
   finally{busy=refresh.disabled=search.disabled=false;}
 }
 refresh.onclick=load;
 search.oninput=render;
 list.onclick=async event=>{
   const b=event.target.closest('button[data-index]');
   if(!b||busy)return;
   const r=rows[Number(b.dataset.index)];
   if(r?.state==='pending'&&b.hasAttribute('data-reject')){
    const note=prompt('سبب الرفض الذي سيظهر للطالب')?.trim();
    if(!note)return;
    if(note.length<3||note.length>240){status.textContent='اكتب سببًا من 3 إلى 240 حرفًا.';return;}
    busy=refresh.disabled=search.disabled=true;
    try{
      await rest('rpc/qy_reject_application',await token('admin'),'POST',{student_id:r.student,code_in:r.code,note});
      r.state='rejected';r.reason=note;render();status.textContent='رُفض الطلب · '+r.code;
    }catch{status.textContent='تعذّر حفظ القرار. حدّث القائمة.';}
    finally{busy=refresh.disabled=search.disabled=false;}
    return;
   }
   if(!r||!canEnroll(r)||!confirm('تأكيد تسجيل '+r.name+' ('+r.code+') في برنامج الشركاء؟'))return;
   busy=b.disabled=refresh.disabled=search.disabled=true;
   status.textContent='جارٍ التسجيل…';
   try{
     const result=await request({p_student:r.student,p_code:r.code});
     if(!result?.registered)throw Error();
     r.registered=true;r.state='approved';render();
     status.textContent=(result.created?'تم التسجيل بنجاح · ':'مسجّل مسبقًا · ')+r.code;
   }catch{list.replaceChildren();rows=[];status.textContent='تعذّر تأكيد التسجيل. اضغط تحديث للتحقق من حالة العضوية والسداد.';}
   finally{busy=refresh.disabled=search.disabled=false;}
 };
 await load();
}
