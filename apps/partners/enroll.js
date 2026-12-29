import {rest,token} from '../../scripts/service.js';
import {esc} from '../../scripts/ui.js';
import {digits} from '../../scripts/data.js';

export function enrollmentState(row){
 if(!row.eligible)return 'موقوف لحين مراجعة السداد';
 if(row.activated)return 'الدخول مفعّل';
 return row.registered?'مسجّل بانتظار تعيين كلمة المرور':'مؤهّل للتسجيل';
}
export function canEnroll(row){
 return row.eligible===true&&!row.registered&&!row.activated&&row.code!=='qy0001';
}
async function request(args={}){
 return rest('rpc/qy_admin_partner_enrollment',await token('admin'),'POST',args);
}
export async function enrollment(el){
 el.innerHTML=`<section class="container page admissions" dir="rtl">
  <div class="row"><a class="inline" href="/admin/">إدارة القبول</a><button class="btn outline" data-refresh>تحديث</button></div>
  <h1>تسجيل الشركاء يدويًا</h1>
  <p class="intro">اختر طالبًا بعد اعتماد دفع 100 دولار والتحقق من الإيصال. يحتفظ الطالب برقم عضويته ويعيّن كلمة مرور الشريك بنفسه من بوابة الشركاء.</p>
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
      ${canEnroll(r)?`<button class="btn primary" data-index="${i}">تسجيل كشريك</button>`:''}</article>`;
   }).join('');
   list.innerHTML=cards||'<p class="soft">'+(rows.length?'لا توجد نتائج مطابقة.':'لا يوجد طلاب مؤهّلون أو شركاء مسجّلون حاليًا.')+'</p>';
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
   if(!r||!canEnroll(r)||!confirm('تأكيد تسجيل '+r.name+' ('+r.code+') في برنامج الشركاء؟'))return;
   busy=b.disabled=refresh.disabled=search.disabled=true;
   status.textContent='جارٍ التسجيل…';
   try{
     const result=await request({p_student:r.student,p_code:r.code});
     if(!result?.registered)throw Error();
     r.registered=true;render();
     status.textContent=(result.created?'تم التسجيل بنجاح · ':'مسجّل مسبقًا · ')+r.code;
   }catch{list.replaceChildren();rows=[];status.textContent='تعذّر تأكيد التسجيل. اضغط تحديث للتحقق من حالة العضوية والسداد.';}
   finally{busy=refresh.disabled=search.disabled=false;}
 };
 await load();
}
