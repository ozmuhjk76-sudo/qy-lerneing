import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceSheet,paymentFields,providerName,sendInvoice} from '../scripts/billing.js';
import {countries,tracks} from '../scripts/data.js';
test('all configured origins, local regions, providers and new tracks',()=>{
 const form=paymentFields({country:'YE-S',name_ar:'<tag>'});
 assert.match(form,/value="YE" selected/);
 assert.equal(new Set(countries.slice(0,-1).map(([c])=>c.split('-')[0])).size,249);
 assert.ok(['wu','mg','kuraimi'].every(p=>providerName(p)!==p));
 assert.ok(['DA','EC'].every(id=>tracks.some(t=>t.id===id)));
 assert.ok(!form.includes('<tag>'));
});
test('invoice contains all fields, no assumed amount, escapes identity and provider',()=>{
 const result=invoiceSheet({serial:3,member:'QY-000001',country:'YE',provider:'<tag>',full_name:'<tag>',status:'pending',issued:'2026-12-21',ordered:'2026-12-20',inviter:'QY-000002'});
 for (const label of ['الاسم','تاريخ الميلاد','الدولة','رقم العضوية','رقم عضوية الداعي','اسم عضوية الداعي','رقم الهاتف','نوع الهوية','رقم الهوية','QY-INV-000003','بانتظار توثيق المبلغ','لم يُوثّق الارتباط بعد'])assert.ok(result.includes(label),label);
 assert.ok(!result.includes('<tag>')&&!result.includes('50 USD'));
});
test('submission only sends form data to the authenticated RPC, excluding files and client status',async()=>{
 const initial=globalThis.fetch;
 try{
  globalThis.fetch=async (url,options)=>{
   assert.match(url,/rpc\/qy_submit_invoice$/);
   const {d}=JSON.parse(options.body);
   assert.equal(d.usd,50);assert.equal(d.provider,'mg');assert.ok(!('status' in d)&&!('receipt' in d));
   return new Response(null,{status:204});
  };
  await sendInvoice(new Map([['status','approved'],['provider','mg'],['receipt','fake']]),'test',50);
 }finally{globalThis.fetch=initial;}
});
