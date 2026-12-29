const examples={
 fees:'كم السعر الرسوم رسوم الدورة بكم الكورس اشتي اعرف تكلفة الاشتراك كم ادفع كم الأسعار',
 pay:'كيف احول رسوم الحوالة الدفع الكريمي موني جرام ويسترن يونيون السداد طرق الدفع الإيصال',
 signup:'اشتي اسجل تسجيل حساب جديد كيفية التسجيل وثائق الهوية نموذج التسجيل اشتراك انشاء حساب',
 signin:'نسيت كلمة السر المرور استعادة تسجيل دخول رمز البريد ايميل ما وصل الرمز',
 partner:'الشراكة اريد شريك برنامج الشركاء دعوة عضوية احالة الداعي اليمين يسار أرباح عمولات',
 courses:'ايش الكورسات المتاحة الدورات التخصصات المسارات التدريبية ذكاء تسويق تصميم تحليل تجارة إدارة',
 certificate:'متى احصل على الشهادة شهادات عربية انجليزية اختبار اجتياز',
 fault:'مشكلة عطل لا تفتح ما يشتغل بطيء خطأ الدعم المساعدة بلاغ',
 welcome:'اهلا السلام عليكم مرحبا هلا كيفك صباح الخير'
};
const normalize=x=>String(x).toLowerCase().replace(/[أآإ]/g,'ا').replace(/ة/g,'ه').replace(/[ً-ْـ]/g,'').replace(/[^\p{L}\p{N} ]/gu,' ').trim();
function grams(input){
 const set=new Set();
 for(const word of normalize(input).split(/\s+/)){
  if(word.length<2)continue;
  set.add(word);for(let i=0;i<=word.length-3;i++)set.add(word.slice(i,i+3));
 }return set;
}
const index=Object.entries(examples).map(([intent,line])=>[intent,grams(line)]);
function classify(text){
 const sample=grams(text);let best=0,result='';
 for(const [intent,set] of index){
  let overlap=0;for(const g of sample)if(set.has(g))overlap++;
  const score=overlap/Math.sqrt(set.size*Math.max(1,sample.size));
  if(score>best&&overlap>=Math.min(sample.size,2)){best=score;result=intent;}
 }
 return best>=0.12?result:'';
}
function guide(input,catalog){
 const names=catalog?.map(x=>x[0]).join('، ');
 const reply={
  welcome:'أهلًا بك في أكاديمية QY. اسألني عن التخصصات أو التسجيل أو طرق الدفع.',
  courses:names?'الدورات المنشورة حاليًا هي '+names+'.':'يمكنك تصفح المسارات من دليل الدورات.',
  fees:catalog?.length?catalog.map(([n,p])=>n+' · '+p+' دولار').join('\n'):'تظهر الرسوم في صفحة كل دورة.',
  pay:'لا تحوّل أي مبلغ قبل تأكيد طريقة التحصيل التجارية المتاحة من بلدك وظهور تعليمات المستفيد الرسمية في حسابك. إذا لم تظهر التعليمات، انتظر مراجعة الإدارة.',
  signup:'افتح إنشاء الحساب، وأدخل بياناتك وشهادة الثانوية ورقم الداعي إن وجد. وثّق هويتك، واختر الدورة ثم أرفق الإيصال وانتظر اعتماد الإدارة.',
  signin:'استخدم بريد حسابك التعليمي للدخول. عند نسيان كلمة المرور افتح الاستعادة. تحقّق من البريد غير المرغوب واستخدم أحدث رمز، ولا تشاركه هنا.',
  partner:'ادخل رقم عضوية الداعي عند التسجيل. التسكين تلقائي من اليمين ثم اليسار ثم أقرب مقعد متاح. تفعيل الشراكة يتطلب اعتماد دفع 100 دولار للدورة. لا أرباح على التسجيل وحده.',
  certificate:'اجتز اختبارات المحاضرات بالترتيب. تظهر شهادتا الإتمام بالعربية والإنجليزية عند اكتمال المتطلبات واعتماد الاسم.',
  fault:'صف المشكلة واسم الصفحة بدون بيانات شخصية، ثم اضغط «إحالة للمبرمج» لتسجيلها في صندوق الفريق.'
 };
 const text=normalize(input);
 const isFault=/(مشكله|عطل|لا تفتح|ما تفتح|ما يشتغل|ما اشتغل|تعذر|خطا|ما يفتح)/.test(text);
 const isCertificate=/(شهاد|اعتماد)/.test(text);
 if(isCertificate&&/(حكومي|وزار|رسمي|معترف|معتمده|اعتماد دولي|معتمده دوليا)/.test(text))return 'تصدر الأكاديمية شهادتي إتمام للدورة بالعربية والإنجليزية. لا يوجد لدي دليل يثبت اعتمادًا حكوميًا أو اعترافًا خارجيًا بهما، فلا أعدك بذلك.';
 const isTrial=/(اجرب|تجربه|تجريب|عينه)/.test(text)||(/(درس|محاضره|تمرين)/.test(text)&&/مجاني/.test(text));
 if(isTrial&&!isFault)return 'تقدر تجرّب تمرينًا مجانيًا في الإدارة أو الذكاء الاصطناعي وتحمل ورقة التطبيق بدون حساب أو دفع. افتح رابط «تجربة مجانية» في الروابط السريعة.';
 return reply[classify(input)]||'لم أجد إجابة دقيقة في دليل الأكاديمية. يمكنك إحالة السؤال أو التواصل مع الإدارة.';
}
function lessonText(lesson){
 const raw=lesson?.content||'';
 try{
  const strings=[];
  function visit(x){if(typeof x==='string')strings.push(x);else if(x&&typeof x==='object')Object.values(x).forEach(visit);}
  visit(JSON.parse(raw));return strings.join('\n').slice(0,1250);
 }catch{return raw.replace(/"[a-z_]+":|[{}"[\]]/gi,' ').slice(0,1100);}
}
function exercise(lesson){
 const passage=lessonText(lesson),sentence=passage.split(/[.،؛\n]/).find(s=>s.trim().length>24);
 if(!sentence)return null;
 const words=sentence.match(/[ء-ي]{4,}/g)||[],answer=words.sort((a,b)=>b.length-a.length)[0];
 return answer?{question:'أكمل من الدرس بكلمة واحدة\n'+sentence.trim().replace(answer,' … '),answer:normalize(answer),original:answer}:null;
}
export {classify,guide,exercise,normalize,lessonText};
