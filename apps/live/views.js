import {api,attachment,uploadCampus,doc,frame,fill,fmt,area,select,submit,inputTime,when} from '../campus/models.js';
import {esc,ic,field,bind,link,msg} from '../../scripts/ui.js';
const kinds={hand:'بخط اليد',word:'مستند Word',excel:'جدول Excel',practice:'تطبيق عملي',material:'مادة تعليمية'};
const slot=(key,label,value)=>field(label,key,'datetime-local',`required value="${esc(value)}"`);
const state=(s,now)=>new Date(s.ends)<=now?'done':new Date(s.starts)<=now?'active':'future';
function lesson(s,now,staff){
 const st=state(s,now),active=st==='active',att=s.attendance;
 const seen=att.filter(a=>a.seen).length;
 return `<article class="panel meeting ${st}"><div class="row"><span class="camp-tag">${esc(s.provider)}</span><strong>${active?'مباشر الآن':st==='done'?'انتهت':'قادمة'}</strong></div>
 <h3>${esc(s.title)}</h3><p>${fmt(s.starts)} — ${fmt(s.ends)}</p>
 <div class="actions">${active?`<button class="btn primary" data-join="${s.id}">الانضمام إلى المحاضرة ${ic('chev',16)}</button>`:''}
 ${staff&&s.owner&&st!=='done'?`${active?'':`<button class="btn outline" data-edit="${s.id}">تعديل الموعد أو الرابط</button>`}<button class="btn outline" data-cancel="${s.id}">إلغاء المحاضرة</button>`:''}</div>
 ${st==='future'?'':`<details ${staff?'':'open'}><summary>${staff?'سجل الحضور · '+seen+' من '+att.length:'حضوري'}</summary>${att.map(a=>`<div class="camp-entry">${staff?`<b>${esc(a.name)}</b>`:''}<span>${a.seen?'حاضر على المنصة · '+fmt(a.seen):st==='done'?'غائب':'لم يسجّل حضوراً بعد'}</span><small>${a.clicked?'ضغط رابط الاجتماع · '+fmt(a.clicked):'لم يضغط رابط الاجتماع'}${a.active_day?' · نشط في يوم المحاضرة':''}</small></div>`).join('')||'<p>لا يوجد سجل مطلوب لهذا الموعد.</p>'}</details>`}</article>`;
}
function assignment(t,now,staff){
 const expired=new Date(t.due)<=now;
 const work=t.work.map(w=>`<section class="camp-entry">
 <strong>${staff?esc(w.name):'تم التسليم'}</strong><small>${fmt(w.submitted)}</small><p>${esc(w.body)}</p>${doc(w.attachment,'ملف التسليم')}
 ${w.score!=null?`<b>النتيجة ${w.score} من ١٠٠</b><p>${esc(w.feedback)}</p>`:''}
 ${staff?`<form class="stack" data-action="grade" data-id="${t.id}" data-person="${w.student}">${field('الدرجة من ١٠٠','score','number',`required min="0" max="100" value="${w.score??''}"`)}${area('ملاحظات للطالب',false,1200)}${submit('حفظ التقييم')}</form>`:''}</section>`).join('');
 const allow=!expired&&t.work[0]?.score==null;
 return `<article class="panel"><span class="camp-tag">${kinds[t.kind]}</span><h3>${esc(t.title)}</h3><p class="camp-text">${esc(t.body)}</p>${doc(t.attachment)}
 ${t.due?`<p>${expired?'انتهى التسليم':'آخر موعد'} · ${fmt(t.due)}</p>
 <details ${staff?'':'open'}><summary>${staff?'التسليمات · '+t.work.length:'إجابتي'}</summary>${work||(!allow||staff?'<p>لم يُسجّل تسليم.</p>':'')}
 ${!staff&&allow?`<form class="stack" data-action="submit" data-id="${t.id}">${area(t.kind==='practice'?'صف التطبيق أو ارفع ملفاً':'ملاحظات اختيارية',false,4500)}${attachment(t.kind!=='practice')}${submit(work?'تحديث التسليم':'تسليم التكليف')}</form>`:''}</details>`:''}</article>`;
}
function editor(now){
 const start=new Date(+now+3600000);
 return `<section class="camp-split editor"><details class="panel" id="meeting-editor"><summary>إضافة محاضرة مباشرة</summary>
 <form class="stack" data-action="session">${field('موضوع المحاضرة','title','text','minlength="2" maxlength="150" required')}${field('رابط Zoom أو Google Meet','url','url','required dir="ltr" placeholder="https://meet.google.com/abc-defg-hij"')}
 ${slot('start','بداية المحاضرة بتوقيت عدن',inputTime(start))}${slot('end','نهاية المحاضرة بتوقيت عدن',inputTime(+start+3600000))}${submit('حفظ المحاضرة')}</form></details>
 <details class="panel"><summary>إضافة تكليف أو مادة</summary><form class="stack" data-action="task">
 ${select('kind','نوع النشاط',Object.entries(kinds))}${field('العنوان','title','text','required minlength="2" maxlength="150"')}${area('الشرح أو المطلوب',true,4500)}${attachment()}${slot('due','آخر موعد بتوقيت عدن',inputTime(+now+86400000))}${submit('نشر للمقرر')}</form></details></section>`;
}
async function room(el,context,course){
 const role=context==='admin'?'admin':'student',back=role==='admin'?'/admin/#campus':'/#faculty';
 if(context==='student'){const c=await api('mycourse');if(!c){fill(el,frame('قاعة المحاضرات','تُفتح هذه القاعة بعد اعتماد اشتراكك في المقرر.',''),role);return;}course=c.id;}
 const opts={course,mode:context};
 const call=(op,d={})=>api(op,{...d,...opts},role);
 const r=await call('room'),now=new Date(r.now);
 if(!el.isConnected)return;
 const refresh=()=>room(el,context,course);
 const sessions=[...r.sessions].sort((a,b)=>['active','future','done'].indexOf(state(a,now))-['active','future','done'].indexOf(state(b,now))||(state(a,now)==='done'?-1:1)*(Date.parse(a.starts)-Date.parse(b.starts)));
 fill(el,frame(r.title,'المواعيد بتوقيت عدن. الحضور يعني استخدام المنصة أثناء الموعد. ضغط الرابط لا يثبت مدة البقاء في الاجتماع.',
 `${r.staff?link(back,'العودة للمقررات','outline')+editor(now):`<div class="actions">${link('/#classroom','الدروس المسجلة','outline')}${link('/#support','تواصل مع الإدارة','outline')}</div><details class="panel"><summary>أيام نشاطي على المنصة · ${r.days.length}</summary>${r.days.map(d=>`<bdi class="camp-tag">${esc(d)}</bdi>`).join(' ')}</details>`}
 <div class="camp-split"><section><h2>المحاضرات · ${r.sessions.length}</h2>${sessions.map(s=>lesson(s,now,r.staff)).join('')||'<p class="panel">لا توجد مواعيد منشورة بعد.</p>'}</section><section><h2>التكاليف والمواد · ${r.tasks.length}</h2>${r.tasks.map(t=>assignment(t,now,r.staff)).join('')||'<p class="panel">لا توجد تكاليف أو مواد منشورة.</p>'}</section></div>`,role==='admin'),role);
 const task=el.querySelector('[data-action="task"]');
 if(task)task.elements.kind.onchange=()=>{task.elements.due.disabled=task.elements.due.closest('label').hidden=task.elements.kind.value==='material';};
 for(const f of el.querySelectorAll('form')){
  const op=f.dataset.action;
  bind(f,async(d,out)=>{
   const data={...Object.fromEntries(d),id:f.dataset.id,person:f.dataset.person};delete data.attachment;
   for(const k of ['start','end','due'])if(data[k])data[k]=when(data[k]);
   if(op==='session'){
    if(!/^https:\/\/(meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}|([a-zA-Z0-9-]+\.)*zoom\.us\/(j|my|wc\/join)\/[A-Za-z0-9._-]+)(\?[^\s<>"]*)?$/.test(data.url.trim()))throw Error('أدخل رابط اجتماع Google Meet أو Zoom صالحاً.');
    if(data.end<=data.start||Date.parse(data.end)<=Date.now()||Date.parse(data.end)-Date.parse(data.start)>28800000)throw Error('تحقق من وقت المحاضرة ومدتها. الحد الأقصى ثماني ساعات.');
   }
   if(data.due&&Date.parse(data.due)<=Date.now())throw Error('اختر موعد تسليم في المستقبل.');
   if(op==='submit'&&!d.get('attachment')?.size&&!data.body?.trim())throw Error('أضف إجابة أو ملفاً قبل التسليم.');
   if(d.get('attachment')?.size){msg(out,'جارٍ رفع الملف…');data.file=await uploadCampus(d.get('attachment'),op==='task'?'task':'work',role);}
   await call(op,data);await refresh();
  });
 }
 for(const b of el.querySelectorAll('[data-join],[data-edit],[data-cancel]'))b.onclick=async()=>{
  try{
   if(b.dataset.join){
    const {url}=await call('join',{id:b.dataset.join});location.assign(url);
   }else if(b.dataset.cancel){
    if(confirm('إلغاء المحاضرة واستبعادها من سجل الحضور؟')){await call('cancel',{id:b.dataset.cancel});await refresh();}
   }else{
    const s=r.sessions.find(x=>x.id===b.dataset.edit),box=el.querySelector('#meeting-editor'),f=box.querySelector('form');
    box.open=true;f.dataset.id=s.id;f.elements.title.value=s.title;f.elements.url.value=s.url;f.elements.start.value=inputTime(s.starts);f.elements.end.value=inputTime(s.ends);
    box.querySelector('summary').textContent='تعديل محاضرة';box.scrollIntoView({block:'center'});
   }
  }catch(e){alert(e.message);}
 };
 const next=sessions.flatMap(s=>[s.starts,s.ends]).map(t=>Date.parse(t)-now).filter(n=>n>0);
 if(next.length){
  const timer=setTimeout(()=>{if(el.isConnected&&!el.querySelector('form:focus-within,form[data-busy],.editor details[open],input[type=file]:valid:required')){if(!r.staff&&!el.querySelector('form'))refresh().catch(()=>{});else el.querySelector('[data-refresh]').textContent='تغيّرت المواعيد · حدّث الآن';}},Math.min(2147000000,Math.min(...next)+1000));
  el.addEventListener('qy-leave',()=>clearTimeout(timer),{once:true});
 }
}
export {room,assignment,lesson,state};
