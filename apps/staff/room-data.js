export function phase(room,now){
 if(room.cancelled)return 'cancelled';
 if(room.closed||now>=Date.parse(room.ends))return 'closed';
 return now<Date.parse(room.starts)?'scheduled':'live';
}
export function adenInput(time){
 return new Date(time+3*3600000).toISOString().slice(0,16);
}
export function toUtc(value){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))throw Error('أدخل موعدًا صالحًا');
 return new Date(value+':00+03:00').toISOString();
}
export function briefing(role,data,question){
 const h=data.health;
 const total=h.performance.reduce((n,p)=>n+Number(p.hits),0);
 const faults=h.performance.reduce((n,p)=>n+Number(p.errors),0);
 const average=total?Math.round(h.performance.reduce((n,p)=>n+Number(p.avgMs)*Number(p.hits),0)/total):null;
 const risk=h.unprotected+h.publicBuckets+h.fileAlerts;
 const details={
  dev:total?'سجّلنا اليوم '+total+' قياسًا بمتوسط '+average+' مللي ثانية، وعدد الأخطاء '+faults+'. '+(faults?'أقترح مراجعة الصفحات التي سجّلت أخطاء.':'أقترح متابعة سرعة الصفحات الأكثر زيارة.'):'لا تتوفر قياسات أداء اليوم. أقترح فتح تقرير الأداء من لوحة الفريق.',
  guard:'الجداول غير المحمية بسياسات الصفوف '+h.unprotected+'، وحاويات المستندات العامة المفحوصة '+h.publicBuckets+'، وتنبيهات امتدادات الملفات '+h.fileAlerts+'. '+(risk?'أقترح مراجعة هذه المؤشرات أولًا.':'الفحص محدود بهذه المؤشرات ولا يثبت الحماية الشاملة.'),
  host:'طلبات الدورات قيد المراجعة '+data.pending+'، والمعتمدة '+data.approved+'. '+(data.routes?'مسارات الدفع المفعّلة '+data.routes+'.':'لا توجد تعليمات تحويل مفعّلة. يلزم التحقق من بيانات الاستلام قبل توجيه الطلاب.'),
  coach:'الدورات المنشورة '+data.courses+'، والمحاضرات المسجلة '+h.lessons+'، وسجلات الشهادات '+data.awards+'. '+(data.awards?'أقترح مراجعة تجربة الخريجين.':'أقترح اختبار مسار طالب من أول درس إلى إصدار الشهادتين.')
 };
 const q=question.replace(/[ً-ْـ]/g,'').trim();
 if(/العمل|الشغل|يومكم|اشتغلت|أنجزت|انجزت|شغلك|تشوفو|الدوام/.test(q)){
  return {
   dev:total?'من '+total+' قياس اليوم، متوسط وقت التحميل '+average+' مللي ثانية. '+(faults?'عندنا '+faults+' أخطاء تستحق المراجعة.':'ما ظهر خطأ في هذه القياسات.'):'ما عندي قياسات لليوم حتى الآن.',
   host:(data.pending?'باقي عندنا '+data.pending+' من طلبات الدورات بانتظار المراجعة.':'ما عندنا طلبات دورات معلّقة حاليًا.')+(data.routes?'':' نحتاج نراجع تعليمات الدفع قبل توجيه أي طالب.'),
   coach:'عندنا '+h.lessons+' محاضرة مسجّلة في المنصة و'+data.courses+' دورات منشورة. '+(data.awards?'عدد سجلات الشهادات '+data.awards+'.':'ما صدرت شهادات حتى الآن.'),
   guard:risk?'أولويتي مراجعة التنبيهات وإعدادات الوصول. '+details.guard:'ما ظهر تنبيه في مؤشرات الجداول والتخزين والملفات المتاحة لي.'
  }[role];
 }
 if(/^(مرحب|هلا|سلام|السلام|كيفك|كيف حال|اهلا|أهلا|صباح|مساء|شلون)/.test(q)&&q.length<35&&!/دور|حدث|دفع|تقري|سجل|أداء|مشكل/.test(q))
  return {dev:'هلا بك، جاهزة نراجع الموقع مع بعض.',host:'يا مرحبا، كيف حالك أنت؟',coach:'أهلًا وسهلًا، معك. من وين نبدأ؟',guard:'حيّاك، أنا معكم. تفضّل.'}[role];
 if(/مهام|بلاغات|تنبيه/.test(question))return 'على مستوى الفريق، البنود المفتوحة '+data.open+'، ومنها '+data.incidents+' تنبيهات جديدة أو قيد العمل. '+details[role];
 if(/تقرير|حالة|وضع|موجز|ملخص|مؤشر|أداء|سرع|حماي|أمن|طلب|دور|شهاد|محاضر|دفع|تحويل|طلاب|تسجيل|تقني|تدريب|تحديث/.test(question))return details[role];
 return 'لا أستطيع الإجابة بدقة من السجل المحلي. فعّل «حوار ذكي» أو أعد المحاولة عند توفر الخدمة.';
}
