import test from 'node:test';
import assert from 'node:assert/strict';
import {studentFees,ledger,choice,collectPlan} from '../apps/billing/installments.js';
import {requestCard} from '../apps/admissions/review.js';
import {invoiceSheet} from '../apps/billing/views.js';
const plan={paid:10,started:'2026-12-01T15:00:00Z',until:'2026-12-15T15:00:00Z',proofs:[]};
const render=p=>studentFees({plan:p,holds:{}},{status:'approved'});
test('Late students can submit payment while waiting for manual restart',()=>{
 assert.match(render({...plan,expired:true}),/pay-part/);
 assert.match(render({...plan,restart:true}),/بانتظار إعادة التنشيط/);
 assert.match(render({...plan,paid:92}),/max="8.00"/);
 assert.doesNotMatch(render({...plan,paid:100}),/pay-part/);
 assert.doesNotMatch(render({...plan,proofs:[{submitted:plan.started,state:'pending',tuition:15,verification:0}]}),/pay-part/);
});
test('Installments require separate guarantee and correctly priced first payment',async()=>{
 for(const name of ['guarantor_id','guarantee','location_file','agreed'])assert.ok(choice.includes('name="'+name+'"'));
 await assert.rejects(collectPlan(new Map([['split','yes'],['currency','USD'],['reported','10']])),/٣٠/);
 assert.equal(await collectPlan(new Map()),undefined);
 assert.equal(ledger(plan).match(/<li>/g).length,6);
});
test('Approval moves to the payments desk and statements separate verification',()=>{
 const html=requestCard({member:'qy0002',identity:{latest_files:{}},status:'pending',installments:true,course:'A'});
 assert.match(html,/payments\?member=qy0002/);assert.doesNotMatch(html,/data-status="approved"/);
 assert.match(invoiceSheet({plan_paid:25,usd:100}),/25.00 دولار · رسوم التحقق/);
});
