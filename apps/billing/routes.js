import {countries} from '../../scripts/data.js';
import {opts} from '../../scripts/ui.js';

export const locations=[['YE','اليمن'],...countries.slice(2,-1).map(x=>x.slice(0,2))];
const providers={ye_wallet:'محفظة يمنية',kuraimi:'بنك الكريمي',wu:'ويسترن يونيون',mg:'موني جرام'};
const international={ye_wallet:'Yemeni wallet',kuraimi:'Al Kuraimi Bank',wu:'Western Union',mg:'MoneyGram'};
const englishNames=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames('en',{type:'region'}):null;
export function providerName(p,english=false){
 return Object.hasOwn(providers,p)?(english?international:providers)[p]:p;
}
export function countryLabel(c,english=false){
 const name=locations.find(x=>x[0]===c)?.[1];
 return name&&english&&englishNames?englishNames.of(c):name;
}
export function receivingMethods(c){
 if(!countryLabel(c))return [];
 return c==='YE'?['kuraimi']:['wu','mg'];
}
export function receivingFields(en){
 const label=(a,b)=>en?b:a;
 const rows=locations.map(([code])=>[code,countryLabel(code,en)]);
 return `<div class="pair"><label class="field">${label('بلد الاستلام','Receiving country')}<select name="country" required>${opts([['',label('اختر الدولة','Choose country')],...rows])}</select></label>
 <label class="field">${label('وسيلة الاستلام','Receiving method')}<select name="method" required><option value="">${label('اختر الدولة أولاً','Choose country first')}</option></select></label></div>`;
}
export function wireReceiving(form,en){
 const {country,method}=form.elements;
 function refresh(){
  const available=receivingMethods(country.value);
  const rows=available.map(p=>[p,providerName(p,en)]);
  if(rows.length!==1)rows.unshift(['',en?'Select a method':'اختر وسيلة الاستلام']);
  method.innerHTML=opts(rows);
 }
 country.onchange=refresh;
 refresh();
}
