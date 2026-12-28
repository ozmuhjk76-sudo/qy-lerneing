const words={
'الاسم بالعربية':'Arabic name','الاسم بالإنجليزية':'English name','رقم الهاتف الدولي':'International phone','رمز التحقق من البريد':'Email verification code','تتطلب الشراكة اعتماد دفع 100 دولار للدورة. لا تُمنح عمولة للتسجيل أو الشراء الشخصي. يعتمد الاستحقاق على مبيعات تعليمية موثّقة وصافي الإيراد، وتُعكس النقاط عند الاسترداد.':'An approved USD 100 course payment is required. Sign-ups and personal purchases earn nothing. Rewards depend on verified external sales and net revenue. Refunds reverse points.',
'التسجيل في برنامج الشركاء':'Partner registration','أنشئ عضوية QY أولاً ثم فعّل كلمة مرور الشريك برمز البريد. لا يلزم شراء دورة.':'Create a free QY account, then verify your email and set a separate partner password. No purchase required.',
'الجنسية':'Nationality','منطقة الإقامة':'Residence','اختر الجنسية':'Choose nationality','اختر المنطقة':'Choose region','رقم عضوية الداعي (اختياري)':'Referrer ID (optional)','رقم عضوية الداعي':'Referrer ID','التسجيل كطالب':'Student registration','البريد الإلكتروني':'Email','اكتب بريدك كاملاً، مثل name@example.com':'Enter a full email address, e.g. name@example.com','كلمة المرور':'Password','تأكيد كلمة المرور':'Repeat password','أوافق على حفظ بيانات العضوية وفق':'I agree to storage of membership data under the','سياسة الخصوصية':'Privacy policy','استخدم ٨ أحرف على الأقل.':'Use 8 or more characters.','إنشاء الحساب':'Create account','عندك عضوية؟':'Already a member?','تسجيل الدخول':'Sign in',
'مكتب الشركاء':'Partner office','برنامج شركاء أكاديمية QY':'QY Academy partners','تابع المبيعات التعليمية في فرعيك، وراجع نقاطك ومحفظتك من مكان واحد.':'Track course sales on both legs, points and wallet activity.','طريقة احتساب العمولة':'How matching works','دخول الشركاء':'Partner sign-in','استخدم رقم عضويتك وكلمة مرور الشريك.':'Use your member ID and partner password.','رقم العضوية':'Member ID','كلمة مرور الشريك':'Partner password','دخول مكتب الشريك':'Sign in','يتطلب التفعيل اعتماد دفع 100 دولار للدورة.':'Activation requires an approved USD 100 course payment.','التسجيل في دورة':'Enroll in a course','تفعيل حساب الشريك لأول مرة':'First-time activation','بريد عضوية QY':'QY account email','استخدم بريد حسابك التعليمي، مثل name@example.com':'Use your account email, e.g. name@example.com','إرسال رمز التفعيل':'Send verification code','كلمة مرور الشريك الجديدة':'New partner password','من ١٠ إلى ٧٢ حرفاً.':'Use 10–72 characters.','تفعيل العضوية':'Activate membership','العودة إلى بوابة الطالب':'Student portal','كيف تُحتسب العمولة؟':'How matching works','مثال حسابي للتوضيح فقط، خاضع لتغطية ميزانية المبيعات.':'Illustration only. Subject to the available sales budget.','اختر مستوى لترى عدد مشتريات الدورات المعتمدة اللازمة في كل فرع، وإجمالي العمولة حتى ذلك المستوى.':'Select a stage to see qualifying sales on each leg and cumulative commission.','المستوى ١':'Stage 1','المستوى ٢':'Stage 2','إجمالي العمولة في هذا المثال':'Example total','الفرع الأيمن':'Right leg','الفرع الأيسر':'Left leg','ريال يمني':'YER',
'محفظتي':'Wallet','تقديم طلب سحب':'Request withdrawal','المبلغ بالريال اليمني':'Amount in YER','اسم المستفيد كما في الهوية':'Beneficiary legal name','بلد الاستلام':'Receiving country','البنك أو شركة الحوالة':'Bank or transfer company','يُحجز المبلغ إلى حين مراجعة الإدارة. تواصل مع الإدارة لتأكيد بيانات الاستلام.':'Funds are reserved pending review. Confirm receiving details with administration.','إرسال الطلب':'Submit request','المتاح للسحب':'Available','محجوز للطلبات':'Reserved','تم تحويله':'Paid','ر.ي':'YER','طلبات السحب':'Withdrawals','لا توجد سجلات هنا بعد.':'No records yet.','التالي':'Next','السابق':'Previous','الطلاب':'Students','الشركاء':'Partners','سجل الإدارة':'Audit log','اعتماد الطلب':'Approve','رفض الطلب':'Reject','توثيق تحويل منفّذ':'Record transfer','قيد المراجعة':'Pending','معتمد بانتظار التحويل':'Approved','تم توثيق التحويل':'Paid','مرفوض':'Rejected'
};
function translate(root){
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walk.nextNode()){
  const n=walk.currentNode,v=n.nodeValue.trim();
  if(Object.hasOwn(words,v))n.nodeValue=n.nodeValue.replace(v,words[v]);
 }
}
function localize(el){
 let en=false;try{en=localStorage.getItem('qy-locale')==='en';}catch{}
 const box=el.querySelector('.container')||el;
 box.dir=en?'ltr':'rtl';box.lang=en?'en':'ar';
 if(en)translate(box);
 const button=document.createElement('button');
 button.className='btn outline small';button.textContent=en?'العربية':'English';
 button.onclick=()=>{try{localStorage.setItem('qy-locale',en?'ar':'en');}catch{}window.dispatchEvent(new Event('qy-render'));};box.prepend(button);
}
export {localize,translate};
