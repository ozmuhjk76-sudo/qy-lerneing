import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reader,arabicVoices,phrases,audioHelp} from '../apps/staff/speech.js';
import {setTimeout as pause} from 'node:timers/promises';
const local={lang:'ar_SA',localService:true},remote={lang:'ar-EG'};
function engine(voices=[]){
 const synth=Object.assign(new EventTarget(),{voices,calls:[],getVoices(){return this.voices},speak(line){this.calls.push(line)},cancel(){this.stops=(this.stops||0)+1}});
 const player=reader({speechSynthesis:synth,SpeechSynthesisUtterance:class{constructor(text){this.text=text}}});
 return {synth,player};
}
test('Arabic voices are preferred including regional Android identifiers',()=>{
 assert.deepEqual(arabicVoices([{lang:'en-US'},remote,local]),[local,remote]);
});
test('Wait for asynchronous voice list and retain all Arabic sentences',async()=>{
 const {synth,player}=engine();let complete=0;
 player.play('أهلًا. تفضّل',{done:()=>complete++});
 assert.equal(synth.calls.length,0);
 synth.voices=[local];synth.dispatchEvent(new Event('voiceschanged'));
 const first=synth.calls[0];assert.equal(first.lang,'ar-SA');assert.equal(first.voice,local);
 first.onstart();first.onend();await pause(45);
 assert.equal(synth.calls[1].text,'تفضّل');synth.calls[1].onend();await pause(45);
 assert.equal(complete,1);
});
test('A failing Android voice is retried with the next Arabic speaker',async()=>{
 const {synth,player}=engine([local,remote]);player.play('مرحبا');
 synth.calls[0].onerror({error:'voice-unavailable'});await pause(90);
 assert.equal(synth.calls[1].voice,remote);player.stop();
});
test('Unlisted engine gets Arabic language and reports blocked playback',async()=>{
 const {synth,player}=engine([]);let error;
 player.play('مرحباً',{error:code=>error=code});await pause(1010);
 assert.equal(synth.calls[0].lang,'ar-SA');
 synth.calls[0].onerror({error:'not-allowed'});
 assert.match(audioHelp(error),/استماع/);assert.equal(synth.calls.length,1);
});
test('Stopping ignores stale callbacks and cancels delayed speech',async()=>{
 const {synth,player}=engine([local]);let count=0;
 player.play('أهلاً',{error:()=>count++,done:()=>count++});
 const {onerror,onend}=synth.calls[0];player.stop();onerror({error:'canceled'});onend();
 synth.voices=[];player.play('تجربة');player.stop();synth.voices=[local];synth.dispatchEvent(new Event('voiceschanged'));
 await pause(50);assert.equal(count,0);assert.equal(synth.calls.length,1);
});
test('Long answers retain the last words and avoid overlong utterances',()=>{
 const parts=phrases('التسجيل في برنامج الشركاء '.repeat(85)+'آخر كلمة');
 assert.ok(parts.every(x=>x.length<=155));assert.match(parts.at(-1),/آخر كلمة$/);
});
test('No browser speech API does not throw',()=>{
 let code;const p=reader({});p.play('مرحبا',{error:e=>code=e});
 assert.equal(code,'unsupported');assert.equal(p.available,false);p.stop();
});
