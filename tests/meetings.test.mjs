import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {phase,adenInput,toUtc,briefing} from '../apps/staff/room-data.js';
import {people,localVoice} from '../apps/staff/people.js';
import {reader} from '../apps/staff/speech.js';
test('Aden date and time cross midnight and keep minute precision',()=>{
 const t=Date.parse('2026-12-29T22:20:00Z');
 assert.equal(adenInput(t),'2026-12-30T01:20');
 assert.equal(Date.parse(toUtc(adenInput(t))),t);
 assert.throws(()=>toUtc(''));
});
test('Meetings open on the boundary and close on timeout, cancellation or manual close',()=>{
 const m={starts:'2026-12-29T22:20:00Z',ends:'2026-12-29T22:50:00Z'};
 const start=Date.parse(m.starts),end=Date.parse(m.ends);
 assert.equal(phase(m,start-1),'scheduled');assert.equal(phase(m,start),'live');
 assert.equal(phase(m,end-1),'live');assert.equal(phase(m,end),'closed');
 assert.equal(phase({...m,closed:m.starts},start),'closed');
 assert.equal(phase({...m,cancelled:true},start-1),'cancelled');
});
test('Four distinct audio samples and employee names',()=>{
 const samples=people.map(k=>readFileSync(new URL('..'+localVoice(k).file,import.meta.url)));
 assert.equal(new Set(people.map(k=>localVoice(k).name)).size,4);
 assert.equal(new Set(samples.map(a=>a.toString('base64'))).size,4);
 assert.ok(samples.every(a=>a.length>5000));
});
test('Each role maps to a separate installed Arabic speaker if available',()=>{
 const voices=people.map(k=>({lang:'ar-SA',voiceURI:k}));const lines=[];
 const p=reader({SpeechSynthesisUtterance:class{},speechSynthesis:{getVoices:()=>voices,speak:line=>lines.push(line),cancel(){}}});
 for(const k of people)p.play('السَّلام',{profile:localVoice(k)});
 p.stop();assert.deepEqual(lines.map(l=>l.voice.voiceURI),people);
});
test('Briefing uses actual counters, discloses insufficient data and does not claim AI',()=>{
 const ctx={health:{performance:[],unprotected:0,publicBuckets:0,fileAlerts:0,lessons:36},courses:6,awards:0,approved:3,pending:2,routes:0};
 assert.match(briefing('host',ctx,'الحالة'),/قيد المراجعة 2/);
 assert.match(briefing('dev',ctx,'تقرير'),/لا تتوفر قياسات/);
 assert.match(briefing('guard',ctx,'تقرير'),/لا يثبت/);
 assert.match(briefing('coach',ctx,'ملخص'),/36/);
 assert.match(briefing('dev',ctx,'من فاز؟'),/لا أستطيع/);
});
test('Casual questions are distinct from reports and use live values for work',()=>{
 const ctx={health:{performance:[{hits:3,errors:0,avgMs:452}],unprotected:0,publicBuckets:0,fileAlerts:0,lessons:36},courses:6,awards:0,approved:3,pending:2,routes:0};
 for(const k of people)assert.doesNotMatch(briefing(k,ctx,'مرحبا كيفكم'),/لا أستطيع|[0-9]/);
 assert.match(briefing('dev',ctx,'كيف كان العمل معاكم اليوم'),/452/);
 assert.match(briefing('host',ctx,'كيف تشوفو العمل'),/2/);
});
