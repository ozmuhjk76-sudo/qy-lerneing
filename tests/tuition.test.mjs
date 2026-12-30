import test from 'node:test';
import assert from 'node:assert/strict';
import {providerName} from '../apps/billing/routes.js';
import {choice,collectPlan} from '../apps/billing/installments.js';
import {record,receipts} from '../apps/billing/desk.js';
import {requestCard} from '../apps/admissions/review.js';
import {invoiceSheet} from '../apps/billing/views.js';
test('payment modes and local transfer choice are independent', async()=>{
 assert.match(choice,/value="direct"/);assert.match(choice,/value="installment"/);
 assert.equal(providerName('ye_wallet'),'محفظة يمنية');
 assert.equal(await collectPlan(new Map([['payment_mode','direct']])),undefined);
 await assert.rejects(collectPlan(new Map([['payment_mode','installment'],['currency','USD'],['reported','100']])),/٣٠/);
 assert.match(invoiceSheet({plan_paid:0,serial:9}),/تقسيط/);
 assert.match(invoiceSheet({serial:10}),/دفع مباشر/);
});
test('direct approval needs a transfer reference, document-only approval does not',()=>{
 const r={identity:{latest_files:{}},status:'pending'};
 assert.doesNotMatch(requestCard(r),/payment_ref/);
 assert.match(requestCard({...r,course:'A'}),/payment_ref/);
 assert.doesNotMatch(requestCard({...r,course:'A',installments:true}),/payment_ref/);
});
test('admin summaries exclude reversed receipts, distinguish tuition and expenses and escape referral identifiers',()=>{
 const r={inviter:'<test>',collections:[
  {kind:'direct',usd:100,verification:0,active:true},{kind:'installment',usd:10,verification:20,active:true},
  {kind:'teaching',usd:50,verification:0,active:true},{kind:'direct',usd:100,verification:0,active:false}
 ]};
 const report=receipts([r]);
 for(const amount of [10,20,50,100])assert.ok(report.includes('$'+amount+'.00'));
 assert.doesNotMatch(report,/200.00/);assert.doesNotMatch(record(r),/<test>/);
});
test('manual reference action only appears for eligible historic receipts',async()=>{
 const {manualReference}=await import('../apps/billing/desk.js');
 const charge={historical:true,active:true,kind:'direct',provider:'kuraimi',usd:100};
 const render=(overrides={},currency='USD')=>manualReference({currency,reported:100,code:'qy0002',collections:[{...charge,...overrides}]});
 assert.match(render(),/data-reconcile/);
 for(const override of [{reference:'0001'},{active:false},{kind:'installment'},{provider:'ye_wallet'},{historical:false},{usd:30}])assert.equal(render(override),'');
 assert.equal(render({},'YER'),'');
});
