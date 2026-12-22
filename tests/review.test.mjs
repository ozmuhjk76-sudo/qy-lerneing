import test from 'node:test';
import assert from 'node:assert/strict';
import {correction,requestCard,teams} from '../scripts/review.js';
import {codeOf} from '../scripts/data.js';
import {home} from '../scripts/public.js';
test('canonical code preserves numbers above four digits',()=>{
 assert.equal(codeOf(1),'qy0001');assert.equal(codeOf(2),'qy0002');assert.equal(codeOf(10000),'qy10000');
});
test('only requested documents, escaped custom notes, and amount correction',()=>{
 for(const [reason,expected] of Object.entries({selfie:['selfie'],card:['id'],passport:['id'],different:['id','selfie'],amount:['receipt'],receipt:['receipt'],other:[]})){
  const html=correction({reason,review_note:'<script>test</script>'});
  assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
  assert.deepEqual([...html.matchAll(/name="(id|receipt|selfie)"/g)].map(x=>x[1]),expected);
  assert.equal(html.includes('name="reported"'),reason==='amount');
 }
});
test('identity-only passport request and revised preview',()=>{
 const card=requestCard({user_id:'a',status:'pending',member:codeOf(2),identity:{id_type:'passport',latest_files:{id:'revised.jpg'}}});
 assert.ok(card.includes('صورة الجواز')&&card.includes('محدّث')&&!card.includes('صورة البطاقة')&&!card.includes('data-bill'));
});
test('partner roster splits verified branches from manual referrals',()=>{
 const parts={},root={querySelector:k=>parts[k]??={value:k==='select'?'partners':''}};
 teams(root,[{member:'qy0001',name:'A',partner:true},{member:'qy0002',name:'B',sponsor:'qy0001',side:'right'},{member:'qy0003',name:'C',sponsor:'qy0001'}]);
 const html=parts['[data-list]'].innerHTML;
 for(const txt of ['اليمين · 1','اليسار · 0','بالرقم فقط · 1','qy0002','qy0003'])assert.ok(html.includes(txt));
});
test('popup expires at 5000ms and supports leaving early',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let removed=false;
 const pop={querySelector:()=>({}),remove(){removed=true;}};
 const el={querySelector:()=>pop,addEventListener:(k,f)=>{el.close=f;}};
 home(el);t.mock.timers.tick(4999);assert.equal(removed,false);
 t.mock.timers.tick(1);assert.equal(removed,true);
 removed=false;home(el);el.close();assert.equal(removed,true);
});
