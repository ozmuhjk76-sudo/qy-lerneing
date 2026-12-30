import {localVoice} from './people.js';
import {reader,audioHelp} from './speech.js';
import {has,token,rest} from '../../scripts/service.js';
import {esc} from '../../scripts/ui.js';
import {officialAnswer,guide,exercise,normalize,lessonText} from './tools.js';
const team={
 host:['سارة','الاستقبال وخدمة الطلاب','#92512e','M4 16v-5a8 8 0 0 1 16 0v6a4 4 0 0 1-4 4h-4M4 11h4v6H4zM16 11h4v6h-4z'],
 coach:['نعمة','التدريب الشخصي','#226159','M2 8l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 8v9'],
 dev:['مودّة','الهندسة وإدارة الموقع','#274d72','M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16'],
 guard:['عُلا','أمن المعلومات','#674878','M12 2l8 4v6q0 6-8 10-8-4-8-10V6zM8 12l3 3 5-6']
};
const label=k=>team[k]?.[0]||'المدير';
const avatar=k=>`<span class="avatar" style="--badge:${team[k][2]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${team[k][3]}"/></svg></span>`;
const names={open:'جديدة',busy:'قيد العمل',done:'مكتملة',waiting:'بانتظار موافقة',approved:'معتمدة',rejected:'مرفوضة',report:'تقرير',review:'طلب موافقة',task:'مهمة',incident:'تنبيه',handoff:'إحالة',decision:'قرار'};
const chip=(act,txt)=>`<button class="chip" type="button" data-act="${act}">${esc(txt)}</button>`;
const questions={host:['ما الدورات المتاحة؟','كيف أسجل؟','طرق الدفع','برنامج الشركاء'],coach:['اشرح الدرس','تمرين سريع','خطة التعلم'],dev:['قياس الصفحات','تقرير الأداء'],guard:['فحص الصلاحيات','تقرير المخاطر']};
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
 const player=reader();
 let reading=null,sample;
 function controls(status=''){
  if(disposed)return;
  for(const [id,on,title] of [['voice',readVoice,readVoice?'إيقاف القراءة التلقائية':'قراءة تلقائية'],['loop',loop,loop?'إنهاء الحوار':'حوار صوتي'],['mic',!!recognition,recognition?'إيقاف الميكروفون':'الميكروفون']]){
   const b=$('[data-act='+id+']');if(!b)continue;
   b.setAttribute('aria-pressed',String(on));b.textContent=title;
  }
  for(const b of el.querySelectorAll('[data-play]')){
   const on=b.dataset.play===reading;
   b.textContent=on?'إيقاف القراءة':'استماع';
   b.setAttribute('aria-pressed',String(on));
  }
  const note=$('#speechNote');
  if(note)note.textContent=status;
 }
 function endAudio(){
  loop=false;reading=null;player.stop();
  if(sample){sample.onended=sample.onerror=null;sample.pause();sample=null;}
  const rec=recognition;recognition=null;
  try{rec?.abort();}catch{}
  controls();
 }
 el.addEventListener('qy-leave',()=>{disposed=true;clearInterval(clock);endAudio();player.destroy();},{once:true});
 el.innerHTML=`<section dir="rtl" lang="ar" class="container qyteam">
 <a class="inline" href="${boss?'/admin/':initial==='coach'?'/#classroom':'/#home'}">${boss?'العودة إلى الإدارة':initial==='coach'?'العودة للدورة':'الرئيسية'}</a>
 <div class="banner"><small>أكاديمية التعلّم المهني</small><h1>${boss?'فريق العمل الذكي':initial==='coach'?'جلسة التدريب':'مكتب الاستقبال'}</h1>
 <span>${boss?'تابع التقارير ووجّه المهام. الموافقات توثّق القرار ولا تنشر تعديلات تلقائيًا.':'تحدّث بالنص أو الصوت. لا تشارك كلمة المرور أو رموز الدخول أو معلومات التحويل.'}</span></div>
 ${boss?'<a class="btn primary" href="/admin/#meeting">غرفة الاجتماعات</a><div class="people"></div>':''}<div class="notice" role="alert"></div>
 <div class="layout"><div><section class="box">
 <div class="line" id="staffTitle"></div><div class="chat" role="log" aria-live="polite"></div>
 <p id="speechNote" role="status"></p>
 ${player.platform?'<details class="readingPrefs"><summary>صوت القراءة · تنزيل أولي حتى ٣٣ م.ب</summary><label class="check"><input type="checkbox" id="onlineReader" checked> استخدام قارئ المنصة العربي</label><small>يعمل على جهازك بعد تحميل ملفات الصوت، ويختلف عن تسجيل الاسم. عند إلغاء الخيار نجرّب صوت الجهاز أولًا. <a href="/assets/arabic-v1/notices.txt" target="_blank" rel="noopener">المصادر والتراخيص</a></small></details>':''}
 <div class="line" id="quickStaff"></div>
 <form id="askStaff"><label>رسالتك<textarea name="ask" maxlength="1000" required rows="2" placeholder="اكتب سؤالك هنا…"></textarea></label>
 <div class="line"><button class="btn primary" type="submit">إرسال</button>${chip('mic','الميكروفون')}${chip('voice','قراءة تلقائية')}${chip('loop','حوار صوتي')}</div>
 <label class="check"><input id="generative" type="checkbox"> أوافق على إرسال سؤالي وآخر أربع رسائل وسياق مختصر إلى خدمة الذكاء الاصطناعي في Cloudflare</label>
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
  const intro={host:'أهلًا بك، أنا سارة. أساعدك في اختيار الدورة والتسجيل ومتابعة طلبك.',coach:'ابدأ بشرح درس اليوم أو تمرين مستخرج من نصه. تمارين الجلسة لا تغيّر نتيجتك الرسمية.',dev:'أستطيع قياس استجابة الصفحات وإعداد تقرير بالأخطاء المرصودة. التعديلات البرمجية تحتاج مراجعة ونشرًا مستقلًا.',guard:'أراجع حماية الجداول وحاويات المستندات وامتدادات ملفات الدورة. يمكنك إحالة النتائج إلى مودّة.'};
  const message=(x,i)=>{
   const mine=x.role==='user';
   const play=mine||!player.available?'':'<button type="button" class="listen" data-play="'+i+'" aria-pressed="false">استماع</button>';
   return '<div class="bubble '+(mine?'mine':'')+'">'+(mine||!x.source?'':'<small>'+esc(x.source)+'</small>')+'<div>'+esc(x.text)+'</div>'+play+'</div>';
  };
  const count=Math.max(0,list.length-(list.at(-1)?.role==='assistant'?2:1));
  const previous=count?'<details class="past"><summary>الرسائل السابقة ('+count+')</summary>'+list.slice(0,count).map(message).join('')+'</details>':'';
  $('.chat').innerHTML=previous+(list.length?list.slice(count).map((x,i)=>message(x,i+count)).join(''):message({text:intro[current]},'intro'));
 }
 function cards(){
  if(!boss)return;
  $('.people').innerHTML=Object.keys(team).map(k=>`<button type="button" class="person" aria-pressed="${current===k}" data-person="${k}">${avatar(k)}<b>${label(k)}</b><span>${team[k][1]}</span><small>${busy&&current===k?'يعالج طلبك':!navigator.onLine?'غير متصل':desk.items?.some(i=>i.dest===k&&i.state==='busy')?'مهمة قيد العمل':desk.items?'الأدوات متصلة':'جارٍ الاتصال'}</small><small>${desk.stats?.[k]?.pending||0} مفتوحة · ${desk.stats?.[k]?.done||0} منجزة</small></button>`).join('');
 }
 function select(a){
  readVoice=false;endAudio();current=a;input.value='';cards();showMessages();
  $('#staffTitle').innerHTML=avatar(a)+`<div><b>${label(a)} · ${team[a][1]}</b><div class="sub">أدوات مباشرة · محادثة عربية</div></div>${chip('sample','سماع الاسم')}`;
  $('#quickStaff').innerHTML=questions[a].map((q,i)=>chip('q'+i,q)).join('');
  $('#actionsStaff').innerHTML=boss?`<h2>توجيه العمل</h2><label>إلى<select id="target">${Object.keys(team).map(k=>`<option value="${k}" ${a===k?'selected':''}>${label(k)}</option>`).join('')}</select></label>
  <label>تعليمات أو ملاحظة<textarea id="instruction" rows="3" maxlength="1100"></textarea></label>
  <div class="line">${chip('task','إنشاء مهمة')}${chip('review','طلب موافقة')}${chip('handoff','إرسال رسالة')}</div>
  <div class="line">${chip('report','حفظ آخر رد كتقرير')}${chip('forward','إحالة آخر رد للمختص')}</div>`:
  `<h2>${a==='host'?'روابط سريعة':'أدوات المتدرب'}</h2><div class="line">${(a==='host'?[['catalog','الدورات'],['register','إنشاء حساب'],['login','الدخول'],['recover','استعادة الحساب'],['pricing','الرسوم'],['trial','عيّنات مجانية']]:[['classroom','دورتي'],['live','المحاضرات الحية']]).map(([k,v])=>`<a class="chip" href="/#${k}">${v}</a>`).join('')}<a class="chip" href="/#support">دعم الإدارة</a></div>
  <h3 style="margin-top:22px">طلب مساعدة</h3><label>اكتب فقط ما تريد إرساله للفريق<textarea id="instruction" rows="3" maxlength="790"></textarea></label>
  <div class="line">${chip('transfer','إحالة لمودّة')}${chip('secure','بلاغ للحماية')}</div>`;
 }
 function voice(text,id){
  if(disposed||!text)return;
  const resume=loop;endAudio();loop=resume;
  reading=String(id);
  controls('جارٍ تجهيز الصوت…');
  player.play(text,{profile:localVoice(current),preferPlatform:!!$('#onlineReader')?.checked,
   progress:n=>controls(n===100?'جارٍ تحضير نطق الرد…':n?'تحميل قارئ المنصة · '+n+'٪':'جارٍ فتح قارئ المنصة… قد يستغرق التحميل الأول بعض الوقت.'),
   started:()=>controls('جارٍ قراءة الرد…'),
   done:()=>{
    reading=null;controls();
    if(loop&&!disposed)startMic();
   },
   error:code=>{
    reading=null;loop=false;readVoice=false;
    controls(audioHelp(code));
   }
  });
 }
 function startMic(){
  if(!Rec||busy||disposed)return;
  if(recognition){endAudio();return;}
  player.stop();reading=null;
  try{
   const rec=recognition=new Rec();rec.lang='ar-SA';rec.continuous=false;
   let heard=false;
   rec.onresult=e=>{
    if(disposed||recognition!==rec)return;
    input.value=e.results[0][0].transcript.slice(0,1000);heard=!!input.value.trim();
   };
   rec.onerror=e=>{
    if(disposed||recognition!==rec)return;
    recognition=null;loop=false;
    controls(e.error==='not-allowed'?'اسمح للمتصفح باستخدام الميكروفون من إعدادات الموقع.':'لم يلتقط المتصفح الصوت. اضغط الميكروفون للمحاولة مجددًا.');
   };
   rec.onend=()=>{
    if(disposed||recognition!==rec)return;
    recognition=null;
    if(loop&&heard){controls('جارٍ إعداد الرد…');$('#askStaff').requestSubmit();}
    else{loop=false;controls(heard?'راجع النص ثم اضغط إرسال.':'توقف الاستماع');}
   };
   rec.start();controls('أستمع الآن…');
  }catch{recognition=null;loop=false;controls('تعذّر فتح الميكروفون. تحقّق من إذن الموقع.');}
 }
 const hasTTS=player.available;
 for(const [id,on] of [['mic',Rec],['voice',hasTTS],['loop',Rec&&hasTTS]])if(!on)$('[data-act='+id+']').disabled=true;
 async function answer(message,direct=false){
  if(!message||busy)return;
  if(readVoice)player.unlock();
  const agent=current,list=recent(agent);
  const resume=loop;endAudio();loop=resume;controls();
  busy=true;cards();notify('');input.value='';list.push({role:'user',text:message});showMessages();
  const submit=$('#askStaff button[type=submit]');submit.disabled=true;submit.textContent='جارٍ العمل…';
  let reply='',source='أداة مباشرة',attempt=quiz[agent];
  try{
   const official=agent==='host'&&officialAnswer(message);
   if(official){
    reply=official;source='دليل الأكاديمية';
   }else if(agent==='coach'&&attempt&&!direct){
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
   remember();showMessages();if(readVoice)voice(reply,list.length-1);
  }catch{notify('تعذّر الوصول إلى الأداة. تحقّق من جلستك والاتصال.');loop=false;controls();}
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
  if(button.hasAttribute('data-play')){
   const id=button.dataset.play;
   if(reading===id){endAudio();return;}
   const message=id==='intro'?button.previousElementSibling.textContent:recent(current)[Number(id)]?.text;
   endAudio();voice(message,id);return;
  }
  if(!act||queued.has(act))return;
  if(act==='sample'){
   if(sample){endAudio();return;}
   endAudio();
   const a=sample=new Audio(localVoice(current).file);
   a.onended=()=>{if(a===sample)endAudio();};
   a.onerror=()=>{if(a===sample){endAudio();controls('تعذّر تشغيل الملف الصوتي.');}};
   a.play().catch(()=>{if(a===sample)a.onerror();});
   return;
  }
  if(act==='mic'){if(sample)endAudio();return startMic();}
  if(act==='voice'){
   readVoice=!readVoice;
   if(!readVoice){endAudio();return;}
   const last=recent(current).at(-1);
   if(last?.role==='assistant')voice(last.text,recent(current).length-1);
   else if(!last)voice($('[data-play=intro]').previousElementSibling.textContent,'intro');
   else controls('ستُقرأ الردود تلقائيًا.');
   return;
  }
  if(act==='loop'){
   if(loop){readVoice=false;endAudio();}
   else if(!busy){endAudio();loop=true;readVoice=true;player.unlock();startMic();}
   return;
  }
  if(act==='forget'){if(busy)return;readVoice=false;endAudio();for(const a of Object.keys(team)){history[a]=[];delete quiz[a];}clearSaved();showMessages();return;}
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
 if(boss){import('./reminder.js').then(x=>{if(!disposed&&el.isConnected)x.reminders(el);}).catch(()=>{});await sync();if(!disposed)clock=setInterval(sync,30000);}
}
export {workspace};