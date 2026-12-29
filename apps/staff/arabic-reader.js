// Local Arabic synthesis. The dedicated worker has no chat access or credentials.
export function platformSpeech(env){
 const Output=env.AudioContext||env.webkitAudioContext;
 const available=!!(Output&&env.Worker&&env.WebAssembly);
 let context,worker,serial=0,live,idle;
 function unlock(){
  if(!available)return;
  try{
   context??=new Output();
   if(context.state!=='running')context.resume().catch(()=>{});
  }catch{}
 }
 function release(){
  clearTimeout(idle);
  if(worker){worker.onmessage=worker.onerror=null;worker.terminate();worker=null;}
  if(context){context.close().catch(()=>{});context=null;}
 }
 function cancel(){
  const job=live;live=null;
  if(!job)return;
  clearTimeout(job.timer);
  if(worker)worker.postMessage({id:++serial});
  for(const node of job.nodes){
   node.onended=null;
   try{node.stop();node.disconnect();}catch{}
  }
  clearTimeout(idle);idle=setTimeout(release,120000);
 }
 function destroy(){cancel();release();}
 function play(parts,{started,done,error,progress,profile}){
  cancel();clearTimeout(idle);
  unlock();
  const job=live={id:++serial,nodes:new Set(),next:0,heard:false,ended:false};
  function fail(code){
   if(job!==live)return;
   destroy();error(code);
  }
  function finish(){
   if(live!==job||!job.ended||job.nodes.size)return;
   if(!job.heard)return fail('reader');
   cancel();done();
  }
  function watch(ms){
   clearTimeout(job.timer);
   job.timer=setTimeout(()=>fail(context?.state==='suspended'?'not-allowed':'reader'),ms);
  }
  if(!context)return fail('audio-hardware');
  try{
   worker??=new env.Worker('/assets/arabic-v1/reader.js',{type:'module',name:'qy-arabic-reading'});
   worker.onerror=()=>fail('reader');
   worker.onmessage=({data})=>{
    if(live!==job)return;
    if(data.progress!==undefined){progress?.(data.progress);watch(120000);return;}
    if(data.id!==job.id)return;
    if(data.failed)return fail('reader');
    if(data.ready){progress?.(100);watch(75000);return;}
    if(data.end){job.ended=true;finish();return;}
    if(!data.audio?.length)return fail('reader');
    if(context.state!=='running')return fail('not-allowed');
    try{
     const buf=context.createBuffer(1,data.audio.length,24000);
     buf.copyToChannel(data.audio,0);
     const node=context.createBufferSource();
     node.buffer=buf;node.connect(context.destination);
     const when=Math.max(context.currentTime+.02,job.next);
     job.next=when+buf.duration+.12;
     job.nodes.add(node);
     node.onended=()=>{node.disconnect();job.nodes.delete(node);finish();};
     node.start(when);watch((job.next-context.currentTime)*1000+60000);
     if(!job.heard){job.heard=true;started();}
    }catch{fail('audio-hardware');}
   };
   progress?.(0);watch(120000);
   worker.postMessage({id:job.id,parts:parts.map(p=>p.replace(/\b100(?:\.00)?\s*دولار/g,'مِئَة دُولَار')),speed:profile?.rate||1});
  }catch{fail('reader');}
 }
 return {available,unlock,play,cancel,destroy};
}
