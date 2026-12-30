import {entranceHero,planExplorer,wirePlan} from '../partners/templates.js';
import {tracks,byId,findTracks,faqs,countries,tuitionLabel,localPrice,availableCourses,coursePrice} from '../../scripts/data.js';
import {ic,esc,link,kicker,crumb,opts} from '../../scripts/ui.js';
const slides=[
 ['ثقتكم أمانة نحملها منذ عام 2000','مهارات اليوم،','فرص الغد.','اختر من ستة مسارات مهنية بالعربية، وطبّق ما تتعلّمه في عملك. رسوم كل دورة '+tuitionLabel+'.','hero','متعلّمة تعمل على حاسوب محمول في استوديو مضاء بضوء النهار','/#catalog','اكتشف المسارات'],
 ['مسار التصميم والإبداع','من فكرة،','إلى هوية.','استكشف الألوان والخطوط والهوية البصرية، وابدأ بتكوين معرض أعمال يحمل بصمتك.','design','عيّنات ألوان وأدوات رسم في استوديو تصميم','/#course-GD','استكشف مسار التصميم'],
 ['مسار الذكاء الاصطناعي','فكرة ذكية،','تطبيق عملي.','ابدأ بهندسة الأوامر وتعرّف إلى الأتمتة وتحليل البيانات ضمن مسار الذكاء الاصطناعي.','ai','تكوين هندسي من الزجاج الأخضر والمعدن','/#course-AI','استكشف مسار الذكاء الاصطناعي']
];
function slide(n){
 const [label,title,accent,desc,img,alt,url,cta]=slides[n];
 return `<div class="hero-photo"><img src="/assets/${img}.webp" alt="${alt}" fetchpriority="high"></div><div class="hero-shade"></div><div class="container hero-layer"><div class="hero-copy">${kicker(label)}<h1>${title}<br><em>${accent}</em></h1><p class="hero-desc">${desc}</p><div class="actions">${link(url,cta,'gold','compass')}${link('/#register','إنشاء حساب','light','user')}</div></div><div class="pager" dir="ltr"><small><b>0${n+1}</b> / 03</small>${slides.map((s,i)=>`<button data-slide="${i}" aria-label="الشريحة ${i+1}، ${s[0]}" aria-pressed="${i===n}"><i></i></button>`).join('')}</div></div>`;
}
function cover(t,lazy=''){
 if(!['DA','EC'].includes(t.id))return `<img src="/assets/${t.img}.webp" ${lazy} alt="">`;
 return `<div class="course-art art-${t.id}" aria-hidden="true">${t.id==='DA'?'<div class="qy-bars"><i></i><i></i><i></i><i></i><i></i><i></i></div>':'<div class="qy-store">'+ic('bag',52)+'</div>'}</div>`;
}
function card(t){return `<a class="track-card" href="/#course-${t.id}"><div class="cover">${cover(t,'loading="lazy"')}<span>${ic(t.icon,18)}</span></div><div class="card-body"><small class="latin" lang="en" dir="ltr">${t.en}</small><h3>${t.name}</h3><p>${t.desc}</p><div class="card-meta"><span>${ic('book',15)} ${t.topics.length.toLocaleString("ar")} موضوعات</span><b>تفاصيل المسار</b></div></div></a>`;}
const steps=()=>`<div class="steps">${[['user','أنشئ حسابك','أدخل بياناتك الأساسية واحصل على رقم عضويتك التعليمية.'],['book','اختر دورتك','ارفع وثائق الهوية، ثم اختر التخصص والمقرر وأرسل طلب الاشتراك.'],['check','ادخل إلى الدورة','تابع حالة طلبك من حسابك. تفتح نافذة الدورة بعد اعتماد الإدارة.']].map(([s,t,d])=>`<article><i>${ic(s,24)}</i><div><h3>${t}</h3><p>${d}</p></div></article>`).join('')}</div>`;
const faq=(n=5)=>`<div class="faqs">${faqs.slice(0,n).map(([q,a])=>`<details><summary>${q}${ic('down',18)}</summary><p>${a}</p></details>`).join('')}</div>`;
const inspiration=[
 'كلنا في طريق واحد نحو مستقبل يجعلنا نفتخر بإنجازاتنا..',
 'جرّب فكرة واحدة من درس اليوم، حتى لو بدأت بورقة وقلم.',
 'تذكّر أول مهارة تعلّمتها وحدك. اختر الآن المهارة التالية.',
 'اكتب سؤالاً واحداً قبل أن تبدأ، وابحث عن إجابته في الدرس.',
 'خذ دقيقة لتدوّن ما أنجزته. الخطوات الصغيرة تستحق أن تُرى.'
];
export function home(el){
 el.innerHTML=`<section class="hero" aria-label="مسارات الأكاديمية المميزة">${slide(0)}</section><aside class="qy-inspire" role="status"><span aria-hidden="true">✦</span><strong></strong><button type="button" aria-label="إغلاق الرسالة">${ic("close",18)}</button></aside><a href="/#trial" class="pilot-entry">${ic("book",19)} جرّب درساً مجانياً في الإدارة أو الذكاء الاصطناعي ${ic("chev",16)}</a><section class="container section"><div class="row"><div>${kicker('دليل البرامج')}<h2>اكتشف مسارك المهني</h2></div>${link('/#catalog','جميع المسارات','outline','grid')}</div><div class="tracks">${tracks.map(card).join('')}</div></section><section class="container teach-promo"><div><h2>شارك خبرتك مع طلاب QY</h2><p>قدّم محاضرات مباشرة، وصمّم تكاليف عملية، وتابع تقدّم طلابك.</p></div><a href="/#faculty" class="btn gold">التقديم للتدريس</a></section><section class="start"><div class="container section">${kicker('دليل التسجيل')}<h2>من التسجيل إلى أول دورة</h2>${steps()}</div></section><section class="container section home-faq"><div>${kicker('مركز المساعدة')}<h2>أسئلة قبل أن تبدأ</h2>${link('/#help','كل الأسئلة','text-link')}</div>${faq(3)}</section>`;
 let index=0;
 try{index=Number(localStorage.getItem('qy-message'))||0;}catch{}
 const pop=el.querySelector('.qy-inspire');
 pop.querySelector('strong').textContent=inspiration[index]||inspiration[0];
 try{localStorage.setItem('qy-message',String((index+1)%inspiration.length));}catch{}
 const close=()=>{clearTimeout(timer);pop.remove();};
 const timer=setTimeout(close,5000);
 pop.querySelector('button').onclick=close;
 el.addEventListener('qy-leave',close,{once:true});
 const hero=el.querySelector('.hero');hero.onclick=e=>{const b=e.target.closest('[data-slide]');if(!b)return;const n=Number(b.dataset.slide);hero.innerHTML=slide(n);hero.querySelector(`[data-slide="${n}"]`).focus({preventScroll:true});};
}
export function catalog(el,q){
 el.innerHTML=`<section class="catalog-head"><div class="container">${crumb('المسارات')}${kicker('البرامج المهنية')}<h1>دليل المسارات</h1><p>ابحث باسم المسار أو المقرر، واستكشف المواد التي تناسب اهتماماتك.</p><label class="search-input">${ic('search')}<input id="catalog-q" type="search" aria-label="ابحث في دليل المسارات" placeholder="مثلاً، هندسة الأوامر أو إدارة المشاريع" value="${esc(q)}"></label></div></section><section class="container section"><p class="result-count" role="status"></p><div class="tracks"></div></section>`;
 const input=el.querySelector('input'),out=el.querySelector('.tracks');
 function update(){const found=findTracks(input.value);el.querySelector('[role=status]').textContent='المسارات المتاحة ('+found.length.toLocaleString('ar')+')';out.innerHTML=found.length?found.map(card).join(''):'<div class="empty"><h3>لا توجد مسارات مطابقة</h3><button class="btn outline">مسح البحث</button></div>';out.querySelector('button')?.addEventListener('click',()=>{input.value='';update();input.focus();});}
 input.oninput=update;update();
}
const syllabus={

 "DA": {
  "title": "أساسيات تحليل البيانات",
  "overview": "حلّل طلبات متجر صغير من أول سؤال إلى توصية قابلة للقياس. ستنظف سجلاً، وتحسب مؤشرات وتختار رسماً وتبني تقريراً قصيراً.",
  "units": [
   "من سؤال عام إلى مؤشر",
   "تنظيف سجل الطلبات",
   "المتوسط والوسيط",
   "المقارنة بين مجموعات مختلفة",
   "اختيار الرسم المناسب",
   "مشروع تقرير القرار"
  ]
 },
 "EC": {
  "title": "إطلاق متجر إلكتروني",
  "overview": "من اختيار منتج واختبار الطلب عليه إلى تسعير السلة وتجهيز الطلب وقياس أول أسبوع. نفّذ مشروع متجر افتراضي لدفاتر الدراسة.",
  "units": [
   "اختبار حاجة العميل",
   "بناء صفحة المنتج",
   "حساب تكلفة السلة",
   "تجربة إتمام الطلب",
   "إدارة المخزون والتوصيل",
   "مشروع الأسبوع الأول"
  ]
 },
 "AI": {
  "title": "مدخل الذكاء الاصطناعي",
  "overview": "حوّل ملاحظات مبعثرة إلى مساعد يجيب من وثائق محددة، ثم اختبره على أسئلة جديدة.",
  "units": [
   "كيف تكتب طلباً دقيقاً؟",
   "ما الذي يتعلّمه المصنّف؟",
   "تنظيف الأمثلة وفصل الاختبار",
   "قياس الأخطاء التي تهمك",
   "إجابة تستند إلى وثيقة",
   "مشروع مساعد المكتبة"
  ]
 },
 "BA": {
  "title": "مبادئ الإدارة",
  "overview": "أدر مشروع توصيل صغيراً من صياغة الهدف إلى مراجعة الأداء واتخاذ قرار التوسّع.",
  "units": [
   "من الفكرة إلى خطة أسبوعية",
   "من يملك القرار؟",
   "اكتشاف نقطة الاختناق",
   "اختيار تجربة ضمن الميزانية",
   "قراءة لوحة المؤشرات",
   "مشروع اجتماع المراجعة"
  ]
 },
 "GD": {
  "title": "أساسيات التصميم",
  "overview": "أنشئ ملصقاً عربياً لفعالية قراءة ثم حوّله إلى نسخة هاتفية قابلة للقراءة والاختبار.",
  "units": [
   "الموجز قبل فتح أداة التصميم",
   "ترتيب النظر والتسلسل البصري",
   "الشبكة والمحاذاة العربية",
   "اللون ووضوح الرسالة",
   "بناء صورة مساندة بالذكاء الاصطناعي",
   "مشروع ملصق بنسختين"
  ]
 },
 "MK": {
  "title": "أساسيات التسويق",
  "overview": "صمّم حملة لورشة تعليمية من فهم الجمهور وكتابة العرض إلى قياس التسجيلات وتحسينها.",
  "units": [
   "من تخاطب وما الذي يحتاجه؟",
   "كتابة عرض قابل للإثبات",
   "من الرسالة إلى صفحة التسجيل",
   "اختيار القناة وخطة المحتوى",
   "حساب التحويل والتكلفة",
   "مشروع اختبار رسالتين"
  ]
 }
}
;
function published(t){
 const list=availableCourses(t.id);
 const focus=syllabus[t.id];
 return list.map(name=>{
  const included=focus?.title===name;
  return `<article class="panel qy-public">${kicker('متاح للاشتراك')}<h2>${esc(name)}</h2><b>${coursePrice(t.id,name).toLocaleString('ar')} دولاراً</b>
    ${included?`<p>${esc(focus.overview)}</p><ol class="syllabus">${focus.units.map((title,i)=>`<li><b>${(i+1).toLocaleString('ar')}</b>${esc(title)}</li>`).join('')}</ol>
    <p>ست محاضرات قصيرة بعروض مكتوبة وملفات تطبيق. بعد كل محاضرة اختبار من ثلاثة أسئلة. اجتزها جميعاً للحصول على شهادتَي إتمام من الأكاديمية بالعربية والإنجليزية.</p>`:''}
    </article>`;
 }).join('');
}
export function detail(el,id){const t=byId(id);if(!t)return missing(el);
 el.innerHTML=`<section class="container page">${crumb(t.name,true)}<div class="feature"><div>${kicker('دليل المسارات')}<small class="latin" dir="ltr" lang="en">${t.en}</small><h1>${t.name}</h1><p>${t.desc}</p><p class="tag-line">${ic('book')} ${t.topics.length.toLocaleString("ar")} موضوعات · مسار مهني</p>${link('/#enroll?track='+t.id,'اختيار هذا المسار','primary','book')}</div>${cover(t)}</div>${published(t)}<h2 class="subhead">موضوعات المسار</h2><ol class="syllabus">${t.topics.map((s,i)=>`<li><b>${(i+1).toLocaleString('ar')}</b>${esc(s)}</li>`).join('')}</ol><p class="note"><a href="/#trial"><strong>جرّب درساً مجانياً</strong></a> وتجد المقررات المفتوحة في نموذج الاشتراك. تتاح نافذة الدورة في حسابك بعد اعتماد الإدارة.</p></section>`;
}
export function info(el,name){
 if(name==='about'){el.innerHTML=`<section class="container page">${crumb('عن الأكاديمية')}<div class="feature"><div>${kicker('عن الأكاديمية')}<h1>ثقتكم أمانة نحملها منذ عام 2000</h1><p>تقدّم أكاديمية <bdi>QY LERNEING</bdi> دورات مهنية باللغة العربية في الإدارة والتسويق والتصميم والذكاء الاصطناعي وتحليل البيانات والتجارة الإلكترونية. ابدأ من مهارة تحتاجها في عملك، مثل قراءة أرقام المبيعات أو تجهيز متجرك الإلكتروني.</p>${link('/#catalog','استكشف البرامج','primary','compass')}</div><img src="/assets/hero.webp" alt="متعلّمة في استوديو تصميم"></div></section><section class="container narrow section">
 <h2>ماذا تشمل الدورة؟</h2>
 <p>رسوم كل دورة ${tuitionLabel}. يمكنك <a class="inline" href="/#trial">تجربة درس مجانًا</a> قبل الاختيار. بعد توثيق هويتك، اختر المقرّر وراجع <a class="inline" href="/#pricing">الرسوم وطرق الدفع</a> وأرفق إيصالك. تفتح الدورة في حسابك بعد اعتماد الطلب.</p>
 <h2>من الدرس إلى التطبيق</h2>
 <p>تتقدّم بين الدروس بعد اجتياز اختبار كل درس. في المقرّرات التي يحدّد فيها المعلّم لقاءات مباشرة، تجد موعد اللقاء ورابطه في قاعة المقرّر، وتستطيع رفع تكاليفك ومتابعة حضورك من حسابك.</p>
 <h2>كيف توثّق إنجازك؟</h2>
 <p>بعد استيفاء متطلبات الدورة، يمكنك عرض شهادة الإتمام باسمك بالعربية والإنجليزية. ولأي استفسار، أرسل رسالة من <a class="inline" href="/#support">صفحة الدعم</a>.</p>
 <p>إذا رغبت في مشاركة الدورات مع الآخرين، فالانضمام إلى <a class="inline" href="/partner/">برنامج الشركاء</a> اختياري ويحتاج إلى تأكيد البريد وموافقة الإدارة بعد اعتماد سداد 100 دولار للدورة، ولا يؤثر في دراستك أو شهادتك.</p>
 </section><div class="start"><section class="container section"><h2>كيف تبدأ في QY؟</h2>${steps()}</section></div>`;return;}
 if(name==='help'){el.innerHTML=`<section class="container narrow page">${crumb('مركز المساعدة')}${kicker('دعم المتعلّم')}<h1>مركز المساعدة</h1><p class="intro">إجابات عن حسابك والتسجيل في الدورات وتفعيل حساب الشريك.</p>${faq()}<div class="actions spaced">${link('/#login','حساب الطالب')}${link('/#recover','استعادة كلمة المرور','outline')}</div></section>`;return;}
 if(name==='pricing'){el.innerHTML=`<section class="container narrow page">${crumb('رسوم الدورة')}<h1>رسوم الدورة</h1><div class="panel"><label class="field">منطقة الإقامة<select>${opts(countries.map(c=>c.slice(0,2)))}</select></label><h2 id="price"></h2><p>السعر الأساسي لكل دورة ${tuitionLabel}. القيمة المحلية استرشادية. اختر طريقة السداد في طلب الدورة.</p><h3>الدفع المباشر</h3><p>سدّد ١٠٠ دولار كاملة، ثم ارفع السند ليطابقه فريق القبول مع التحويل.</p><h3>التقسيط خلال ٤٥ يومًا</h3><p>ادفع ٣٠ دولارًا في البداية، منها ١٠ للدورة و٢٠ للتحقق من الضامن. يتبقى ٩٠ دولارًا تدفعها على أقساط لا تتجاوز ١٥ دولارًا للدفعة. إجمالي التكلفة ١٢٠ دولارًا.</p><p>تتطلب الخطة مستندات الضامن وموافقة الإدارة. يتوقف الوصول للدروس عند مرور ١٤ يومًا دون دفعة معتمدة أو انتهاء المدة وبقاء رصيد.</p><h3>طريقة التحويل</h3><p>داخل اليمن عبر الكريمي أو محفظة يمنية تدعم الاستلام بالرقم. تأكد من تطابق اسم المستفيد المعروض في حسابك قبل التحويل. من خارج اليمن تواصل مع الإدارة لتأكيد وسيلة التحويل المتاحة قبل السداد.</p><a class="btn primary" href="/#student">فتح بوابة الطالب</a></div></section>`;const s=el.querySelector('select');s.onchange=()=>el.querySelector('#price').textContent=localPrice(countries.find(c=>c[0]===s.value));s.onchange();return;}
 if(name==='opportunity'){el.innerHTML=`<section class="container page partner-page">${crumb('برنامج الشركاء')}${entranceHero()}<div class="net-entrance"><section class="net-panel"><h2>الانضمام للبرنامج</h2><p>بعد طلب الدورة، قدّم طلب الشراكة وأكّد بريدك. تنتظر الموافقة اعتماد سداد 100 دولار وقرار الإدارة. بعدها يمكنك تعيين كلمة مرور الشريك.</p><div class="actions">${link('/#register','التسجيل في دورة')}${link('/partner/','دخول الشركاء','outline')}</div></section>${planExplorer()}</div></section>`;wirePlan(el);el.querySelector('[data-jump="partner-login"]').onclick=()=>location.assign('/partner/');el.querySelector('[data-jump="level-plan"]').onclick=()=>el.querySelector('#level-plan').focus();return;}
 el.innerHTML=`<section class="container narrow page">${crumb('الخصوصية')}<h1>خصوصية حسابك</h1><div class="panel prose"><h2>بيانات العضوية</h2><p>تُستخدم بيانات التسجيل لإصدار العضوية والتواصل معك بشأن طلب الاشتراك.</p><h2>الوثائق والسندات</h2><p>تحفظ صور الهوية وسند التحويل في مساحة خاصة. يستطيع الطالب والإدارة المخوّلة الوصول إلى وثائق الطلب.</p><h2>بيانات الفاتورة</h2><p>نسجل تاريخ الميلاد والبلد وبيانات التحويل لإصدار فاتورة الاشتراك. تُخفى التفاصيل الحساسة عند الفتح ويمكنك أنت والإدارة المخوّلة إظهارها. احفظ النسخة المطبوعة في مكان آمن.</p><h2>التدريس والتكاليف</h2><p>يسجّل النظام يوم نشاط الطالب وحضوره على المنصة أثناء المحاضرة ووقت ضغط رابط الاجتماع. يمكن لمدرّسي المقرر والإدارة الاطلاع على التسليمات. تُعرض رسائل الدعم للإدارة وصاحب المحادثة فقط.</p><h2>إشعارات الإدارة</h2><p>عند موافقتك، يرسل النظام نسخة من شهادة الثانوية أو السيرة الذاتية وشهادات التدريس مع رقم عضويتك إلى إدارة الأكاديمية عبر بوت تيليجرام. تبقى صور الهوية والصورة الشخصية وسند التحويل في التخزين الخاص ولا تُرسل عبر البوت.</p><h2>جلسة الدخول</h2><p>يحفظ المتصفح جلسة الدخول في التبويب. استخدم تسجيل الخروج عند استعمال جهاز مشترك.</p></div></section>`;
}
export function missing(el){el.innerHTML=`<section class="container narrow section"><h1>الصفحة غير موجودة</h1>${link('/#home','العودة للرئيسية')}</section>`;}
