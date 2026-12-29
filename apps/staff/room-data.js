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
 if(/مهام|بلاغات|تنبيه/.test(question))return 'على مستوى الفريق، البنود المفتوحة '+data.open+'، ومنها '+data.incidents+' تنبيهات جديدة أو قيد العمل. '+details[role];
 if(/تقرير|حالة|وضع|موجز|ملخص|مؤشر|أداء|سرع|حماي|أمن|طلب|دور|شهاد|محاضر|دفع|تحويل|طلاب|تسجيل|تقني|تدريب|تحديث/.test(question))return details[role];
 return 'لا أستطيع الإجابة بدقة عن هذا السؤال من بيانات المنصة وحدها. '+details[role];
}
