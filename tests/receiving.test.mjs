import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../apps/partners/projection.js';
import {locations,receivingMethods,providerName,receivingFields,wireReceiving} from '../apps/billing/routes.js';

test('All destinations follow the configured remittance pairs',()=>{
 assert.equal(new Set(locations.map(([code])=>code)).size,249);
 assert.equal(locations.reduce((count,[code])=>count+receivingMethods(code).length,0),497);
 assert.deepEqual(receivingMethods('YE'),['kuraimi']);
 for(const [code] of locations.slice(1))assert.deepEqual(receivingMethods(code),['wu','mg']);
 assert.deepEqual(receivingMethods('XX'),[]);
 assert.match(receivingFields(true),/Receiving country/);
 assert.equal(providerName('mg',true),'MoneyGram');
 assert.equal(providerName('kuraimi'),'بنك الكريمي');
});
test('Changing payout country removes incompatible choices',()=>{
 const country={value:'YE'},method={};
 wireReceiving({elements:{country,method}},false);
 assert.match(method.innerHTML,/الكريمي/);
 country.value='SA';country.onchange();
 assert.match(method.innerHTML,/ويسترن يونيون/);
 assert.match(method.innerHTML,/موني جرام/);
 assert.doesNotMatch(method.innerHTML,/الكريمي/);
});
const rules={first_n:1,second_n:3,first_pay:14000,second_pay:14000};
for(const [n,expected] of [[100,1386000],[1000,13986000],[10000,139986000]])test('Shared cap at '+n+' partners',()=>{
 const r=project(n,50000,10000,40,5000,rules);
 assert.equal(r.payouts,expected);
 assert.equal(r.sales,n+1);
 assert.equal(r.net,40000*(n+1));
 assert.equal(r.first*14000+r.second*14000,expected);
 assert.equal(r.remaining,r.net-expected-5000);
 assert.equal(r.worst,r.net-r.budget-5000);
 assert.ok(r.remaining>=r.worst&&r.unfunded>0);
 assert.equal(project(n,50000,10000,0,0,rules).payouts,0);
});
test('No funding with a loss, incorrect inputs rejected, thresholds editable',()=>{
 const loss=project(100,1000,1100,80,100,rules);
 assert.equal(loss.payouts,0); assert.equal(loss.remaining,-10200);
 assert.throws(()=>project(100,1,0,100,0,rules));
 assert.throws(()=>project(100,1,0,40,0,{...rules,first_pay:3}));
 assert.ok(project(100,50000,10000,40,0,{...rules,second_n:5}).second>0);
});
