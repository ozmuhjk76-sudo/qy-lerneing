import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionRows,totals,csv} from '../apps/billing/collections.js';
import {guide,officialAnswer} from '../apps/staff/tools.js';
import {invoiceSheet} from '../apps/billing/views.js';
const row={kind:'installment',active:true,provider:'ye_wallet',confirmed:'2026-12-30T22:00:00Z',usd:10,verification:20,reference:'1234'};
const fixture=[{code:'QY0002',name:'Private Name',inviter:'qy0001',collections:[
 row,{...row,usd:14.95,verification:0},{...row,usd:0.05,verification:0},
 {...row,kind:'teaching',usd:50,verification:0},{...row,active:false,usd:100}
]},{code:'qy0003',inviter:'qy0001',collections:[{...row,kind:'direct',usd:100,verification:0,reference:null}]}];
test('count students once and calculate USD cents without counting verifier fees twice',()=>{
 const entries=collectionRows(fixture);
 assert.deepEqual(totals(entries),{students:2,tuition:12500,teaching:5000,verification:2000,missing:1,total:19500});
 const linked=entries.filter(x=>x.inviter==='qy0001');
 assert.equal(totals(linked).teaching,0);assert.equal(linked.length,4);
});
test('Arabic spreadsheet excludes identity, bank references and arbitrary formula strings',()=>{
 const content=csv(collectionRows([...fixture,{code:'=CMD',inviter:'=CMD',collections:[{...row,provider:'=CMD'}]}]));
 assert.ok(content.startsWith('\uFEFF'));assert.match(content,/31\/12\/2026/);
 assert.doesNotMatch(content,/Private Name|1234|CMD/);
 assert.match(content,/qy0002/);assert.match(content,/غير مسجل/);
});
test('invoice shows remaining course balance and verification once',()=>{
 const report=invoiceSheet({usd:100,plan_paid:25});
 assert.match(report,/75\.00/);assert.match(report,/120\.00/);
});
for(const [question,answer] of [
 ['كيف ادفع عبر محفظة يمنية؟',/الكريمي/],['اشتي اقسط من السعودية',/لا تحوّل/],
 ['أنا خارج اليمن كيف أدفع؟',/لا تحوّل/],['كم القسط؟',/١٢٠/],
 ['كم رسوم التدريس؟',/٥٠/],['هل ينفع تقسيط للمدرس؟',/كامل/],
 ['بكم الكورس؟',/١٠٠/],['هل الشهادة معتمدة؟',/إتمام/],
 ['اشتي اجرب قبل ما اسجل',/مجاني/],['ايش عمولة الشركاء؟',/متوقفة/],
 ['كم أدفع للدورة؟',/١٠٠/],['طرق الدفع',/السند/],['اسم المستفيد',/حسابك/]
])test('reception — '+question,()=>{
 assert.match(officialAnswer(question),answer);
 assert.match(guide(question,[]),answer);
});
test('leave general conversation to the model when selected',()=>assert.equal(officialAnswer('مرحبا كيف كان العمل اليوم؟'),''));
