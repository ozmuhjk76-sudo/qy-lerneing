import {has,token,rest} from '../../scripts/service.js';
import {esc} from '../../scripts/ui.js';
import {guide,exercise,normalize,lessonText} from './tools.js';
const team={
 host:['سارة','الاستقبال وخدمة الطلاب','#92512e','M4 16v-5a8 8 0 0 1 16 0v6a4 4 0 0 1-4 4h-4M4 11h4v6H4zM16 11h4v6h-4z'],
 coach:['سامي','التدريب الشخصي','#226159','M2 8l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 8v9'],
 dev:['رائد','الهندسة وإدارة الموقع','#274d72','M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16'],
 guard:['أمين','أمن المعلومات','#674878','M12 2l8 4v6q0 6-8 10-8-4-8-10V6zM8 12l3 3 5-6']
};
const label=k=>team[k]?.[0]||'المدير';
const avatar=k=>`<span class="avatar" style="--badge:${team[k][2]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${team[k][3]}"/></svg></span>`;
const names={open:'جديدة',busy:'قيد العمل',done:'مكتملة',waiting:'بانتظار موافقة',approved:'معتمدة',rejected:'مرفوضة',report:'تقرير',review:'طلب موافقة',task:'مهمة',incident:'تنبيه',handoff:'إحالة',decision:'قرار'};
const chip=(act,txt)=>`<button class="chip" type="button" data-act="${act}">${esc(txt)}</button>`;
const questions={host:['ما الدورات المتاحة؟','تجربة درس مجاني','كيف أسجل؟','طرق الدفع'],coach:['اشرح الدرس','تمرين سريع','خطة التعلم'],dev:['قياس الصفحات','تقرير الأداء'],guard:['فحص الصلاحيات','تقرير المخاطر']};
const pageLabels={home:'الرئيسية',catalog:'المسارات',classroom:'الدورة',partner:'الشركاء',login:'الدخول',student:'الطالب',register:'التسجيل',other:'أخرى'};
function diagnostic(data){
 const h=data.health;
 if(!h)return '';
 return ['آخر قياس '+new Date(h.checked).toLocaleString('ar-YE',{timeZone:'Asia/Aden'}),
 `عدد المديرين ${h.admins} · المحاضرات ${h.lessons}`,
 `جداول دون حماية صفوف ${h.unprotected} · حاويات وثائق عامة ${h.publicBuckets} · امتدادات تحتاج مراجعة ${h.fileAlerts}`,
 ...(data.probes||[]).map((r,i)=>`${['الرئيسية','الشركاء','ملف التشغيل'][i]} · ${r.status||'تعذّر الاتصال'} · ${r.ms} مللي ثانية`),
 ...h.performance.map(r=>`${pageLabels[r.page]} · ${r.hits} قياس · المتوسط ${r.avgMs} مللي ثانية · أخطاء ${r.errors}`),
 h.unprotected||h.publicBuckets?'أولوية عالية. راجع امتيازات البيانات الخاصة قبل أي نشر.':h.fileAlerts?'راجع الملفات المحددة قبل إتاحتها.':'الفحص يغطّي إعدادات محددة وامتدادات الملفات فقط.',
 ...(data.probes||[]).filter(r=>r.status!==200||r.ms>2000).map(r=>'راجع زمن الاستجابة وحالة النشر للمسار '+r.path)
 ].join('\n');
}
async function workspace(el,initial,boss=false){
 let current=initial,busy=false,recognition,disposed=false,clock,desk={},tick=0,readVoice=false,loop=false;
 const history={},quiz={},issues=new Set(),queued=new Set();
 const role=boss?'admin':'student';
 const key=async()=>has(role)?token(role):null;
 const rpc=async(name,op,d={})=>rest('rpc/qy_staff_'+name,await key(),'POST',{op,d});
 const $=s=>el.querySelector(s);
 const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
 const api=async(agent,fields)=>{
  const tk=await key(),r=await fetch(location.hostname==='qy-learning-academy.lemonypiano2.chatgpt.site'?'https://qy-lerneing.vercel.app/api/team':'/api/team',{method:'POST',headers:{'content-type':'application/json',...(tk?{authorization:'Bearer '+tk}:{})},body:JSON.stringify({agent,...fields}),signal:AbortSignal.timeout(27000)});
  const out=await r.json();
  if(!r.ok)throw Object.assign(Error(out.error||'تعذر الاتصال'),{status:r.status});
  return out;
 };
 const recent=a=>history[a]??=[];
 const notify=t=>{if(el.isConnected&&$('.notice'))$('.notice').textContent=t;};
 const remember=()=>{if($('#saveTalk')?.checked)try{sessionStorage.setItem('qy-team-'+role,JSON.stringify(history));}catch{notify('تعذّر حفظ المحادثة في هذا التبويب.');}};
 const clearSaved=()=>{try{sessionStorage.removeItem('qy-team-'+role);}catch{}};
 const endAudio=()=>{loop=false;recognition?.abort();window.speechSynthesis?.cancel();};
 el.addEventListener('qy-leave',()=>{disposed=true;clearInterval(clock);endAudio();},{once:true});
 el.innerHTML=`<section dir="rtl" lang="ar" class="container qyteam">
 <a class="inline" href="${boss?'/admin/':initial==='coach'?'/#classroom':'/#home'}">${boss?'العودة إلى الإدارة':initial==='coach'?'العودة للدورة':'الرئيسية'}</a>
 <div class="banner"><small>أكاديمية التعلّم المهني</small><h1>${boss?'فريق العمل الذكي':initial==='coach'?'جلسة التدريب':'مكتب الاستقبال'}</h1>
 <span>${boss?'تابع التقارير ووجّه المهام. الموافقات توثّق القرار ولا تنشر تعديلات تلقائيًا.':'تحدّث بالنص أو الصوت. لا تشارك كلمة المرور أو رموز الدخول أو معلومات التحويل.'}</span></div>
 ${boss?'<div class="people"></div>':''}<div class="notice" role="alert"></div>
 <div class="layout"><div><section class="box">
 <div class="line" id="staffTitle"></div><div class="chat" role="log" aria-live="polite"></div>
 <div class="line" id="quickStaff"></div>
 <form id="askStaff"><label>رسالتك<textarea name="ask" maxlength="1000" required rows="2" placeholder="اكتب سؤالك هنا…"></textarea></label>
 <div class="line"><button class="btn primary" type="submit">إرسال</button>${chip('mic','الميكروفون')}${chip('voice','سماع الرد')}${chip('loop','حوار صوتي')}</div>
 <p class="sub" id="audioState"></p>
 <label class="check"><input id="generative" type="checkbox"> أوافق على إرسال سؤالي وآخر أربع رسائل وسياق مختصر إلى مزوّد الذكاء الاصطناعي عند توفره</label>
 <label class="check"><input id="saveTalk" type="checkbox"> حفظ المحادثة في هذا التبويب حتى الخروج</label>
 <div class="line">${chip('forget','مسح المحادثات')}</div></form>
 <small>قد يعالج المتصفح الصوت عبر مزوّد خارجي. الإحالات والتقارير المحفوظة مستقلة عن سجل المحادثة.</small>
 </section>${boss?'<section class="box"><h2>صندوق الفريق</h2><p class="sub" id="sync"></p><div id="events"></div></section>':''}</div>
 <aside><section class="box" id="actionsStaff"></section>
 ${boss?'<section class="box"><h2>حالة المنصة</h2><div id="health"></div></section>':''}</aside></div></section>`;
 if(initial==='coach'&&!boss){
  try{await rest('rpc/qy_coach_now',await key(),'POST',{});}catch{
   el.innerHTML='<section class="container narrow page"><h1>التدريب لطلاب الدورات المعتمدة</h1><a href="/#student" class="btn primary">فتح حساب الطالب</a></section>';return;
  }
 }
 try{
  const saved=JSON.parse(sessionStorage.getItem('qy-team-'+role)||'null');
  if(saved){for(const k of Object.keys(team))if(Array.isArray(saved[k]))history[k]=saved[k].slice(-24);$('#saveTalk').checked=true;}
 }catch{}
 const input=$('textarea[name=ask]');
 function showMessages(){
  const list=recent(current);
  const intro={host:'أهلًا بك، أنا سارة. أساعدك في اختيار الدورة والتسجيل ومتابعة طلبك.',coach:'ابدأ بشرح درس اليوم أو تمرين مستخرج من نصه. تمارين الجلسة لا تغيّر نتيجتك الرسمية.',dev:'أستطيع قياس استجابة الصفحات وإعداد تقرير بالأخطاء المرصودة. التعديلات البرمجية تحتاج مراجعة ونشرًا مستقلًا.',guard:'أراجع حماية الجداول وحاويات المستندات وامتدادات ملفات الدورة. يمكنك إحالة النتائج إلى رائد.'};
  $('.chat').innerHTML=list.length?list.map(x=>`<div class="bubble ${x.role==='user'?'mine':''}">${x.role==='user'?'':`<small>${esc(x.source)}</small>`}${esc(x.text)}</div>`).join(''):`<div class="bubble">${intro[current]}</div>`;
  $('.chat').scrollTop=$('.chat').scrollHeight;
 }
 function cards(){
  if(!boss)return;
  $('.people').innerHTML=Object.keys(team).map(k=>`<button type="button" class="person" aria-pressed="${current===k}" data-person="${k}">${avatar(k)}<b>${label(k)}</b><span>${team[k][1]}</span><small>${busy&&current===k?'يعالج طلبك':!navigator.onLine?'غير متصل':desk.items?.some(i=>i.dest===k&&i.state==='busy')?'مهمة قيد العمل':desk.items?'الأدوات متصلة':'جارٍ الاتصال'}</small><small>${desk.stats?.[k]?.pending||0} مفتوحة · ${desk.stats?.[k]?.done||0} منجزة</small></button>`).join('');
 }
 function select(a){
  endAudio();current=a;input.value='';cards();showMessages();
  $('#staffTitle').innerHTML=avatar(a)+`<div><b>${label(a)} · ${team[a][1]}</b><div class="sub">أدوات مباشرة · محادثة عربية</div></div>`;
  $('#quickStaff').innerHTML=questions[a].map((q,i)=>chip('q'+i,q)).join('');
  $('#actionsStaff').innerHTML=boss?`<h2>توجيه العمل</h2><label>إلى<select id="target">${Object.keys(team).map(k=>`<option value="${k}" ${a===k?'selected':''}>${label(k)}</option>`).join('')}</select></label>
  <label>تعليمات أو ملاحظة<textarea id="instruction" rows="3" maxlength="1100"></textarea></label>
  <div class="line">${chip('task','إنشاء مهمة')}${chip('review','طلب موافقة')}${chip('handoff','إرسال رسالة')}</div>
  <div class="line">${chip('report','حفظ آخر رد كتقرير')}${chip('forward','إحالة آخر رد للمختص')}</div>`:
  `<h2>${a==='host'?'روابط سريعة':'أدوات المتدرب'}</h2><div class="line">${(a==='host'?[['trial','تجربة مجانية'],['catalog','الدورات'],['register','إنشاء حساب'],['login','الدخول'],['recover','استعادة الحساب'],['pricing','الرسوم']]:[['classroom','دورتي'],['live','المحاضرات الحية']]).map(([k,v])=>`<a class="chip" href="/#${k}">${v}</a>`).join('')}<a class="chip" href="/#support">دعم الإدارة</a></div>
  <h3 style="margin-top:22px">طلب مساعدة</h3><label>اكتب فقط ما تريد إرساله للفريق<textarea id="instruction" rows="3" maxlength="790"></textarea></label>
  <div class="line">${chip('transfer','إحالة للمبرمج')}${chip('secure','بلاغ للحماية')}</div>`;
 }
 function voice(text){
  if(!readVoice||!window.speechSynthesis)return;
  const line=new SpeechSynthesisUtterance(text.slice(0,900));
  const speaker=speechSynthesis.getVoices().find(v=>v.lang.startsWith('ar'));
  line.lang=speaker?.lang||'ar-SA';if(speaker)line.voice=speaker;
  line.onend=()=>{if(loop&&!disposed)startMic();};
  line.onerror=()=>{loop=false;notify('تعذّر نطق الرد. تحقق من توفر صوت عربي في الجهاز.');};
  speechSynthesis.cancel();speechSynthesis.speak(line);
 }
 function startMic(){
  if(!Rec||busy||disposed)return;
  if(recognition){recognition.stop();return;}
  recognition=new Rec();recognition.lang='ar-SA';recognition.continuous=false;
  recognition.onresult=e=>{input.value=e.results[0][0].transcript.slice(0,1000);if(loop)$('#askStaff').requestSubmit();};
  recognition.onerror=e=>{loop=false;if(e.error!=='aborted')notify('لم يلتقط المتصفح الصوت. تحقق من الإذن أو اكتب سؤالك.');};
  recognition.onend=()=>{recognition=null;if(!disposed)$('#audioState').textContent=loop?'الحوار الصوتي مفعّل':'توقف الاستماع';};
  try{recognition.start();$('#audioState').textContent='أستمع الآن…';}catch{recognition=null;loop=false;}
 }
 const hasTTS=!!window.speechSynthesis&&!!window.SpeechSynthesisUtterance;
 for(const [id,on] of [['mic',Rec],['voice',hasTTS],['loop',Rec&&hasTTS]])if(!on)$(`[data-act="${id}"]`).disabled=true;
 if(!Rec||!hasTTS)$('#audioState').textContent='بعض وظائف الصوت غير مدعومة في متصفحك.';
 async function answer(message,direct=false){
  if(!message||busy)return;
  const agent=current,list=recent(agent);
  busy=true;cards();notify('');input.value='';list.push({role:'user',text:message});showMessages();
  const submit=$('#askStaff button[type=submit]');submit.disabled=true;submit.textContent='جارٍ العمل…';
  let reply='',source='أداة مباشرة',attempt=quiz[agent];
  try{
   if(agent==='coach'&&attempt&&!direct){
    reply=normalize(message)===attempt.answer?'إجابة صحيحة. جرّب شرح المفهوم بمثال من عملك.':'الكلمة في النص هي «'+attempt.original+'». راجع جملة الدرس ثم جرّب تمرينًا آخر.';
    delete quiz[agent];
   }else if(!direct&&$('#generative').checked){
    try{reply=(await api(agent,{message,history:list.slice(-5,-1).map(m=>({role:m.role,text:m.text.slice(0,400)}))})).answer;source='إجابة النموذج التوليدي';}
    catch(e){if([402,424,503].includes(e.status))$('#generative').checked=false;notify((e.status?e.message:'تعذر الاتصال بالنموذج.')+' تم استخدام الأدوات المباشرة.');}
   }
   if(!reply){
    const {data}=await api(agent,{inspect:true});
    if(agent==='host'){reply=guide(message,data.catalog);source='دليل الأكاديمية';}
    else if(agent==='coach'){
     const l=data.lesson;
     if(/تمرين|اختبر/.test(message)){
      const ex=exercise(l);if(ex)quiz[agent]=ex;reply=ex?.question||'لا يتوفر تمرين من هذا النص الآن.';
     }else if(/خطة|مستواي|تقدم/.test(message)){
      reply=`اجتزت ${l.done||0} محاضرات. محاولات الدرس الحالي ${l.attempts||0}.\n${l.attempts>1?'راجع المفاهيم التي تعثّرت فيها واكتب مثالًا قبل إعادة الاختبار.':'اقرأ الفكرة، طبّقها في مثال، ثم اختبر نفسك.'}\nالخطوة التالية · ${l.lesson||l.course}`;
     }else reply=(l.lesson||l.course)+'\n'+lessonText(l);
     source='مادة الدورة وتقدّمك';
    }else{reply=diagnostic(data);source='فحص مباشر';}
   }
   if(disposed)return;
   list.push({role:'assistant',text:reply,source});if(list.length>24)list.splice(0,list.length-24);
   remember();showMessages();voice(reply);
  }catch{notify('تعذّر الوصول إلى الأداة. تحقّق من جلستك والاتصال.');loop=false;}
  finally{busy=false;submit.disabled=false;submit.textContent='إرسال';if(!disposed)cards();}
 }
 async function sync(){
  if(!boss||disposed||document.hidden)return;
  try{
   const [data,h]=await Promise.all([rpc('desk','desk'),rest('rpc/qy_staff_health',await key(),'POST',{})]);
   if(disposed)return;
   desk=data;cards();
   $('#sync').textContent='تحديث تلقائي كل ٣٠ ثانية · '+new Date().toLocaleTimeString('ar');
   $('#health').textContent=diagnostic({health:h});$('#health').style.whiteSpace='pre-wrap';
   const alert=h.publicBuckets||h.unprotected||h.fileAlerts||h.performance.some(x=>x.errors>0||x.avgMs>3000);
   if(alert){
    notify('هناك مؤشرات تحتاج مراجعة. افتح تقرير الأداء أو الحماية.');
    if(!issues.has('auto')&&!data.items.some(x=>x.kind==='incident'&&x.state==='open')){
     issues.add('auto');await rpc('desk','send',{agent:'guard',target:'dev',kind:'incident',body:diagnostic({health:h})});
    }
   }
   const latest=data.items.find(x=>x.kind==='handoff'&&x.state==='open');
   if(latest&&latest.id>tick){tick=latest.id;notify('إحالة جديدة إلى '+label(latest.dest)+' · '+latest.id);}
   $('#events').innerHTML=data.items.map(i=>{
    const transitions=({waiting:['approved','rejected'],approved:['busy','rejected'],open:['busy','rejected'],busy:['done','rejected']})[i.state]||[];
    return `<article class="event"><small>${names[i.kind]} ${i.ref?'#'+Number(i.ref):'#'+Number(i.id)} · ${label(i.src)} إلى ${label(i.dest)} · ${names[i.state]}</small><p>${esc(i.kind==='decision'?names[i.body]:i.body)}</p><div class="line">${transitions.map(t=>chip('state-'+i.id+'-'+t,({busy:'بدء المهمة',approved:'موافقة',rejected:'رفض',done:'تحديد كمكتملة'})[t])).join('')}${i.state==='busy'?chip('work-'+i.id,'فتح في المحادثة'):''}</div></article>`;
   }).join('')||'<p>لا توجد مهام أو رسائل بعد.</p>';
  }catch{desk={};cards();notify('تعذّر تحديث لوحة الفريق. راجع صلاحية الجلسة.');}
 }
 $('#askStaff').onsubmit=e=>{e.preventDefault();answer(input.value.trim());};
 $('#saveTalk').onchange=e=>e.target.checked?remember():clearSaved();
 el.onclick=async e=>{
  const button=e.target.closest('button');if(!button)return;
  const {person,act}=button.dataset;
  if(person&&!busy){select(person);return;}
  if(!act||queued.has(act))return;
  if(act==='mic')return startMic();
  if(act==='voice'){readVoice=!readVoice;button.setAttribute('aria-pressed',String(readVoice));if(!readVoice)endAudio();else{const last=recent(current).at(-1);if(last?.role==='assistant')voice(last.text);}return;}
  if(act==='loop'){if(loop){endAudio();}else{loop=true;readVoice=true;startMic();}button.setAttribute('aria-pressed',String(loop));$('[data-act=voice]').setAttribute('aria-pressed',String(readVoice));return;}
  if(act==='forget'){if(busy)return;endAudio();for(const a of Object.keys(team)){history[a]=[];delete quiz[a];}clearSaved();showMessages();return;}
  if(act.startsWith('q'))return answer(questions[current][Number(act[1])],true);
  const typed=$('#instruction').value.trim();
  queued.add(act);
  try{
   if(act.startsWith('work-')){
    const item=desk.items.find(i=>i.id===Number(act.split('-')[1]));if(item&&!busy){select(item.dest);input.value=item.body.slice(0,1000);input.focus();}return;
   }
   if(act.startsWith('state-')&&boss){
    const [,id,state]=act.split('-');await rpc('desk','decide',{id,state});await sync();return;
   }
   const result=['report','forward'].includes(act)?[...recent(current)].reverse().find(m=>m.role==='assistant')?.text:typed;
   if(!result||result.length<2){notify('أدخل نصًا أو احصل على رد أولًا.');return;}
   const target=act==='secure'?'guard':act==='forward'?(current==='dev'?'guard':'dev'):act==='report'?current:boss?$('#target').value:'dev';
   const r=await rpc(boss?'desk':'inbox','send',{agent:current,target,kind:act==='forward'?'handoff':act,body:result,consent:'yes'});
   if(result===typed)$('#instruction').value='';
   await sync();notify('حُفظت الرسالة رقم '+r.id+' لدى '+label(target)+'.');
  }catch{notify('تعذّر حفظ الطلب. راجع الصلاحيات وحدّث الصفحة.');}finally{queued.delete(act);}
 };
 select(current);
 if(boss){await sync();if(!disposed)clock=setInterval(sync,30000);}
}
export {workspace};