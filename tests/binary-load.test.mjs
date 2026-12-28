import assert from 'node:assert/strict';
import test from 'node:test';
// Deterministic projection only. Each free binary slot below N partners receives a retail customer.
// Amounts in YER. No real payments or database writes.
function model(n,gross,cost,pct){
 const nodes=Array.from({length:n+1},()=>({legs:[[],[]],stage:0}));
 const budget=Math.floor((gross-cost)*pct/100),customers=[];
 let spend=0,points=0,blocked=0,events=0;
 for(let id=n+1;id<=2*n+1;id++){
  const sale={used:0,order:id};customers.push(sale);
  for(let child=id;child>1;child=Math.floor(child/2)){
   const owner=nodes[Math.floor(child/2)];
   const {legs,stage}=owner;
   legs[child%2].push({sale,spent:false});points++;
   if(stage===2)continue;
   const size=stage+1,charge=14000/(size*2);
   if(legs.some(l=>l.length<(stage===0?1:3)))continue;
   const chosen=legs.flatMap(l=>l.filter(p=>!p.spent&&p.sale.used+charge<=budget).slice(0,size));
   if(chosen.length!==size*2){blocked++;continue;}
   chosen.forEach(p=>{p.spent=true;p.sale.used+=charge;});
   owner.stage++;events++;spend+=14000;
  }
 }
 const net=(gross-cost)*customers.length,cap=customers.length*budget;
 assert.equal(spend,customers.reduce((t,c)=>t+c.used,0));
 assert.ok(customers.every(c=>c.used<=budget)&&spend<=cap&&cap<=net);
 return {n,sales:customers.length,points,pct,events,spend,net,cap,unallocated:net-spend,blockedAttempts:blocked};
}
for(const n of [100,1000,10000])test('financial projection '+n,()=>{
 const low=model(n,25000,5000,25),middle=model(n,25000,5000,40),high=model(n,25000,5000,70);
 assert.equal(low.spend,0);assert.ok(middle.spend>0);assert.ok(high.spend>=middle.spend);
 for(const r of [low,middle,high])console.log(JSON.stringify(r));
});
