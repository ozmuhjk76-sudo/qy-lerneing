import {platformSpeech} from './arabic-reader.js';
// Keep a single reading active. A late Android callback must not restart the mic.
export function phrases(text){
 const result=[];
 for(let part of String(text).replace(/\bQY\b/gi,'كيو واي').split(/\n+|(?<=[.!؟؛])\s+/u)){
  part=part.trim();
  while(part.length>155){
   const end=Math.max(part.lastIndexOf(' ',155),part.lastIndexOf('،',154)+1);
   const size=end>55?end:155;
   result.push(part.slice(0,size).trim());part=part.slice(size).trim();
  }
  if(part)result.push(part);
 }
 return result;
}
export const arabicVoices=voices=>voices.filter(v=>/^(ar|ara)([-_]|$)/i.test(v.lang))
 .sort((a,b)=>Number(!!b.localService)-Number(!!a.localService)||Number(!!b.default)-Number(!!a.default));
export function reader(env=window){
 const synth=env.speechSynthesis,Line=env.SpeechSynthesisUtterance;
 const platform=platformSpeech(env);
 const native=!!synth&&!!Line&&typeof synth.speak==='function';
 const voices=()=>{try{return arabicVoices(synth.getVoices());}catch{return [];}};
 let active;
 function clear(job){
  clearTimeout(job.timer);synth?.removeEventListener?.('voiceschanged',job.wake);
  if(job.line)job.line.onstart=job.line.onend=job.line.onerror=null;
 }
 function stop(){
  platform.cancel();
  const job=active;if(!job)return;
  active=null;clear(job);
  if(job.line)try{synth.cancel();}catch{}
 }
 function play(text,{profile,progress,preferPlatform=false,started=()=>{},done=()=>{},error=()=>{}}={}){
  stop();
  if(!native&&!platform.available)return error('unsupported');
  const queue=phrases(text);
  if(!queue.length)return done();
  platform.unlock();
  const job=active={};
  let attempted=false;
  function offline(){
   attempted=true;
   platform.play(queue.slice(index),{profile,started,progress,
    done:()=>{if(active===job){active=null;done();}},
    error:code=>{
     if(active!==job)return;
     if(native&&voices().length&&!candidates.length&&code!=='not-allowed')begin();
     else fail(code);
    }
   });
  }
  let candidates=[],choice=0,index=0;
  function fail(code){
   if(active!==job)return;
   stop();error(code);
  }
  function read(){
   if(active!==job)return;
   clear(job);
   if(index===queue.length){active=null;done();return;}
   const speaker=candidates[choice];
   let line;
   const retry=code=>{
    if(active!==job||job.line!==line)return;
    if(code==='not-allowed'||code==='interrupted'||code==='canceled')return fail(code);
    if(choice+1>=candidates.length){
     if(!attempted&&platform.available){
      clear(job);job.line=null;try{synth.cancel();}catch{}
      return offline();
     }
     return fail(code);
    }
    clear(job);job.line=null;choice++;
    try{synth.cancel();}catch{}
    job.timer=setTimeout(read,60);
   };
   try{
    line=job.line=new Line(queue[index]);
    line.lang=speaker?.lang?.replace(/_/g,'-').replace(/^ara(?=-|$)/i,'ar')||'ar-SA';
    if(speaker)line.voice=speaker;
    if(profile){line.rate=profile.rate;line.pitch=profile.pitch;}
    line.onstart=()=>{
     if(active!==job||job.line!==line)return;
     clearTimeout(job.timer);job.timer=setTimeout(()=>fail('timeout'),45000);
     if(index===0)started();
    };
    line.onend=()=>{
     if(active!==job||job.line!==line)return;
     clear(job);job.line=null;index++;
     job.timer=setTimeout(read,25);
    };
    line.onerror=e=>retry(e.error||'synthesis-failed');
    job.timer=setTimeout(()=>retry('timeout'),9000);
    if(synth.paused)synth.resume();
    synth.speak(line);
   }catch{retry('synthesis-failed');}
  }
  function begin(){
   if(active!==job||candidates.length)return;
   // An unbound language request also works on engines with no visible voice list.
   const list=voices();
   if(profile&&list.length){
    const i=list.findIndex(v=>v.voiceURI===profile.uri);
    list.unshift(...list.splice(i>=0?i:profile.index%list.length,1));
   }
   candidates=[...list.slice(0,2),null];
   read();
  }
  job.wake=()=>{if(voices().length)begin();};
  if(platform.available&&(preferPlatform||!native||!voices().length))offline();
  else if(voices().length)begin();
  else{
   synth.addEventListener?.('voiceschanged',job.wake);
   job.timer=setTimeout(begin,950);
  }
 }
 if(native)voices();
 return {available:native||platform.available,platform:platform.available,unlock:platform.unlock,play,stop,destroy(){stop();platform.destroy();}};
}
export function audioHelp(code){
 if(code==='reader')return 'تعذّر تحميل قارئ المنصة أو تشغيله. تأكد من اتصال الإنترنت وأعد المحاولة في متصفح محدّث.';
 if(code==='not-allowed')return 'اضغط «استماع» أسفل الرد للسماح بالتشغيل.';
 if(code==='unsupported')return 'هذا المتصفح لا يدعم قراءة النص. جرّب فتح الصفحة في متصفح آخر.';
 if(code==='audio-busy'||code==='audio-hardware')return 'تحقّق من مخرج الصوت وأغلق أي مكالمة جارية ثم أعد المحاولة.';
 if(code==='network')return 'تعذّر الاتصال بخدمة الصوت. تحقّق من الإنترنت ثم اضغط «استماع».';
 if(code==='interrupted'||code==='canceled')return 'توقفت القراءة. اضغط «استماع» لإعادتها.';
 return 'تعذّرت القراءة بالعربية. على أندرويد، ابحث في الإعدادات عن «تحويل النص إلى كلام» ونزّل بيانات الصوت العربية، ثم أعد فتح الصفحة.';
}
