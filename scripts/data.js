export const tracks=[
 {id:'AI',name:'الذكاء الاصطناعي',en:'Artificial Intelligence',icon:'cpu',img:'ai',desc:'من صياغة الأوامر إلى بناء أدوات ذكية تختصر العمل اليومي.',topics:['مدخل الذكاء الاصطناعي','هندسة الأوامر','الذكاء التوليدي','Python','تطوير المواقع','الأتمتة','تحليل البيانات','مشروع تطبيقي']},
 {id:'GD',name:'التصميم والإبداع',en:'Creative Design',icon:'pen',img:'design',desc:'استكشف اللون والخط والهوية البصرية، وطوّر أسلوبك في التصميم.',topics:['أساسيات التصميم','الألوان والخطوط','Photoshop','Illustrator','الهوية البصرية','UI/UX','الموشن جرافيك','معرض الأعمال']},
 {id:'MK',name:'التسويق والمبيعات',en:'Marketing & Sales',icon:'megaphone',img:'marketing',desc:'تعرّف إلى جمهورك وابنِ رسالة تسويقية تخاطب احتياجاته.',topics:['أساسيات التسويق','سلوك المستهلك','التسويق الرقمي','التفاوض','البيع المباشر','صناعة المحتوى','العلامات التجارية','مشروع التسويق']},
 {id:'BA',name:'إدارة الأعمال',en:'Business Management',icon:'bag',img:'business',desc:'تعلّم كيف تقود فريقاً وتخطّط لمشروع وتتخذ قرارات مدروسة.',topics:['مبادئ الإدارة','الاقتصاد','المحاسبة','الموارد البشرية','القيادة','إدارة المشاريع','ريادة الأعمال','مشروع التخرج']}
];
export const byId=id=>tracks.find(t=>t.id===id);
export const countries=[['YE-N','اليمن – الشمال','YER',500],['YE-S','اليمن – الجنوب','YER',1500],['SA','السعودية','SAR',3.75],['AE','الإمارات','AED',3.6725],['US','الولايات المتحدة','USD',1],['OTHER','دولة أخرى','USD',1]];
export const localPrice=(r,usd=50)=>(r[3]*usd).toLocaleString('ar')+' '+r[2];
export const nationalities=['يمني','سعودي','إماراتي','مصري','عماني','كويتي','قطري','بحريني','أردني','سوداني','عراقي','سوري','أخرى'];
export const statusText=s=>({pending:'قيد المراجعة',approved:'معتمد',rejected:'مرفوض'}[s]||'لم يُقدَّم');
export const codeOf=n=>'QY-'+String(n).padStart(6,'0');
export const digits=s=>String(s||'').trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
export const simplify=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').trim();
export function findTracks(q){const words=simplify(q).split(/\s+/).filter(Boolean);return tracks.filter(t=>{const all=simplify([t.name,t.en,...t.topics].join(' '));return words.every(w=>all.includes(w));});}
export const faqs=[
 ['عندي حساب سابق في QY، كيف أدخل؟','استخدم بريدك الإلكتروني وكلمة المرور المعتادين. ستجد رقم عضويتك وطلب دورتك بالحالة المسجّلة لدى الإدارة.'],
 ['متى أقدر أدخل إلى دورتي؟','تابع حالة اشتراكك من بوابة الطالب. يظهر زر الدخول إلى الدورة بعد مراجعة الإدارة للطلب واعتماده.'],
 ['ما الوثائق المطلوبة؟','ترفع صورة الهوية وصورة شخصية بجانبها، ثم سند الاشتراك عند اختيار الدورة. تُقبل صور JPG بحد أقصى ٥ ميغابايت لكل صورة.'],
 ['أين أجد بوابة الشركاء؟','افتح دورتك المعتمدة واختر بوابة الشركاء. فعّل العضوية مرة واحدة ببريد الطالب، وبعدها سجّل الدخول برقم عضويتك وكلمة مرور الشريك.'],
 ['ما تكلفة الدورة؟','السعر الأساسي للدورة ٥٠ دولاراً. يعرض نموذج الاشتراك القيمة المرجعية حسب منطقة الإقامة. احصل على بيانات التحويل الرسمية من الإدارة.']
];

const prices=new Map();
const originalTopics=new Map(tracks.map(t=>[t.id,[...t.topics]]));
export const coursePrice=(specialty,title)=>prices.get(specialty+':'+title)??50;
export async function syncCatalog(rest){
 const list=await rest('rpc/qy_published_catalog',undefined,'POST',{});
 if(!Array.isArray(list))throw Error('تعذر تحميل الدليل.');
 prices.clear();
 for(const track of tracks)track.topics=[...originalTopics.get(track.id)];
 for(const row of list){
  const track=byId(row.specialty);
  if(!track||!row.title)continue;
  if(!track.topics.includes(row.title))track.topics.push(row.title);
  prices.set(row.specialty+':'+row.title,Number(row.price_usd));
 }
}

export const availableCourses=id=>byId(id).topics.filter(name=>prices.has(id+':'+name));
