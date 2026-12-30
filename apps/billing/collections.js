import {esc} from '../../scripts/ui.js';
import {providerName} from './routes.js';

const labels={direct:'دفع مباشر',installment:'قسط',teaching:'تدريس'};
const cents=n=>Math.round(Number(n||0)*100);
const usd=n=>(n/100).toFixed(2);
const member=value=>/^qy\d+$/i.test(String(value))?String(value).toLowerCase():'';
const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
export function collectionRows(members){
 return members.flatMap(r=>(r.collections||[]).filter(c=>c.active).map(c=>({
  code:member(r.code),inviter:c.kind==='teaching'?'':member(r.inviter),
  kind:c.kind,provider:c.provider,confirmed:c.confirmed,amount:cents(c.usd),fee:cents(c.verification),
  missing:!c.reference
 })));
}
export function totals(entries){
 const students=new Set();
 let tuition=0,teaching=0,verification=0,missing=0;
 for(const x of entries){
  if(x.kind==='teaching')teaching+=x.amount;
  else{tuition+=x.amount;if(x.code)students.add(x.code);}
  verification+=x.fee;
  if(x.missing)missing++;
 }
 return {students:students.size,tuition,teaching,verification,missing,total:tuition+teaching+verification};
}
export function csv(entries){
 const data=[['العضوية','الداعي للدورة','تاريخ الاعتماد بتوقيت عدن','النوع','الوسيلة','الرسوم USD','التحقق USD','المجموع USD','مرجع الحوالة']];
 const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Aden'});
 for(const x of entries){
  const method=['kuraimi','ye_wallet','wu','mg'].includes(x.provider)?providerName(x.provider):'أخرى';
  data.push([x.code,x.inviter,date.format(new Date(x.confirmed)),labels[x.kind]||'أخرى',method,usd(x.amount),usd(x.fee),usd(x.amount+x.fee),x.missing?'غير مسجل':'مسجل']);
 }
 return '\uFEFF'+data.map(row=>row.map(quote).join(',')).join('\r\n');
}
export function mountCollections(root,members){
 const all=collectionRows(members);
 const inviters=[...new Set(all.map(x=>x.inviter).filter(Boolean))].sort();
 root.innerHTML=`<div class="row"><h2>كشف المقبوضات</h2><button type="button" class="btn outline" data-export>تنزيل CSV</button></div>
 <div class="pair"><label class="field">رقم الداعي للدورة<select data-inviter><option value="">جميع التحصيلات</option>${inviters.map(k=>'<option>'+esc(k)+'</option>').join('')}<option value="-">دورات دون داعٍ</option></select></label>
 <label class="check"><input type="checkbox" data-missing>بلا مرجع حوالة فقط</label></div>
 <div class="stack" data-summary aria-live="polite"></div>
 <small>يشمل الكشف القيود المعتمدة فقط. عند اختيار داعٍ تظهر دفعات الدورات المرتبطة به، دون اشتراكات التدريس. هذه مبالغ حصلتها المنصة ولا تمثل عمولة أو ربحًا صافيًا. الملف يخلو من الأسماء والهواتف ومراجع الحوالات.</small>`;
 const filter=root.querySelector('[data-inviter]'),missing=root.querySelector('[data-missing]'),download=root.querySelector('[data-export]');
 let entries;
 function render(){
  entries=all.filter(x=>(!filter.value||x.kind!=='teaching'&&(x.inviter||'-')===filter.value)&&(!missing.checked||x.missing));
  const t=totals(entries);
  download.disabled=!entries.length;
  root.querySelector('[data-summary]').innerHTML=`<p>${entries.length} عملية معتمدة · ${t.students} طالب · ${t.missing} دون مرجع مسجل</p>
   <div class="metrics">${[['إجمالي المقبوضات',t.total],['رسوم الدورات',t.tuition],['رسوم التدريس',t.teaching],['مخصص التحقق',t.verification]].map(([label,n])=>'<div class="kpi"><span>'+label+'</span><strong dir="ltr">$'+usd(n)+'</strong></div>').join('')}</div>`;
 }
 filter.onchange=missing.onchange=render;
 download.onclick=()=>{
  if(!entries.length)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv(entries)],{type:'text/csv;charset=utf-8'}));
  a.download='QY-collections-'+(member(filter.value)||'report')+'.csv';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 };
 render();
}
