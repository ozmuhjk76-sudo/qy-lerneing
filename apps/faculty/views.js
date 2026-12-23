import {api,attachment,uploadCampus,frame,fill,select,area,submit} from '../campus/models.js';
import {countryField,routeFields,birthday,wireRoutes} from '../../scripts/billing.js';
import {esc,link,field,bind,msg} from '../../scripts/ui.js';
import {codeOf} from '../../scripts/data.js';
import {token,userInfo,member,rest,filter,logout} from '../../scripts/service.js';
import {identityForm,wireIdentity} from '../learning/views.js';
import {correction,wireCorrection} from '../../scripts/review.js';
const roles=[['teacher','مدرّس'],['trainer','مدرّب']];
const roleLabel=k=>k==='trainer'?'مدرّب':'مدرّس';
function intro(el){
 fill(el,frame('درّس مع أكاديمية QY','شارك خبرتك في محاضرات حيّة، وكلّف طلابك بتمارين يومية وتابع تسليماتهم.',
 `<section class="camp-split"><article class="panel"><h2>طلب انضمام مدرّس أو مدرّب</h2><ol class="camp-steps"><li>أنشئ حساباً تعليمياً أو استخدم عضويتك الحالية.</li><li>وثّق هويتك وحدّد تخصصك وخبرتك.</li><li>أرفق سند الاشتراك بعد التنسيق مع الإدارة.</li></ol>
 <div class="actions">${link('/#faculty-register','بدء التقديم','primary')}${link('/#faculty-login','دخول المعلّم','outline')}</div></article>
 <aside class="panel"><span class="camp-tag">رسوم اشتراك التدريس</span><h2>٥٠ دولاراً</h2><p>رسوم مستقلة عن شراء الدورات. تُفتح أدوات التدريس بعد مراجعة الوثائق والسند وتحديد المقرّر من الإدارة.</p><p>لا ترسل أي مبلغ قبل تأكيد بيانات الاستلام الرسمية.</p></aside></section>`),'student');
}
async function facultyPage(el){
 const t=await token('student'),u=await userInfo(t),meta=u.user_metadata||{};
 const [m,ids,r]=await Promise.all([member(u.id,meta.inviter,t),rest('qy_identity_requests'+filter(u.id)+'&select=status,reason,review_note,review_id',t),api('faculty')]);
 if(!el.isConnected)return;
 const j=ids[0],a=r.application,nom=r.nomination;
 const banner=nom&&!a?`<div class="panel"><h3>دعوة من الإدارة</h3>رشحتك الإدارة للعمل بصفة ${roleLabel(nom.kind)} في ${esc(nom.title)}. أكمل الطلب أدناه.</div>`:'';
 const state=a?`<section class="panel"><span class="camp-tag">${roleLabel(a.kind)} · ${esc(a.specialty)}</span><h2>${({pending:'طلبك قيد المراجعة',approved:'مقرراتي',suspended:'أُوقف التدريس مؤقتاً',rejected:'يرجى تصحيح طلبك'})[a.status]}</h2>
 ${a.note?`<p class="review-note">${esc(a.note)}</p>`:''}
 ${a.status==='approved'?courseLinks(r.courses,'faculty'):'<p>تظهر نتيجة المراجعة في هذه الصفحة.</p>'}</section>`:'';
 let body='';
 if(!j)body=identityForm();
 else if(j.status==='rejected')body=correction(j);
 else if(!a||a.status==='rejected'){
  body=`<section class="panel"><h2>التقديم للتدريس</h2><p>رسوم الاشتراك ٥٠ دولاراً. تُراجع مع وثائق حسابك التعليمي.</p>
  <form class="stack" id="faculty-form"><div class="pair">${select('kind','الصفة',roles,nom?.kind||a?.kind)}${birthday()}</div>
  ${field('التخصص أو المقرر المقترح','specialty','text',`required minlength="2" maxlength="180" value="${esc(a?.specialty||nom?.title)}"`)}${area('الخبرات وخطة التدريس',true,1600)}
  <div class="pair">${countryField(a?.country||meta.country?.split('-')[0])}${routeFields}</div><div data-instructions class="bill-note" aria-live="polite"></div>
  ${attachment(true,true)}<label class="check"><input name="confirmed" type="checkbox" value="yes" required>أؤكد أنني نسّقت مع الإدارة وسدّدت اشتراك التدريس البالغ ٥٠ دولاراً أو ما يعادله.</label>${submit('إرسال طلب التدريس')}</form></section>`;
 }
 fill(el,frame('بوابة المدرّسين والمدرّبين',(meta.name_ar||meta.name_en||'عضو الأكاديمية')+' · '+codeOf(m.member_no),
 `<div class="actions">${link('/#support','تواصل مع الإدارة','outline')}<button class="btn outline" data-out>تسجيل الخروج</button></div>${banner}${state}${body}`),'student');
 el.querySelector('[data-out]').onclick=async()=>{await logout('student');location.href='/#faculty';};
 const refresh=()=>facultyPage(el);
 if(!j)wireIdentity(el,u.id,refresh);
 else if(j.status==='rejected')wireCorrection(el,j,u.id,refresh);
 const f=el.querySelector('#faculty-form');
 if(!f)return;
 wireRoutes(f);f.elements.body.minLength=5;f.elements.body.value=a?.bio||'';
 bind(f,async(d,out)=>{
  msg(out,'جارٍ إرسال السند…');const file=await uploadCampus(d.get('attachment'),'fee','student');
  const data=Object.fromEntries(d);delete data.attachment;
  await api('apply',{...data,file});await refresh();
 });
}
function courseLinks(list,mode){
 return `<div class="camp-links">${list.map(c=>link((mode==='admin'?'/admin/':'/')+'#room?course='+encodeURIComponent(c.id),c.title+(c.published===false?' · مسودة':''),'outline','book')).join('')||'<p>لم تُسند مقررات بعد.</p>'}</div>`;
}
export {intro,facultyPage,roles,roleLabel,courseLinks};
