import {mountStudy} from './study.js';
import {BASE} from './config.js';
import {readClassContent,makeCourseFileLink} from './course-content.js';
import {tracks,byId,countries,localPrice,coursePrice,availableCourses,syncCatalog,statusText,codeOf} from './data.js';
import {ic,kicker,link,crumb,field,opts,feedback,bind,msg,loading,esc} from './ui.js';
import {token,member,userInfo,rest,filter,logout,notify,checkJPEG,upload,submitRow,http} from './service.js';
const file=(label,name)=>field(label,name,'file','accept="image/jpeg,.jpg,.jpeg" required');
const pill=s=>`<span class="pill ${['approved','pending','rejected'].includes(s)?s:''}">${esc(statusText(s))}</span>`;
const refreshBtn='<button class="btn outline" id="refresh">تحديث الحالة</button>';
let preferred='';export function remember(id){if(byId(id)){preferred=id;try{sessionStorage.setItem('qy-track',id);}catch{}}}
function defaultTrack(){try{return preferred||sessionStorage.getItem('qy-track')||'AI';}catch{return preferred||'AI';}}
function identityForm(){return `<section class="panel"><h2>توثيق الهوية</h2><p>أرفق صورتين بصيغة JPG، بحد أقصى ٥ ميغابايت للصورة الواحدة.</p><form class="stack" id="identity"><div class="pair"><label class="field">نوع الهوية<select name="type"><option value="national_id">بطاقة شخصية</option><option value="passport">جواز سفر</option></select></label>${field('رقم الهوية','number','text','minlength="3" maxlength="100" required')}</div>${file('صورة الهوية','id')}${file('صورة شخصية بجانب الهوية','selfie')}<label class="check"><input type="checkbox" required>أوافق على حفظ الوثائق في ملفي الخاص لأغراض المراجعة.</label><button class="btn primary" type="submit">إرسال الوثائق للمراجعة</button>${feedback}</form></section>`;}
function enrollmentForm(region){return `<section class="panel"><h2>طلب الاشتراك في دورة</h2><p class="note"><a href="/#trial"><strong>جرّب عيّنات الدروس مجاناً</strong></a>، واختر من المقررات المنشورة أدناه.</p><form class="stack" id="enroll-form"><div class="pair"><label class="field">المسار<select name="specialty">${opts(tracks.map(t=>[t.id,t.name]),defaultTrack())}</select></label><label class="field">المقرر<select name="course"></select></label></div><p class="soft">سعر المقرر <b id="usd"></b> · المقابل المحلي الاسترشادي <b id="local"></b></p><div class="pair"><label class="field">طريقة التحويل<select name="method"></select></label><label class="field">البنك أو المزود<select name="provider"></select></label></div><small>هذه الصفحة لا تخصم أي مبلغ. اطلب بيانات التحويل الرسمية والمبلغ النهائي والرسوم من الإدارة حسب بلدك قبل الدفع. دفع رسوم الدورة لا يتطلب الانضمام إلى برنامج الشركاء. رفع السند لا يعني اعتماد الاشتراك.</small>${file('سند التحويل (JPG)','receipt')}<button type="submit" class="btn primary">إرسال طلب الاشتراك</button>${feedback}</form></section>`;}
function providers(region,method){if(method==='binance')return ['Binance'];if(method!=='bank')return ['مزود محلي مرخص'];if(region.startsWith('YE'))return ['بنك اليمن الدولي','بنك التضامن','بنك الكريمي للتمويل الأصغر الإسلامي','بنك اليمن والكويت','بنك سبأ الإسلامي','بنك آخر'];if(region==='SA')return ['مصرف الراجحي','البنك الأهلي السعودي','بنك الرياض','مصرف الإنماء','البنك السعودي الأول','بنك البلاد','بنك آخر'];return ['بنك محلي'];}
function summary(row){const notes={pending:'طلبك لدى الإدارة. تظهر نتيجة المراجعة هنا.',approved:'اعتمدت الإدارة اشتراكك. يمكنك فتح نافذة الدورة.',rejected:'لم يُقبل طلب الاشتراك. راجع الإدارة بشأن المستندات أو السند.'};return `<section class="panel"><h2>دورتي التعليمية</h2>${pill(row.status)}<h3>${esc(row.course)}</h3><p>${esc(byId(row.specialty)?.name)} · ${esc(notes[row.status])}</p><div class="actions">${row.status==='approved'?link('/#classroom','الدخول إلى الدورة','primary','book'):''}${refreshBtn}</div></section>`;}
export async function student(el){
 el.innerHTML=loading;const t=await token('student'),u=await userInfo(t),uid=u.id,meta=u.user_metadata||{},f=filter(uid);
 if(u.app_metadata?.qy_partner_only){await logout('student');throw Error('ادخل إلى بوابة الطالب بحسابك التعليمي.');}
 const [m,ids,rows]=await Promise.all([member(uid,meta.inviter,t),rest('qy_identity_requests'+f+'&select=status',t),rest('qy_course_requests'+f+'&select=status,course,specialty',t)]);
 if(!el.isConnected)return;const row=rows[0],identity=ids[0],region=countries.find(c=>c[0]===meta.country)||countries.at(-1);
 el.innerHTML=`<section class="container page">${crumb('بوابة الطالب')}<div class="row"><div>${kicker('بوابة الطالب')}<h1>أهلاً، ${esc(meta.name_ar||meta.name_en||'عضو الأكاديمية')}</h1></div><button class="btn outline" id="out">تسجيل الخروج</button></div><div class="desk"><aside><div class="member"><img src="/assets/logo.svg" width="42" height="42" alt=""><p>بطاقة العضوية التعليمية</p><h2>${esc(meta.name_ar||meta.name_en||'عضو QY')}</h2><strong dir="ltr">${esc(codeOf(m.member_no))}</strong><div>${esc(byId(row?.specialty)?.name||'عضو الأكاديمية')}</div></div><div class="panel"><h3>بيانات الحساب</h3><dl>${[['البريد الإلكتروني',u.email],['رقم الهاتف',meta.phone],['منطقة الإقامة',region[1]],['عضوية الداعي',m.inviter_code||'لم يُضف داعٍ']].map(([k,v])=>`<dt>${k}</dt><dd><bdi>${esc(v)}</bdi></dd>`).join('')}</dl></div></aside><div><div class="panel row status-line"><b>${ic('shield')} حالة وثائق الهوية</b>${pill(identity?.status)}</div>${row?summary(row):identity?(identity.status==='rejected'?'<section class="panel"><h2>تحتاج وثائقك إلى مراجعة</h2><p>راجع الإدارة لتصحيح الوثائق.</p>'+refreshBtn+'</section>':enrollmentForm(region)):identityForm()}<p id="notify" class="feedback" role="status"></p></div></div></section>`;
 el.querySelector('#out').onclick=async()=>{await logout('student');location.href='/#login';};
 el.querySelector('#refresh')?.addEventListener('click',()=>window.dispatchEvent(new Event('qy-render')));
 const idForm=el.querySelector('#identity');if(idForm)bind(idForm,async d=>{const access=await token('student');const number=d.get('number').trim();if(number.length<3)throw Error('أدخل رقم الهوية كاملاً.');await Promise.all([checkJPEG(d.get('id')),checkJPEG(d.get('selfie'))]);for(const n of ['id','selfie'])await upload('qy-identity',uid,n+'.jpg',d.get(n),access);await submitRow('qy_identity_requests',uid,{id_type:d.get('type'),id_number:number},access);if(el.isConnected)await student(el);});
 const form=el.querySelector('#enroll-form');if(form){const {specialty,course,method,provider}=form.elements;
 method.innerHTML=opts(region[0].startsWith('YE')?[['bank','تحويل بنكي'],['wallet','محفظة محلية'],['exchange','حوالة صرافة']]:[['bank','تحويل بنكي'],['binance','Binance حيث يتاح']]);
 form.querySelector('button[type=submit]').disabled=true;
 await syncCatalog(rest);
 const available=tracks.filter(t=>availableCourses(t.id).length);
 if(!available.length){form.innerHTML='<p>لا توجد دورات متاحة للتسجيل الآن.</p>';return;}
 specialty.innerHTML=opts(available.map(t=>[t.id,t.name]),defaultTrack());
 form.querySelector('button[type=submit]').disabled=false;
 course.onchange=()=>{
  const value=coursePrice(specialty.value,course.value);
  el.querySelector('#usd').textContent=value.toLocaleString('ar')+' دولاراً';
  el.querySelector('#local').textContent=localPrice(region,value);
 };
 specialty.onchange=()=>{course.innerHTML=opts(availableCourses(specialty.value));course.onchange();};method.onchange=()=>provider.innerHTML=opts(providers(region[0],method.value));specialty.onchange();method.onchange();
 bind(form,async d=>{const access=await token('student');await checkJPEG(d.get('receipt'));await upload('qy-receipts',uid,'receipt.jpg',d.get('receipt'),access);await submitRow('qy_course_requests',uid,{specialty:d.get('specialty'),course:d.get('course'),payment_method:d.get('method'),payment_provider:d.get('provider')},access);if(el.isConnected)await student(el);});}
 try{const sent=await rest('qy_notification_delivery'+f+'&select=event',t);for(const event of (identity?['registration','identity']:['registration']))if(!sent.some(row=>row.event===event))await notify(t,event);}catch{msg(el.querySelector('#notify'),'تعذر تأكيد إشعار الإدارة. يمكنك متابعة حالة حسابك من هنا.');}
}
export async function classroom(el){
 el.innerHTML=loading;const t=await token('student'),u=await userInfo(t),[row]=await rest('qy_course_requests'+filter(u.id)+'&select=course,specialty,status',t);
 if(!el.isConnected)return;
 if(row?.status!=='approved'){el.innerHTML=`<section class="container narrow page">${crumb('الدورة')}<div class="panel"><h1>الدخول بعد اعتماد الاشتراك</h1><p>تابع حالة طلبك من بوابة الطالب.</p>${link('/#student','العودة إلى حسابي')}</div></section>`;return;}
 el.innerHTML=`<section class="container page">${crumb(row.course)}${kicker(byId(row.specialty)?.name||'الدورة التعليمية')}<h1>${esc(row.course)}</h1>${pill(row.status)}<div class="desk classdesk"><section class="panel"><h2>مواد الدورة</h2><div id="class-content" aria-live="polite">جارٍ تحميل مواد الدورة…</div>${link('/#student','العودة إلى حساب الطالب','outline')}</section><aside class="member">${ic('team',32)}<h2>كن من شركاء النجاح</h2><p>الشراكة اختيارية. فعّل حسابك ببريدك التعليمي للحصول على رابطي دعوة، يمين ويسار، ومتابعة مستويات فريقك.</p>${link('/partner/','بوابة الشركاء','gold','team')}</aside></div></section>`;
 const root=el.querySelector('#class-content');
 try {
  const course=await readClassContent(rest,t,row);
  if(root.isConnected)await mountStudy(root,course,async file=>makeCourseFileLink(http,BASE,await token('student'),file),async()=>readClassContent(rest,await token('student'),row));
 } catch {
  if(root.isConnected)root.textContent='تعذّر تحميل مواد الدورة. أعد فتح الصفحة للمحاولة مرة ثانية.';
 }
}
