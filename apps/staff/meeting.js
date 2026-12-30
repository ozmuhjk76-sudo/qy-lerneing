import {rest,token} from '../../scripts/service.js';
import {esc} from '../../scripts/ui.js';
import {staff,people,localVoice} from './people.js';
import {reader,arabicVoices,audioHelp} from './speech.js';
import {adenInput,toUtc,phase,briefing} from './room-data.js';
const time=t=>new Date(t).toLocaleString('ar-YE',{timeZone:'Asia/Aden',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const states={live:'جارٍ الآن',scheduled:'مجدول',closed:'منتهٍ',cancelled:'ملغى'};
const call=async(op,d={})=>rest('rpc/qy_meeting',await token('admin'),'POST',{op,d});
const is=key=>people.includes(key);
const button=(key,label)=>'<button type="button" class="chip" data-fn="'+key+'">'+label+'</button>';
const missed='تأكّد من اتصالك وصلاحية جلسة المدير.';
const tag=k=>'<b class="seat" style="--accent:'+staff[k].color+'">'+staff[k].name[0]+'</b>';
export async function meeting(el){
 const $=s=>el.querySelector(s);
 const S=window.SpeechRecognition||window.webkitSpeechRecognition,voice=reader();
 let rooms=[],room,turns=[],shift=0,closed=false,writing=false,interval,version=0,rec,clip,audioId=0,prior,pending;
 const now=()=>Date.now()+shift;
 const say=t=>{if(!closed)$('#meetingState').textContent=t;};
 const sound=t=>{if(!closed)$('#soundStatus').textContent=t;};
 el.innerHTML=`<section class="qyteam container conference" dir="rtl">
 <link rel="stylesheet" href="/apps/staff/meeting.css">
 <nav class="line"><a href="/admin/" class="inline">مساحة الإدارة</a><a class="inline" href="/admin/#staff">فريق العمل</a></nav>
 <header class="banner"><small>مساحة خاصة بالمدير · توقيت عدن</small><h1>غرفة الاجتماعات</h1><div id="roomTitle">اختر موعدًا أو ابدأ اجتماعًا مع الفريق الآن.</div></header>
 <div id="meetingState" role="status" class="notice"></div>
 <div class="meetGrid"><aside>
 <details class="box" id="newRoom" open><summary>جدولة اجتماع</summary>
 <form id="schedule"><label>موضوع الاجتماع<input required name="title" minlength="2" maxlength="120" placeholder="مثلاً، مراجعة إطلاق الدورات"></label>
 <label>التاريخ والوقت في عدن<input type="datetime-local" dir="ltr" name="starts" value="${adenInput(Math.ceil((Date.now()+600000)/60000)*60000)}"></label>
 <label>المدة بالدقائق<select name="duration">${[5,15,30,45,60,90,120,180].map(n=>'<option '+(n===30?'selected':'')+'>'+n+'</option>').join('')}</select></label>
 <div class="line"><button class="btn primary" value="now">ابدأ الآن</button><button class="chip" value="later">حفظ الموعد</button></div></form>
 <small>تفتح الجلسة في موعدها وتغلق بانتهاء المدة. أبقِ الغرفة مفتوحة للتنبيه داخل الصفحة.</small></details>
 <section class="box"><h2>المواعيد والمحاضر</h2><div id="rooms"></div></section>
 </aside><div>
 <section class="box"><div class="line"><h2>فريقك</h2>${button('stop','إيقاف الصوت')}</div>
 <div class="crew">${people.map(k=>`<article id="seat-${k}">${tag(k)}<b>${staff[k].name}</b><small>${staff[k].job}</small>${button('name-'+k,'عيّنة الاسم')}</article>`).join('')}</div>
 <details><summary>إعدادات قراءة الردود</summary><p class="sub">تُسمع عيّنة الاسم بصوت الموظفة المحفوظ. يقرأ قارئ المنصة الرد كاملًا بتنزيل أولي حتى ٣٣ م.ب. يمكنك اختيار أصوات جهازك إذا توفّرت. قد يعالج المتصفح الصوت عبر مزوّد خارجي.</p><label class="check"><input type="checkbox" id="device"> تفضيل أصوات الجهاز</label><div id="voices"></div></details>
 <div id="soundStatus" role="status"></div></section>
 <section class="box" id="dialogue" hidden><div class="line"><h2 id="phase"></h2>${button('download','تنزيل المحضر')}${button('close','إنهاء الاجتماع')}</div>
 <div id="record"></div>
 <form id="ask" hidden><div class="line"><label>توجيه السؤال<select id="target"><option value="all">الفريق كاملًا</option>${people.map(k=>'<option value="'+k+'">'+staff[k].name+'</option>').join('')}</select></label>${button('brief','تقرير الحالة')}</div>
 <label class="check"><input type="checkbox" id="ai"> حوار ذكي ·  أوافق على إرسال السؤال وسياق المحادثة الأخير وموضوع الاجتماع ومؤشرات القسم إلى خدمة الذكاء الاصطناعي في Cloudflare</label>
 <label>رسالتك<textarea id="question" maxlength="1000" required rows="3" placeholder="اكتب سؤالك أو اضغط على الميكروفون"></textarea></label>
 <div class="line"><button class="btn primary" type="submit">إرسال</button>${button('mic','الميكروفون')}</div>
 <label class="check"><input type="checkbox" id="speak"> قراءة الردود تلقائيًا بالتتابع</label>
 <label class="check"><input type="checkbox" id="auto"> إرسال الكلام مباشرة بعد انتهاء الإملاء</label>
 <small>للحوار الحر فعّل الذكاء الاصطناعي. عند تعذّر الاتصال تُعرض معلومات محلية محدودة. يُحفظ المحضر النصي في حساب المدير. لا تسجّل كلمات المرور أو البيانات الشخصية.</small></form>
 <div id="retryBox" hidden>تعذر تأكيد حفظ الرد. ${button('retry','إعادة الحفظ')}</div>
 </section></div></div></section>`;
 const ask=$('#ask'),input=$('#question'),schedule=$('#schedule');
 function options(){
  const v=arabicVoices(window.speechSynthesis?.getVoices?.()||[]);
  $('#voices').innerHTML=v.length?people.map(k=>`<label>${staff[k].name}<select data-voice="${k}"><option value="">اختيار تلقائي</option>${v.map(x=>'<option '+(x.voiceURI===localVoice(k).uri?'selected':'')+' value="'+esc(x.voiceURI)+'">'+esc(x.name)+'</option>').join('')}</select></label>`).join(''):'<small>لا يظهر صوت عربي في قائمة الجهاز حاليًا. يمكنك تجربة قراءة الرد أو تنزيل بيانات النطق العربية.</small>';
 }
 options();window.speechSynthesis?.addEventListener?.('voiceschanged',options);
 $('#voices').onchange=e=>{if(is(e.target.dataset.voice))try{localStorage.setItem('qy.voice.'+e.target.dataset.voice,e.target.value);}catch{sound('تعذّر حفظ تفضيل الصوت.');}};
 function light(k){for(const p of people)$('#seat-'+p).classList.toggle('talking',p===k);}
 function stop(){
  audioId++;voice.stop();if(clip){clip.onended=clip.onerror=null;clip.pause();clip=null;}
  if(rec){const r=rec;rec=null;try{r.abort();}catch{}}
  $('[data-fn=mic]').textContent='الميكروفون';light(null);sound('');
 }
 function play(queue){
  stop();const id=audioId;if(queue.some(([,text])=>text))voice.unlock();
  function next(){
   if(id!==audioId||closed)return;
   const item=queue.shift();if(!item){stop();return;}
   const [k,text]=item;if(!is(k))return next();
   light(k);sound('الصوت الآن · '+staff[k].name);
   if(text){
    voice.play(text,{profile:localVoice(k),preferPlatform:!$('#device').checked,
     progress:n=>sound(n===100?'تحضير نطق الرد…':'تحميل قارئ المنصة · '+n+'٪'),
     started:()=>sound('تقرأ الرد الآن · '+staff[k].name),done:next,
     error:code=>{if(id===audioId){stop();sound(audioHelp(code));}}});
    return;
   }
   const a=clip=new Audio(staff[k].file);
   a.onended=()=>{if(id===audioId){clip=null;next();}};
   a.onerror=()=>{if(id===audioId){stop();sound('تعذّر تحميل التعريف الصوتي.');}};
   a.play().catch(()=>a.onerror?.());
  }
  next();
 }
 function dictation(){
  if(rec){rec.stop();return;}
  if(!S||writing)return;
  stop();
  try{
   const r=rec=new S();r.lang='ar-SA';r.continuous=false;
   let transcript='';
   r.onresult=e=>{if(r===rec){transcript=e.results[0][0].transcript.trim();input.value=transcript.slice(0,1000);}};
   r.onerror=()=>{if(rec===r){stop();sound('تعذّر سماع السؤال. تحقّق من إذن الميكروفون.');}};
   r.onend=()=>{if(rec!==r||closed)return;rec=null;stop();if(transcript&&transcript.length<=1000&&$('#auto').checked&&!ask.hidden)ask.requestSubmit();else sound('راجع النص ثم اضغط إرسال.');};
   r.start();$('[data-fn=mic]').textContent='إنهاء الإملاء';sound('أستمع الآن…');
  }catch{stop();sound('تعذّر تشغيل الميكروفون.');}
 }
 if(!S){$('[data-fn=mic]').disabled=true;$('#auto').disabled=true;$('[data-fn=mic]').textContent='الإملاء غير مدعوم';}
 if(!voice.available)$('#speak').disabled=true;
 function menu(){
  const html=rooms.map(m=>`<button type="button" class="appointment" aria-pressed="${m.id===room?.id}" data-room="${m.id}"><strong>${esc(m.title)}</strong><small>${states[phase(m,now())]} · ${time(m.starts)}</small></button>`).join('')||'<p>لا توجد مواعيد بعد.</p>';
  if(html!==prior){$('#rooms').innerHTML=html;prior=html;for(const b of el.querySelectorAll('[data-room]'))b.disabled=writing;}
 }
 function transcript(){
  const html=(turns.length>=100?'<small>يشمل العرض والتنزيل أحدث 100 مداخلة.</small>':'')+(turns.map((t,i)=>`<article class="turn"><small>المدير · ${time(t.created)} · ${staff[t.target]?.name||'الجميع'}</small><p>${esc(t.question)}</p>${people.filter(k=>t.replies[k]).map(k=>`<div class="reply"><strong>${staff[k].name}</strong> · <small>${t.replies[k].source==='model'?'رد توليدي':'رد محلي'}</small><p>${esc(t.replies[k].text)}</p>${button('read-'+i+'-'+k,'استماع')}</div>`).join('')}</article>`).join(''));
  const log=$('#record');const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<50;
  log.innerHTML=html||'<p>لا توجد رسائل في المحضر بعد.</p>';
  if(atBottom)log.scrollTop=log.scrollHeight;
 }
 function tick(){
  if(closed)return;
  menu();if(!room)return;
  const active=rooms.find(m=>phase(m,now())==='live');
  if(active&&active.id!==room.id&&!writing)say('يوجد اجتماع جارٍ الآن. اختره من المواعيد للانضمام.');
  const state=phase(room,now()),live=state==='live',soon=state==='scheduled';
  if(!live&&!ask.hidden)stop();
  if(live&&ask.hidden){
   say('الاجتماع مفتوح الآن. اطرح سؤالك أو اختر تقرير الحالة.');
   document.title='اجتماع جارٍ · فريق العمل';
  }else if(!live)document.title='غرفة الاجتماعات · الإدارة';
  $('#roomTitle').textContent=room.title+' · '+time(room.starts)+' — '+time(room.ends);
  $('#phase').textContent=states[state]+(soon?' · بقي '+Math.ceil((Date.parse(room.starts)-now())/60000)+' د':live?' · متبقٍ '+Math.ceil((Date.parse(room.ends)-now())/60000)+' د':'');
  $('#dialogue').hidden=false;ask.hidden=!live;
  const close=$('[data-fn=close]');close.hidden=!soon&&!live;close.textContent=soon?'إلغاء الموعد':'إنهاء الاجتماع';
  $('[data-fn=download]').disabled=!turns.length;
 }
 function update(r,reset=false){
  if(closed)return;
  shift=Date.parse(r.now)-Date.now();
  const changed=room?.id!==r.room.id;
  if(changed){stop();input.value='';pending=null;$('#retryBox').hidden=true;$('#ai').checked=false;$('#auto').checked=false;$('#speak').checked=false;ask.hidden=true;}
  room=r.room;
  if(changed||reset||turns.at(-1)?.id!==r.turns.at(-1)?.id){turns=r.turns;transcript();}
  rooms=[room,...rooms.filter(m=>m.id!==room.id)];tick();
  if(changed||reset)$('#record').scrollTop=$('#record').scrollHeight;
 }
 async function open(id){
  const seq=++version;const r=await call('show',{id});
  if(seq!==version||closed)return;
  say('');update(r);$('#newRoom').open=false;
 }
 async function refresh(){
  if(closed||writing||document.hidden)return;
  const seq=version;
  try{
   const r=await call('list');if(seq!==version||closed||writing)return;
   shift=Date.parse(r.now)-Date.now();rooms=r.rooms;menu();
   if(!room&&rooms.length){
    const selected=rooms.find(m=>phase(m,now())==='live')||rooms[0];
    await open(selected.id);
   }
   else if(room){const data=await call('show',{id:room.id});if(seq===version&&!writing)update(data);}
  }catch{say(missed);}
 }
 function lock(on){
  writing=on;
  for(const b of el.querySelectorAll('form button,[data-room],[data-fn=close],[data-fn=retry]'))b.disabled=on||(!S&&b.dataset.fn==='mic');
  input.disabled=on;$('#target').disabled=on;$('#ai').disabled=on;
 }
 schedule.onsubmit=async e=>{
  e.preventDefault();if(writing||pending)return;
  const f=new FormData(schedule);
  try{
   lock(true);version++;
   const starts=e.submitter?.value==='now'?'now':toUtc(f.get('starts'));
   const r=await call('schedule',{title:f.get('title'),starts,duration:Number(f.get('duration'))});
   if(closed)return;
   say('تم حفظ الموعد بتوقيت عدن.');update(r);$('#newRoom').open=false;
  }catch(e){say(e.code==='23P01'?'يتداخل الوقت مع اجتماع آخر. اختر موعدًا آخر.':'تعذّر الحفظ. تحقّق من العنوان والوقت واختر موعدًا خلال السنة القادمة.');}finally{lock(false);}
 };
 async function respond(k,ctx,q,ai){
  if(ai){
   try{
    const history=turns.slice(-2).flatMap(t=>[{role:'user',text:t.question.slice(0,350)},...(t.replies[k]?[{role:'assistant',text:t.replies[k].text.slice(0,350)}]:[])]);
    const r=await fetch('/api/team',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+await token('admin')},body:JSON.stringify({message:q,history,meeting:room.id,agent:k}),signal:AbortSignal.timeout(27000)});
    if(r.ok){const {answer}=await r.json();if(answer)return {text:answer,source:'model'};}
   }catch{}
  }
  return {text:briefing(k,ctx,q),source:'data'};
 }
 async function save(){
  const next=pending;
  const r=await call('turn',next);
  if(closed)return;
  update(r,true);pending=null;$('#retryBox').hidden=true;input.value='';
  const entries=Object.entries(next.replies);
  const fallback=$('#ai').checked&&entries.some(([,v])=>v.source==='data');
  say(fallback?'حُفظ المحضر. تعذّر توليد بعض الإجابات، وظهرت ردود محلية، يمكنك إعادة المحاولة.':'حُفظت المداخلة في المحضر.');
  
  if($('#speak').checked&&!ask.hidden)play(entries.map(([k,v])=>[k,v.text]));
 }
 ask.onsubmit=async e=>{
  e.preventDefault();
  const question=input.value.trim(),target=$('#target').value;
  if(!question||writing||pending||ask.hidden)return;
  stop();if($('#speak').checked)voice.unlock();lock(true);version++;say('جارٍ جمع ردود الفريق…');
  try{
   const id=room.id,ctx=await call('context',{id});
   if(closed)return;
   const keys=target==='all'?people:[target];
   const replies=Object.fromEntries(await Promise.all(keys.map(async k=>[k,await respond(k,ctx,question,$('#ai').checked)])));
   if(closed)return;
   pending={id,key:crypto.randomUUID(),target,question,replies};
   await save();
  }catch{if(pending)$('#retryBox').hidden=false;say('تعذّر تسجيل المداخلة. تأكّد من الوقت والاتصال.');}
  finally{lock(false);}
 };
 function download(){
  const lines=[room.title,'توقيت عدن · '+time(room.starts)+' — '+time(room.ends)];
  for(const t of turns){
   lines.push('',time(t.created)+' · المدير',t.question);
   for(const k of people)if(t.replies[k])lines.push(staff[k].name+' · '+(t.replies[k].source==='model'?'رد توليدي':'رد محلي'),t.replies[k].text);
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\n')],{type:'text/plain;charset=utf-8'}));a.download='QY-'+room.id+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 }
 el.onclick=async e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  const {room:id,fn=''}=b.dataset;
  try{
   if(id&&!writing){if(pending&&!confirm('هناك مداخلة لم يتأكد حفظها. هل تريد مغادرة الاجتماع؟'))return;await open(id);return;}
   const [act,n,k]=fn.split('-');
   if(act==='name'&&is(n))play([[n,null]]);
   if(act==='read'&&is(k))play([[k,turns[Number(n)].replies[k].text]]);
   if(act==='stop')stop();
   if(act==='download')download();
   if(act==='mic')dictation();
   if(act==='brief'&&!pending){if(input.value.trim()&&!confirm('هل تستبدل النص بتقرير الحالة؟'))return;input.value='تقرير حالة القسم وأولويات المتابعة';ask.requestSubmit();}
   if(act==='retry'&&pending&&!writing){lock(true);try{await save();}finally{lock(false);}}
   if(act==='close'&&!writing&&confirm('تأكيد '+b.textContent+'؟ سيبقى المحضر محفوظًا.')){
    lock(true);version++;stop();
    try{update(await call('close',{id:room.id}));say('أُغلق الموعد.');}finally{lock(false);}
   }
  }catch{say(missed);}
 };
 function onVisible(){if(document.hidden)stop();else refresh();}
 let polling=false;
 document.addEventListener('visibilitychange',onVisible);
 el.addEventListener('qy-leave',()=>{closed=true;stop();voice.destroy();clearInterval(interval);document.removeEventListener('visibilitychange',onVisible);window.speechSynthesis?.removeEventListener?.('voiceschanged',options);},{once:true});
 let count=0;
 interval=setInterval(async()=>{tick();if(++count%15===0&&!polling){polling=true;try{await refresh();}finally{polling=false;}}},1000);
 await refresh();
}
