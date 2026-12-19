import {crumb,kicker,ic,link} from './ui.js';

const examples=[
 {key:'ba',image:'business',label:'مبادئ الإدارة',title:'من الفكرة إلى خطة أسبوعية',
  idea:'ابدأ بقياس الوضع الحالي وحدّد النتيجة المطلوبة وموعد المراجعة. بهذه الطريقة يعرف الفريق كيف يقيس نجاحه.',
  task:'تأخّر تسليم ٨ طلبات من أصل ٤٠ في مكتبة. أي هدف يساعد الفريق على تقييم أدائه الأسبوع المقبل؟',
  choices:['تقديم خدمة توصيل أفضل للعملاء','خفض الطلبات المتأخرة إلى ٤ من أصل ٤٠ بنهاية الأسبوع','متابعة الطلبات مع فريق التوصيل'],
  feedback:['كيف ستعرف أن الخدمة تحسّنت؟ اختر هدفاً فيه رقم وموعد.','صحيح. المطلوب خفض التأخّر من ٢٠٪ إلى ١٠٪ خلال أسبوع.','المتابعة خطوة مفيدة. اختر النتيجة التي تريد قياسها.'],correct:1},
 {key:'ai',image:'ai',label:'مدخل الذكاء الاصطناعي',title:'كيف تكتب طلباً دقيقاً؟',
  idea:'اذكر المهمة والمصدر وشكل الإجابة. حدّد للأداة ما تفعله إذا غابت معلومة، ثم قارن النتيجة بالنص الأصلي.',
  task:'ورد في محضر اجتماع أن سارة تجهّز العرض يوم الثلاثاء ويراجعه نادر. ما التعليمات التي تمنع اختلاق موعد للمراجعة؟',
  choices:['اكتب «غير محدد» إذا لم يرد الموعد في المحضر','اختر أقرب وقت مناسب بعد يوم الثلاثاء','أعد ترتيب المهام بحسب أهميتها'],
  feedback:['صحيح. يوم الثلاثاء موعد التجهيز فقط، ولم يرد موعد للمراجعة.','اختيار يوم جديد يضيف معلومة من خارج المحضر. حاول مرة أخرى.','ترتيب الأولويات لا يوضّح كيف تتعامل الأداة مع الموعد الغائب.'],correct:0}
];

export function trial(root){
 const completed=new Set();
 root.innerHTML=`<section class="container pilot">${crumb('تجربة الدورات')}${kicker('عيّنات مجانية')}<h1>جرّب درساً قصيراً</h1><p class="soft">اختر مجالك، أجب عن سؤال، ثم حمّل ورقة التطبيق. يمكنك البدء دون تسجيل.</p>
 <div class="pilot-select" role="group" aria-label="اختر عيّنة">${examples.map((x,i)=>`<button type="button" data-example="${i}" aria-pressed="false">${ic(i?'cpu':'book',18)} ${x.label}</button>`).join('')}</div>
 <article class="pilot-lesson" aria-labelledby="lesson-title"></article>
 <div class="pilot-footer"><p>سبق أن اعتمدت الإدارة طلبك؟ ستجد الفيديو وورقة الحل داخل دورتك.</p>${link('/#classroom','دخول الدورة','primary','book')}</div></section>`;
 const area=root.querySelector('.pilot-lesson'),buttons=[...root.querySelectorAll('[data-example]')];
 function select(i){
  buttons.forEach((btn,n)=>btn.setAttribute('aria-pressed',String(n===i)));
  const x=examples[i];
  area.innerHTML=`<div class="pilot-cover"><img src="/assets/${x.image}.webp" alt=""><div><h2 id="lesson-title">${x.title}</h2><p>${x.idea}</p><a class="btn gold" href="/samples/${x.key}.pdf" download="QY-${x.key}.pdf" aria-label="تحميل ورقة ${x.label} بصيغة PDF">تحميل ورقة التطبيق <span dir="ltr">PDF</span></a></div></div>
  <div class="pilot-test"><div class="row">${kicker('اختبر فهمك')}<small class="pilot-progress"></small></div><h3 id="pilot-question">${x.task}</h3>
  <div role="group" aria-labelledby="pilot-question">${x.choices.map((c,n)=>`<button type="button" aria-pressed="false" data-option="${n}"><span>${'أبج'[n]}</span>${c}</button>`).join('')}</div>
  <p role="status"></p><button class="btn outline" type="button" data-next hidden>تجربة الدرس الآخر ${ic('chev',16)}</button></div>`;
  const choices=[...area.querySelectorAll('[data-option]')],status=area.querySelector('[role=status]'),next=area.querySelector('[data-next]');
  function show(n){
   const correct=n===x.correct;
   if(correct)completed.add(i);
   choices.forEach((btn,j)=>{btn.setAttribute('aria-pressed',String(j===n));btn.classList.toggle('right',j===n&&correct);});
   status.textContent=x.feedback[n]||'';
   area.querySelector('.pilot-progress').textContent=['٠ من ٢','١ من ٢','٢ من ٢'][completed.size]+' مكتمل';
   next.hidden=!correct||completed.size===2;
   if(correct&&completed.size===2)status.textContent+=' أحسنت، أكملت العيّنتين.';
  }
  choices.forEach((btn,n)=>btn.onclick=()=>show(n));
  next.onclick=()=>{select(1-i);buttons[1-i].focus();buttons[1-i].scrollIntoView({block:'center'});};
  show(completed.has(i)?x.correct:-1);
 }
 buttons.forEach((btn,i)=>btn.onclick=()=>select(i));
 select(0);
}
