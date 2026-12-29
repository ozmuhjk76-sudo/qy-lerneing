import test from 'node:test';
import assert from 'node:assert/strict';
import {canEnroll,enrollmentState} from '../apps/partners/enroll.js';

const paid={state:'pending',code:'qy0002',eligible:true,registered:false,activated:false};
test('The owner is reserved and unpaid students have no registration action',()=>{
 assert.equal(canEnroll(paid),true);
 for(const values of [{state:'rejected'},{state:null},{code:'qy0001'},{eligible:false},{eligible:null},{activated:true},{registered:true}]){
  assert.equal(canEnroll({...paid,...values}),false);
 }
});
test('Distinguish manager enrollment, personal credential setup and refund',()=>{
 const enrolled={...paid,registered:true};
 assert.match(enrollmentState(enrolled),/انتظار/);
 assert.match(enrollmentState({...enrolled,activated:true}),/مفعّل/);
 assert.match(enrollmentState({...enrolled,activated:true,eligible:false}),/موقوف/);
});
