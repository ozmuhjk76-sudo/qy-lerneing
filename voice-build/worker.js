// Dedicated, local-only Arabic text reader, built against Nabra 7M.
import {Engine} from './src/engine.ts';
const base=new URL('./',self.location.href).href;
let ready;
let generation=0;
function getEngine(){
 return ready??=Engine.create({device:'wasm',dtype:'fp16',cache:true,numThreads:1,
  wasmPaths:base,modelUrl:base+'model.bin',voiceUrl:base+'msa.bin',normalize:false},
  ({file,loaded})=>{if(file==='model')postMessage({progress:Math.min(99,Math.floor(loaded/15969086*100))});});
}
let tail=Promise.resolve();
self.onmessage=({data})=>{
 const {id,parts,speed}=data;
 generation=id;
 if(!parts)return;
 tail=tail.then(async()=>{
  if(id!==generation)return;
  const engine=await getEngine();
  if(id!==generation)return;
  postMessage({id,ready:true});
  for(const part of parts){
   if(id!==generation)return;
   for await(const {audio} of engine.stream(part,speed)){
    if(id!==generation)return;
    if(!audio.length||!audio.every(Number.isFinite)||!audio.some(x=>Math.abs(x)>.0005))throw Error('Empty output');
    postMessage({id,audio},[audio.buffer]);
   }
  }
  if(id===generation)postMessage({id,end:true});
 }).catch(()=>{ready=undefined;if(id===generation)postMessage({id,failed:true});});
};
