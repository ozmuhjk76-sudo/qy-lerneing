import test from 'node:test';
import assert from 'node:assert/strict';
import {folder,unitFields,unitData} from '../apps/learning/library.js';
import {portraitButton} from '../apps/admissions/review.js';

test('Each file appears only under its own lesson, section and course',()=>{
 const data={courses:[{id:'c',title:'Course',tracked:true,is_published:true}],sections:[{id:'s',course_id:'c',title:'Section'}],lessons:[{id:'l',section_id:'s',position:1,title:'Lesson',passed:1,attempted:2}],files:[{id:'p',lesson_id:'l',file_name:'<b>private</b>.pdf',file_size:100,file_type:'pdf',object_key:'never-embed-key'},{id:'q',lesson_id:'another',file_name:'excluded.pdf'}]};
 const html=folder(data,{course:'c',section:'s',lesson:'l'});
 assert.match(html,/Course.*Section.*Lesson.*&lt;b&gt;private/s);
 assert.doesNotMatch(html,/excluded.pdf|never-embed-key|<b>private|remove_course/);
 assert.equal(html.match(/data-lib="view"/g).length,1);
});

test('Lesson form preserves six parts, three questions and zero-based answers',()=>{
 const form=new Map();
 for(let i=0;i<6;i++)form.set('part'+i,'النص '+i);
 for(let i=0;i<3;i++){
  for(let j=0;j<4;j++)form.set('q'+i+'_'+j,'خيار '+j);
  form.set('a'+i,String(i));
 }
 const body=unitData(form);
 assert.deepEqual(body.solution,[0,1,2]);
 assert.equal(body.parts.length,6);
 assert.equal((unitFields(body).match(/selected/g)||[]).length,3);
 form.set('q1_1','خيار 2');assert.throws(()=>unitData(form));
});

test('Portrait review never substitutes identity selfie when missing',()=>{
 assert.doesNotMatch(portraitButton({portrait:false}),/img|selfie/);
 assert.match(portraitButton({portrait:true}),/data-portrait/);
 assert.doesNotMatch(portraitButton({portrait:true}),/https:|selfie/);
});
