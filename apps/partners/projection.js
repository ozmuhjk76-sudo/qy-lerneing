// Hypothetical external customer in each open leaf of a breadth-first binary tree.
// Iterate in booking order, charging each sale from nearest parent to root.
// Keeping the first affordable candidates is safe because spent amounts never decrease.
export function project(n,gross,cost,pct,reserve,cfg){
 const a=Number(cfg.first_n),b=Number(cfg.second_n),p=Number(cfg.first_pay),q=Number(cfg.second_pay);
 if(![100,1000,10000].includes(n)||![a,b,p,q,gross,cost,pct,reserve].every(Number.isSafeInteger)
  ||a<1||a>100||b<=a||b>500||p<=0||q<=0||p>1e9||q>1e9||p%(2*a)||q%(2*(b-a))
  ||gross<1||gross>1e9||cost<0||cost>1e9||pct<0||pct>99||reserve<0||reserve>1e12)throw RangeError('Check scenario');
 const limit=Math.floor(Math.max(0,gross-cost)*pct/100);
 const stages=[{count:a,charge:p/(2*a),pay:p},{count:b-a,charge:q/(2*(b-a)),pay:q}];
 const partners=Array.from({length:n+1},()=>({stage:0,legs:[[],[]],counts:[0,0]}));
 const sales=n+1,spent=new Float64Array(sales);
 let payouts=0,first=0,second=0;
 for(let k=0;k<sales;k++){
  for(let child=n+1+k;child>1;child=Math.floor(child/2)){
   const owner=partners[Math.floor(child/2)],side=child%2;
   owner.counts[side]++;
   if(owner.stage>=2)continue;
   owner.legs[side].push(k);
   while(owner.stage<2){
    const {count,charge,pay}=stages[owner.stage];
    if(limit<charge)break;
    const pair=owner.legs.map(leg=>{
     const selected=[];
     for(const sale of leg){
      if(spent[sale]+charge<=limit)selected.push(sale);
      if(selected.length===count)break;
     }
     return selected;
    });
    if(pair.some(list=>list.length<count))break;
    for(const list of pair)for(const sale of list)spent[sale]+=charge;
    for(const i of [0,1]){
     const used=new Set(pair[i]);
     owner.legs[i]=owner.legs[i].filter(s=>!used.has(s));
    }
    if(owner.stage===0)first++;else second++;
    payouts+=pay;owner.stage++;
   }
  }
 }
 const net=(gross-cost)*sales,budget=limit*sales;
 if(spent.some(x=>x>limit)||spent.reduce((s,x)=>s+x,0)!==payouts)throw Error('Cap invariant');
 const potential=partners.reduce((sum,x)=>{
  const volume=Math.min(...x.counts);
  return sum+(volume>=a?p:0)+(volume>=b?q:0);
 },0);
 return {n,sales,limit,budget,net,first,second,payouts,unfunded:potential-payouts,
  remaining:net-payouts-reserve,worst:net-budget-reserve};
}
