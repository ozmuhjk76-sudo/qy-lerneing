import assert from 'node:assert/strict';
import test from 'node:test';
import {classify,exercise,guide} from '../apps/staff/tools.js';
test('Arabic guide routes',()=>{
 for(const [s,goal] of [['كم السعر','fees'],['كيف أسجل؟','signup'],['طرق الدفع','pay'],['برنامج الشركاء','partner'],['ما الدورات المتاحة؟','courses'],['اشتي اسجل','signup'],['السلام عليكم','welcome']])assert.equal(classify(s),goal);
 assert.match(guide('كم السعر',[['درس',100]]),/100/);
});
test('Practice draws from the available lesson',()=>{
 const lesson={content:'["نستخدم البيانات لدراسة سلوك العملاء والتنبؤ بالطلب."]'};
 const result=exercise(lesson);assert.equal(result.original,'البيانات');assert.ok(!result.question.includes(result.original));
});