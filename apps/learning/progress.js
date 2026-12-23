import {esc,ic,bind,feedback,msg,field} from '../../scripts/ui.js';
import {token,rest} from '../../scripts/service.js';
import {showClassContent} from '../../scripts/course-content.js';

const number=n=>n.toLocaleString('ar');
const tags=['الموقف','الفكرة الأساسية','مثال محلول','جرّب مع مساعد ذكي','تطبيقك العملي','قارن إجابتك'];
const rpc=async(name,body,role='student')=>rest('rpc/'+name,await token(role),'POST',body);
function awardBox(s){
 const a=s.award;
 if(!a)return '<p class="note">'+(s.done===s.total?'اجتزت جميع الاختبارات. افتح الدورة بعد تصحيح الاسم لاستلام الشهادتين. ':'')+(s.names_ok?'ستظهر شهادتا الإتمام بالعربية والإنجليزية هنا بعد اجتياز جميع الاختبارات.':'اطلب من الإدارة مراجعة اسمك العربي والإنجليزي لإصدار الشهادتين. تقدّمك محفوظ.')+'</p>';
 return `<section class="qy-award"><h3>${ic('check')} اكتملت دورتك</h3><p>شهادتا إتمام من أكاديمية QY بتاريخ <bdi>${esc(a.issued)}</bdi></p>
 <div class="actions"><button type="button" class="btn gold" data-award="ar">الشهادة العربية PDF</button><button type="button" class="btn light" data-award="en">English PDF</button></div>
 <p>${esc(a.ar)} · <bdi dir="ltr">${esc(a.en)}</bdi></p><small>مرجع الشهادة <bdi>${esc(a.serial)}</bdi></small>${feedback}</section>`;
}
function quiz(s){
 return `<form class="stack qy-quiz"><h3>اختبار المحاضرة</h3><p>أجب عن الأسئلة الثلاثة بشكل صحيح. يمكنك المراجعة وإعادة المحاولة.</p>
 ${s.questions.map(([q,...choices],i)=>`<fieldset><legend>${number(i+1)}. ${esc(q)}</legend>${choices.map((c,j)=>`<label><input type="radio" required name="q${i}" value="${j}"><span>${esc(c)}</span></label>`).join('')}</fieldset>`).join('')}
 <button type="submit" class="btn primary">تصحيح الإجابات</button>${feedback}</form>`;
}
export async function mountStudy(root,course,openFile,refreshCourse){
 if(!course)return showClassContent(root,course,openFile,esc);
 let state=await rpc('qy_lesson_progress',{p_course:course.id});
 if(!root.isConnected)return;
 if(!state)return showClassContent(root,course,openFile,esc);
 let active=Math.min(state.done+1,state.total);
 function render(notice=''){
  const s=state,unit=s.outline[active-1],parts=s.content[unit.id];
  const lesson=course.qy_course_sections.flatMap(x=>x.qy_course_lessons).find(l=>l.id===unit.id);
  if(!lesson||!parts)throw Error('أعد فتح الدورة لتحديث المحاضرات.');
  root.innerHTML=`<div class="qy-meter"><div><strong>${number(s.done)} من ${number(s.total)} مكتملة</strong><b>${number(Math.round(s.done/s.total*100))}٪</b></div><progress max="${s.total}" value="${s.done}" aria-label="نسبة الإتمام"></progress></div>
  ${notice?'<p class="feedback" role="status">'+esc(notice)+'</p>':''}${awardBox(s)}
  <nav class="qy-outline" aria-label="محاضرات الدورة">${s.outline.map(x=>`<button type="button" data-pos="${x.pos}" ${x.pos>s.done+1?'disabled':''} ${x.pos===active?'aria-current="step"':''}><b>${number(x.pos)}</b><span>${esc(x.title)}</span><small>${x.passed?'مكتملة':x.pos===s.done+1?'متاحة':'مقفلة'}</small></button>`).join('')}</nav>
  <article class="qy-unit"><h3 tabindex="-1">${esc(unit.title)}</h3><p>عرض مرئي مكتوب بلا صوت · دقيقة ونصف</p><div data-media></div>
  ${parts.map((p,i)=>i===5?`<details><summary>قارن إجابتك بعد التطبيق</summary><p>${esc(p)}</p></details>`:`<div class="qy-part"><h4>${tags[i]}</h4><p>${esc(p)}</p></div>`).join('')}
  ${unit.passed?'<p class="feedback">اجتزت اختبار هذه المحاضرة.</p>':quiz(s)}</article>`;
  const media=root.querySelector('[data-media]');
  const mediaFiles=lesson.qy_course_files.map(f=>({...f,file_name:f.file_name==='فيديو المحاضرة.mp4'?'مشاهدة العرض':f.file_name==='ملزمة المحاضرة.pdf'?'فتح الملزمة PDF':'إضافي · '+f.file_name}));
  showClassContent(media,{qy_course_sections:[{title:'ملفات المحاضرة',qy_course_lessons:[{title:'العرض والملزمة',qy_course_files:mediaFiles}]}]},openFile,esc);
  const files=media.querySelector('.resources');
  if(files)media.replaceChildren(files);
  root.querySelectorAll('[data-pos]').forEach(b=>b.onclick=()=>{
   active=Number(b.dataset.pos);render();root.querySelector('.qy-unit h3').focus();
  });
  root.querySelectorAll('[data-award]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;
   try{const {downloadCertificate}=await import('../learning/certificate.js');await downloadCertificate(s.award,b.dataset.award);}
   catch{msg(root.querySelector('.qy-award [role=status]'),'تعذّر تحميل الشهادة. أعد المحاولة.',true);}
   finally{b.disabled=false;}
  });
  const form=root.querySelector('.qy-quiz');
  if(form)bind(form,async(d,out)=>{
   const answers=[0,1,2].map(i=>Number(d.get('q'+i)));
   const nav=root.querySelector('.qy-outline');nav.inert=true;
   try{
    const next=await rpc('qy_lesson_progress',{p_course:course.id,p_lesson:unit.id,p_answers:answers});
    if(!root.isConnected)return;
    if(next.result==='wait')return msg(out,'انتظر عشر ثوانٍ من المحاولة السابقة ثم أعد الإرسال.',true);
    if(next.result==='retry')return msg(out,'نتيجتك '+number(next.score)+' من ٣. راجع المثال ثم أعد المحاولة بعد عشر ثوانٍ.',true);
    if(next.result!=='passed')throw Error('تعذّر تأكيد النتيجة.');
    const refreshed=await refreshCourse();
    if(!root.isConnected)return;
    if(!refreshed)throw Error('تغيّرت حالة الاشتراك. ارجع إلى حسابك.');
    course=refreshed;state=next;active=Math.min(next.total,next.done+1);
    render(next.done===next.total?'أحسنت، اجتزت جميع اختبارات الدورة.':'أحسنت، فتحت المحاضرة التالية.');
    root.scrollIntoView({block:'start'});
   }finally{nav.inert=false;}
  });
 }
 render();
}
export async function reviewNames(article,id){
 const area=article.querySelector('[data-names]');
 if(!area.hidden){area.hidden=true;return;}
 const data=await rpc('qy_award_review',{p_student:id},'admin');
 area.hidden=false;
 area.innerHTML=`<form class="stack panel"><h3>بيانات شهادة الإتمام</h3>
 <p>محاضرات مجتازة · ${number(data.done)}</p>
 ${data.serial?'<p>مرجع الإصدار <bdi>'+esc(data.serial)+'</bdi> · '+esc(data.issued)+'</p>':''}
 <p>${data.valid?'راجع الاسمين مع وثيقة الطالب قبل إجراء أي تعديل.':'يلزم تصحيح الاسم بالعربية أو الإنجليزية قبل الإصدار.'}</p>
 ${field('الاسم بالعربية','ar','text','maxlength="150" required')}${field('الاسم بالإنجليزية','en','text','dir="ltr" maxlength="150" required')}
 <button type="submit" class="btn primary">اعتماد اسمي الشهادة</button>${feedback}</form>`;
 const form=area.querySelector('form');
 form.elements.ar.value=data.ar;form.elements.en.value=data.en;
 bind(form,async(d,out)=>{
  const ar=d.get('ar').trim(),en=d.get('en').trim();
  if(!/[ء-ي]/.test(ar)||!/[a-zA-Z]/.test(en))throw Error('اكتب كل اسم بلغته.');
  if(!confirm('تأكيد مطابقة الاسمين للوثائق وتحديث أي شهادة حالية؟'))return msg(out,'لم يتغير الاسم.');
  await rpc('qy_award_review',{p_student:id,p_ar:ar,p_en:en},'admin');
  msg(out,'حُفظ الاسمان للشهادتين. يستطيع الطالب فتح الدورة مجدداً بعد الإتمام.');
 });
}
