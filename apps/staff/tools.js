const examples={
 fees:'كم السعر الرسوم رسوم الدورة بكم الكورس اشتي اعرف تكلفة الاشتراك كم ادفع كم الأسعار',
 pay:'كيف احول رسوم الحوالة الدفع المحفظة محفظة الكريمي موني جرام ويسترن يونيون السداد طرق الدفع الإيصال',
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
const localPayment='داخل اليمن اختر الكريمي أو محفظة يمنية تدعم التحويل للرقم المعروض في حسابك. طابق اسم المستفيد، ثم ارفع السند وانتظر اعتماد الدفع. من خارج اليمن تواصل مع الإدارة لتأكيد وسيلة التحويل قبل السداد.';
export function officialAnswer(input){
 const ask=normalize(input);
 if(/عموله|عمولات|الارباح|اربح|ربح من|سحب ارباح/.test(ask))return 'عمولات الشبكة متوقفة. اعتماد سند الدورة يُسجّل الرسوم التعليمية فقط، ولا يضيف رصيدًا للداعي أو لمحفظة الشريك.';
 if(/(?:اجرب|تجربه|جرب|مجاني|بدون تسجيل|قبل ما اسجل)/.test(ask)&&!/الدفع|حواله|تقسيط|شهاد|رسوم|محفظه|اشتراك/.test(ask))return 'تقدر تجرّب الدرس المجاني قبل التسجيل. افتح «عيّنات مجانية» من الموقع، بدون حساب أو رفع وثائق.';
 if(/شهاد/.test(ask)&&/اعتماد|معتمد|حكوم|اعتراف|معترف/.test(ask))return 'هذه شهادة إتمام تصدرها أكاديمية QY. لا أقدر أؤكد اعتراف جهة حكومية أو جهة عمل. لو يهمك الاعتراف عند جهة معيّنة، تحقّق منها مباشرة قبل الدفع.';
 const installments=/(?:تقسيط|اقساط|الضامن|الضمين|اقسط|قسط|دفعات)/.test(ask);
 if(/خارج اليمن|السعودي|الامارات|سلطنه عمان|الكويت|قطر|البحرين|مصر|الاردن|العراق|المغرب|الجزائر|تونس|اوروبا|امريكا/.test(ask)&&(installments||/(?:سداد|اسدد|ادفع|احول|تحويل|دفع|حواله|محفظه|الكريمي|رسوم)/.test(ask)))return 'تعليمات السداد المتاحة حاليًا لداخل اليمن. لو أنت خارج اليمن، لا تحوّل قبل ما تؤكد الإدارة وسيلة الدفع المتاحة لك'+(installments?' وإمكانية التقسيط.':'.');
 if(installments&&/تدريس|مدرس|معلم|مدرب/.test(ask))return 'التقسيط مخصص للدورات. اشتراك التدريس ٥٠ دولارًا يُسدّد كاملًا.';
 if(installments)return 'إجمالي التقسيط ١٢٠ دولارًا. ادفع ٣٠ مقدّمًا (١٠ للدورة و٢٠ للتحقق) و٩٠ متبقية من رسوم الدورة. المتبقي خلال ٤٥ يومًا، بحد أقصى ١٥ للدفعة. أرفق هويتك وإفادة الضامن وهويته وموقع نشاطه في حساب الطالب وانتظر اعتماد الإدارة. إذا مرّ ١٤ يومًا بلا اعتماد دفعة جديدة مع بقاء رصيد، تتوقف الدراسة حتى السداد واعتماد الإدارة.';
 if(/تدريس|مدرس|معلم|مدرب/.test(ask)&&/رسوم|اشتراك|كم ادفع|التكلفه/.test(ask))return 'اشتراك التدريس ٥٠ دولارًا، يُسدّد كاملًا من بوابة التدريس. ارفع السند وانتظر اعتماد الإدارة.';
 if(/كيف ادفع|طرق الدفع|المحفظه|محفظه|الكريمي|رقم التحويل|رقم الحساب|احول الرسوم|اسم المستفيد|رقم المستفيد|لمن احول|وين احول/.test(ask))return localPayment;
 if(/دفع مباشر|الدفع المباشر|سعر الدوره|بكم الكورس|كم رسوم الدوره|كم ادفع للدوره/.test(ask))return 'سعر الدورة ١٠٠ دولار بالدفع المباشر. عند التقسيط تدفع ٣٠ الآن ثم ٩٠ خلال ٤٥ يومًا، بإجمالي ١٢٠ دولارًا يشمل التحقق. اختر طريقة السداد من طلب الدورة.';
 return '';
}
function guide(input,catalog){
 const names=catalog?.map(x=>x[0]).join('، ');
 const reply={
  welcome:'أهلًا بك في أكاديمية QY. اسألني عن التخصصات أو التسجيل أو طرق الدفع.',
  courses:names?'الدورات المنشورة حاليًا هي '+names+'.':'يمكنك تصفح المسارات من دليل الدورات.',
  fees:catalog?.length?catalog.map(([n,p])=>n+' · '+p+' دولار').join('\n'):'تظهر الرسوم في صفحة كل دورة.',
  pay:localPayment,
  signup:'افتح إنشاء الحساب، وأدخل بياناتك وشهادة الثانوية ورقم الداعي إن وجد. وثّق هويتك، واختر الدورة ثم أرفق الإيصال وانتظر اعتماد الإدارة.',
  signin:'استخدم بريد حسابك التعليمي للدخول. عند نسيان كلمة المرور افتح الاستعادة. تحقّق من البريد غير المرغوب واستخدم أحدث رمز، ولا تشاركه هنا.',
  partner:'ادخل رقم عضوية الداعي عند التسجيل. التسكين تلقائي من اليمين ثم اليسار ثم أقرب مقعد متاح. قدّم طلب الشراكة من حساب الطالب وأكّد بريدك. تتطلب الدعوة اعتماد سداد 100 دولار للدورة وموافقة الإدارة وتفعيل دخول الشريك. عمولات الشبكة غير مفعّلة.',
  certificate:'اجتز اختبارات المحاضرات بالترتيب. تظهر شهادتا الإتمام بالعربية والإنجليزية عند اكتمال المتطلبات واعتماد الاسم.',
  fault:'صف المشكلة واسم الصفحة بدون بيانات شخصية، ثم اضغط «إحالة لمودّة» لتسجيلها في صندوق الفريق.'
 };
 return officialAnswer(input)||reply[classify(input)]||'لم أجد إجابة دقيقة في دليل الأكاديمية. يمكنك إحالة السؤال أو التواصل مع الإدارة.';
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
