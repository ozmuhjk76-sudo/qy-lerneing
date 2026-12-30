import {intro,choice,collectPlan,togglePlan,payments,studentFees,bindFees} from '../billing/installments.js';
import {documents,portfolio,bindPortfolio} from '../admissions/documents.js';
import {uploadCampus} from '../campus/models.js';
import {correction,wireCorrection} from '../admissions/review.js';
import {paymentFields,wireRoutes,showInvoice,sendInvoice} from '../billing/views.js';
import {mountStudy} from '../learning/progress.js';
import {BASE} from '../../scripts/config.js';
import {readClassContent,makeCourseFileLink} from '../../scripts/course-content.js';
import {tracks,byId,countries,localPrice,coursePrice,availableCourses,syncCatalog,statusText,codeOf} from '../../scripts/data.js';
import {ic,kicker,link,crumb,field,opts,feedback,bind,msg,loading,esc} from '../../scripts/ui.js';
import {canManage,token,member,userInfo,rest,filter,logout,notify,checkJPEG,upload,submitRow,http} from '../../scripts/service.js';
const file=(label,name)=>field(label,name,'file','accept="image/jpeg,.jpg,.jpeg" required');
const pill=s=>`<span class="pill ${['approved','pending','rejected'].includes(s)?s:''}">${esc(statusText(s))}</span>`;
const refreshBtn='<button class="btn outline" id="refresh">تحديث الحالة</button>';
let preferred='';export function remember(id){if(byId(id)){preferred=id;try{sessionStorage.setItem('qy-track',id);}catch{}}}
function defaultTrack(){try{return preferred||sessionStorage.getItem('qy-track')||'AI';}catch{return preferred||'AI';}}
function identityForm(){return `<section class="panel"><h2>توثيق الهوية</h2><p>أرفق صورتين بصيغة JPG، بحد أقصى ٥ ميغابايت للصورة الواحدة.</p><form class="stack" id="identity"><div class="pair"><label class="field">نوع الهوية<select name="type"><option value="national_id">بطاقة شخصية</option><option value="passport">جواز سفر</option></select></label>${field('رقم الهوية','number','text','minlength="3" maxlength="100" required')}</div>${file('صورة الهوية','id')}${file('صورة شخصية بجانب الهوية','selfie')}<label class="check"><input type="checkbox" required>أوافق على حفظ الوثائق في ملفي الخاص لأغراض المراجعة.</label><button class="btn primary" type="submit">إرسال الوثائق للمراجعة</button>${feedback}</form></section>`;}
function enrollmentForm(meta){return `<section class="panel"><h2>طلب الاشتراك في دورة</h2><p class="note"><a href="/#trial"><strong>جرّب عيّنات الدروس مجاناً</strong></a>، واختر من المقررات المنشورة أدناه.</p><form class="stack" id="enroll-form"><div class="pair"><label class="field">المسار<select name="specialty">${opts(tracks.map(t=>[t.id,t.name]),defaultTrack())}</select></label><label class="field">المقرر<select name="course"></select></label></div><p class="soft">سعر المقرر <b id="usd"></b> · المقابل المحلي الاسترشادي <b id="local"></b></p>${choice}${paymentFields(meta)}<button type="submit" class="btn primary">إرسال طلب الاشتراك</button>${feedback}</form></section>`;}
function summary(row,allowed){const notes={pending:'طلبك لدى الإدارة. تظهر نتيجة المراجعة هنا.',approved:'اعتمدت الإدارة اشتراكك. يمكنك فتح نافذة الدورة.',rejected:'راجع سبب الرفض وصحّح المطلوب في هذه الصفحة.'};return `<section class="panel"><h2>دورتي التعليمية</h2>${pill(row.status)}<h3>${esc(row.course)}</h3><p>${esc(byId(row.specialty)?.name)} · ${esc(!allowed&&row.status==='approved'?'راجع حالة الدفع أو الإيقاف أدناه.':notes[row.status])}</p><div class="actions">${allowed&&row.status==='approved'?link('/#classroom','الدخول إلى الدورة','primary','book'):''}${refreshBtn}</div></section>`;}
export async function student(el){
 el.innerHTML=loading;const t=await token('student'),u=await userInfo(t),uid=u.id,meta=u.user_metadata||{},f=filter(uid);
 if(u.app_metadata?.qy_partner_only){await logout('student');throw Error('ادخل إلى بوابة الطالب بحسابك التعليمي.');}
 const [m,ids,rows]=await Promise.all([member(uid,meta.inviter,t),rest('qy_identity_requests'+f+'&select=status,review_id,reason,review_note',t),rest('qy_course_requests'+f+'&select=status,course,specialty,quoted_usd',t)]);
 const [school,manager,info]=await Promise.all([documents('school'),canManage(t,uid),payments('mine')]);
 if(rows[0]?.status==='pending'&&!info.plan){
  const i=await rest('rpc/qy_billing',t,'POST',{op:'invoice',d:{}}).catch(()=>null);
  info.currency=i?.currency;info.reported=i?.reported;info.quote=i?.usd;
 }
 if(!el.isConnected)return;const row=rows[0],identity=ids[0],region=countries.find(c=>c[0]===meta.country)||countries.at(-1);
 el.innerHTML=`<section class="container page">${crumb('بوابة الطالب')}<div class="row"><div>${kicker('بوابة الطالب')}<h1>أهلاً، ${esc(meta.name_ar||meta.name_en||'عضو الأكاديمية')}</h1></div><button class="btn outline" id="out">تسجيل الخروج</button></div><div class="actions campus-nav">${manager?'<a class="btn primary" href="/admin/">مساحة الإدارة</a>':''}<a href="/partner/" class="btn outline">مكتب الشركاء</a><a href="/#live" class="btn primary">المحاضرات والتكاليف</a><a href="/#support" class="btn outline">استفسار أو بلاغ</a><a href="/#faculty" data-teacher-link class="btn outline">بوابة التدريس</a></div>${!row&&!info.holds.student&&!info.holds.all?intro:''}<div class="desk"><aside><div class="panel" data-card></div><div class="panel"><h3>بيانات الحساب</h3><dl>${[['البريد الإلكتروني',u.email],['رقم الهاتف',meta.phone],['منطقة الإقامة',region[1]],['عضوية الداعي',m.inviter_code||'لم يُضف داعٍ']].map(([k,v])=>`<dt>${k}</dt><dd><bdi>${esc(v)}</bdi></dd>`).join('')}</dl></div>${portfolio('school',school,identity?.status==='rejected')}</aside><div><div class="panel row status-line"><b>${ic('shield')} حالة وثائق الهوية</b>${pill(identity?.status)}</div>${identity?.status==='rejected'?correction(identity):''}${studentFees(info,row)}${row?summary(row,info.allowed)+'<section id="billing" class="panel"></section>':info.holds.student||info.holds.all?'':identity?(identity.status==='rejected'?refreshBtn:enrollmentForm(meta)):identityForm()}<div data-program></div><section class="panel"><h2>بعد إتمام الدورة</h2><p>اجتز اختبارات المقرر واستخرج شهادتيك بالعربية والإنجليزية من صفحة الدورة.</p><a class="inline" href="/#faculty">تقدّم للعمل مدرّسًا أو مدرّبًا</a></section><p id="notify" class="feedback" role="status"></p></div></div></section>`;
 el.querySelector('#out').onclick=async()=>{await logout('student');location.href='/#login';};
 el.querySelector('#refresh')?.addEventListener('click',()=>window.dispatchEvent(new Event('qy-render')));
 const card=el.querySelector('[data-card]'),program=el.querySelector('[data-program]');
 import('./card.js').then(x=>x.mountCard(card,u,m,row,manager)).catch(()=>{card.textContent=codeOf(m.member_no);});
 import('../partners/application.js').then(x=>x.application(program,u.email)).catch(()=>{program.textContent='تعذر فتح برنامج الشركاء.';});
 bindPortfolio(el,'school',school,()=>student(el));
 if(identity?.status==='rejected')wireCorrection(el,identity,uid,()=>student(el));
 if(row)showInvoice(el.querySelector('#billing'));
 bindFees(el,uid,()=>student(el));
 wireIdentity(el,uid,()=>student(el));
 const form=el.querySelector('#enroll-form');if(form){const {specialty,course}=form.elements;wireRoutes(form);
 form.querySelector('button[type=submit]').disabled=true;
 await syncCatalog(rest);
 const available=tracks.filter(t=>availableCourses(t.id).length);
 if(!available.length){form.innerHTML='<p>لا توجد دورات متاحة للتسجيل الآن.</p>';return;}
 specialty.innerHTML=opts(available.map(t=>[t.id,t.name]),defaultTrack());
 form.querySelector('button[type=submit]').disabled=false;
 course.onchange=()=>{
  const value=coursePrice(specialty.value,course.value);
  togglePlan(form,Number(value));
  el.querySelector('#usd').textContent=value.toLocaleString('ar')+' دولاراً';
  el.querySelector('#local').textContent=localPrice(region,value);
 };
 specialty.onchange=()=>{course.innerHTML=opts(availableCourses(specialty.value));course.onchange();};specialty.onchange();
 bind(form,async d=>{const access=await token('student');const plan=await collectPlan(d,uid);const fee=await uploadCampus(d.get('receipt'),'fee','student');await sendInvoice(d,access,coursePrice(d.get('specialty'),d.get('course')),fee,plan);if(el.isConnected)await student(el);});}
 try{const sent=await rest('qy_notification_delivery'+f+'&select=event',t);for(const event of ['registration'])if(!sent.some(row=>row.event===event))await notify(t,event);}catch{ /* Notification retries on the next visit. */ }
}
export async function classroom(el){
 el.innerHTML=loading;const t=await token('student'),u=await userInfo(t),[row]=await rest('qy_course_requests'+filter(u.id)+'&select=course,specialty,status',t);
 if(!el.isConnected)return;
 if(row?.status!=='approved'||!(await payments('mine')).allowed){el.innerHTML=`<section class="container narrow page">${crumb('الدورة')}<div class="panel"><h1>الدخول بعد اعتماد الاشتراك</h1><p>تابع حالة طلبك من بوابة الطالب.</p>${link('/#student','العودة إلى حسابي')}</div></section>`;return;}
 el.innerHTML=`<section class="container page">${crumb(row.course)}${kicker(byId(row.specialty)?.name||'الدورة التعليمية')}<h1>${esc(row.course)}</h1>${pill(row.status)}<div class="actions campus-nav"><a class="btn primary" href="/#coach">المدرّب الشخصي</a><a href="/#live" class="btn primary">القاعة الحيّة والتكاليف والحضور</a><a href="/#support" class="btn outline">تواصل مع الإدارة</a></div><div class="desk classdesk"><section class="panel"><h2>مواد الدورة</h2><div id="class-content" aria-live="polite">جارٍ تحميل مواد الدورة…</div>${link('/#student','العودة إلى حساب الطالب','outline')}</section><aside class="member">${ic('team',32)}<h2>كن من شركاء النجاح</h2><p>الشراكة اختيارية. قدّم طلبك من بوابة الطالب وأكّد بريدك. بعد موافقة الإدارة وتفعيل عضويتك، استخدم رقمك للدعوات.</p>${link('/#student','طلب الانضمام وحالته','gold','team')}</aside></div></section>`;
 const root=el.querySelector('#class-content');
 try {
  const course=await readClassContent(rest,t,row);
  if(root.isConnected)await mountStudy(root,course,async file=>makeCourseFileLink(http,BASE,await token('student'),file),async()=>readClassContent(rest,await token('student'),row));
 } catch {
  if(root.isConnected)root.textContent='تعذّر تحميل مواد الدورة. أعد فتح الصفحة للمحاولة مرة ثانية.';
 }
}

export {identityForm};
export function wireIdentity(el,uid,after){
 const idForm=el.querySelector('#identity');if(idForm)bind(idForm,async d=>{const access=await token('student');const number=d.get('number').trim();if(number.length<3)throw Error('أدخل رقم الهوية كاملاً.');await Promise.all([checkJPEG(d.get('id')),checkJPEG(d.get('selfie'))]);for(const n of ['id','selfie'])await upload('qy-identity',uid,n+'.jpg',d.get(n),access);await submitRow('qy_identity_requests',uid,{id_type:d.get('type'),id_number:number},access);if(el.isConnected)await after();});
}
