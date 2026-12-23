import test from 'node:test';
import assert from 'node:assert/strict';
import {assignment,lesson,state} from '../apps/live/views.js';
import {when,inputTime,uploadCampus} from '../apps/campus/models.js';
import {entry} from '../apps/faculty/admin.js';
import {urls} from '../apps/campus/urls.js';
const now=new Date('2026-12-23T12:00:00.000Z');
const session={id:'1',provider:'Zoom',starts:'2026-12-23T11:00:00Z',ends:'2026-12-23T12:00:00Z',title:'درس',attendance:[{name:'User',seen:null}]};
test('Aden datetime entry converts to UTC and back without depending on the browser timezone',()=>{
 assert.equal(when('2026-12-23T15:00'),now.toISOString());assert.equal(inputTime(now),'2026-12-23T15:00');
});
test('absence and join link eligibility change exactly at the end',()=>{
 assert.equal(state(session,now),'done');
 assert.ok(lesson(session,now,false).includes('غائب'));
 assert.ok(!lesson(session,now,false).includes('data-join'));
 const active=lesson(session,new Date('2026-12-23T11:00:00Z'),false);
 assert.ok(active.includes('data-join')&&!active.includes('غائب'));
});
test('assignment deadline and grade close submissions, escape rich text',()=>{
 const task={kind:'excel',body:'<script>',title:'Title',work:[],due:now.toISOString()};
 const render=()=>assignment(task,now,false);
 assert.ok(!render().includes('<script>')&&!render().includes('data-action="submit"'));
 task.due='2026-12-24T12:00:00Z';assert.ok(render().includes('data-action="submit"'));
 task.work=[{score:0,submitted:now.toISOString()}];assert.ok(!render().includes('data-action="submit"'));
});
test('materials never have submission controls',()=>{
 assert.ok(!assignment({kind:'material',work:[]},now,false).includes('data-action'));
});
test('reject disguised files and oversize uploads before transport',async()=>{
 await assert.rejects(()=>uploadCampus(new File(['text'],'fake.jpg'),'work','student'));
 await assert.rejects(()=>uploadCampus({size:26214401},'task','student'));
});
test('teacher review includes fee control and explicit assignment',()=>{
 const form=entry({person:'1',kind:'teacher',status:'pending',specialty:'<img>',courses:[],country:'YE',fee_usd:50},{nominations:[],courses:[{id:'c',title:'DA'}]});
 assert.ok(form.includes('name="paid"')&&form.includes('name="course"')&&!form.includes('<img>'));
 assert.ok(urls.faculty&&urls.live&&urls.support&&urls.campus);
});
