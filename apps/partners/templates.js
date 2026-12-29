import {esc,ic} from '../../scripts/ui.js';

const numbers=new Intl.NumberFormat('ar-YE-u-nu-arab');
const dates=new Intl.DateTimeFormat('ar-YE-u-nu-arab',{dateStyle:'medium',timeZone:'Asia/Aden'});
export const num=value=>numbers.format(Number(value)||0);
export const sideLabel=side=>side==='right'?'اليمين':'اليسار';

const icons={
  branch:'<path d="M12 6v5M5 17v-6h14v6"/><circle cx="12" cy="4" r="2"/><rect x="2.5" y="17" width="5" height="4" rx="1"/><rect x="16.5" y="17" width="5" height="4" rx="1"/>',
  coins:'<ellipse cx="10" cy="6" rx="7" ry="3"/><path d="M3 6v4c0 1.7 3 3 7 3s7-1.3 7-3V6M3 10v4c0 1.7 3 3 7 3m1-2c.7 1.2 3.4 2 6 2 2.8 0 5-1 5-2s-2.2-2-5-2m-6 2v4c0 1 2.7 2 6 2 2.8 0 5-1 5-2v-4"/>',
  link:'<path d="m10 14 4-4m-6.5 2-2.3 2.3a3.7 3.7 0 0 0 5.2 5.2l3.5-3.5m-3.2-8 3.4-3.4a3.7 3.7 0 0 1 5.2 5.2L17 12"/>',
  history:'<path d="M3 11a9 9 0 1 1 2.3 7M3 5v6h6m3-4v6l4 2"/>',
  enter:'<path d="M14 5l-7 7 7 7m-7-7h14"/>',
  crown:'<path d="m3 8 4 3 5-7 5 7 4-3-2 10H5zM6 21h12"/>'
};
export const symbol=(name,n=22)=>icons[name]?`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`:ic(name,n);

function illustration(){
  return `<figure class="network-figure" aria-label="أنت في أعلى الشجرة، وتحتك عضوان. لكل عضو فرع أيمن وفرع أيسر.">
    <div class="network-print" aria-hidden="true">
      <svg class="network-lines" viewBox="0 0 400 170" preserveAspectRatio="none" fill="none"><g stroke="currentColor" stroke-width="2"><path d="M200 30V52Q200 58 194 58H107Q100 58 100 65V92M200 52Q200 58 206 58H293Q300 58 300 65V92M100 96v20H50v30m50-30h50v30m150-50v20h-50v30m50-30h50v30"/></g></svg>
      <span class="print-node crown">${symbol('crown',18)} أنت</span><span class="print-node pr">اليمين</span><span class="print-node pl">اليسار</span>
      ${[12.5,37.5,62.5,87.5].map(pos=>`<i class="print-leaf" style="left:${pos}%">${ic('user',14)}</i>`).join('')}
    </div><figcaption>نموذج التفرّع حتى المستوى الثاني</figcaption>
  </figure>`;
}
export function entranceHero(){
  return `<section class="net-hero"><div class="net-lead"><p class="net-eyebrow">${symbol('branch',18)} برنامج شركاء أكاديمية QY</p>
    <h1>مكتب الشركاء</h1><p>تابع المبيعات التعليمية في فرعيك، وراجع نقاطك ومحفظتك من مكان واحد.</p>
    <div class="net-actions"><button type="button" class="btn gold" data-jump="partner-login">دخول الشركاء ${symbol('enter',17)}</button><button type="button" class="net-quiet" data-jump="level-plan">طريقة احتساب العمولة</button></div></div>${illustration()}</section>`;
}

export function planExplorer(){
  return `<section id="level-plan" class="net-panel net-plan" tabindex="-1" aria-labelledby="plan-title">
    <div class="net-heading"><span class="net-icon">${symbol('branch')}</span><div><h2 id="plan-title">كيف تُحتسب العمولة؟</h2><p>محاكاة فقط. يُحتسب 30 دولارًا لكل مستوى مكتمل من المبيعات المعتمدة. الصرف بالدولار غير مفعّل.</p></div></div>
    <p>اختر مستوى لترى عدد مشتريات الدورات المعتمدة اللازمة في كل فرع، وإجمالي العمولة حتى ذلك المستوى.</p>
    <div class="level-switch" role="group" aria-label="اختر مستوى المثال">${[1,2,3].map(n=>`<button type="button" data-level="${n}" aria-pressed="${n===1}">المستوى ${num(n)}</button>`).join('')}</div>
    <div class="plan-out" aria-live="polite"><div class="plan-sides"><span>الفرع الأيمن <strong data-plan-side>١</strong></span><span>الفرع الأيسر <strong data-plan-side>١</strong></span></div><div class="plan-reward"><span>إجمالي العمولة في هذا المثال</span><b><span data-plan-reward>٣٠</span> <small>دولار أمريكي</small></b></div></div>
    <p class="net-note">قدّم طلبك من بوابة الطالب وأكّد بريدك. تتطلب الشراكة اعتماد 100 دولار للدورة وموافقة الإدارة. لا تُمنح عمولة للتسجيل أو الشراء الشخصي. يعتمد الاستحقاق على مبيعات تعليمية موثّقة وصافي الإيراد، وتُعكس النقاط عند الاسترداد.</p>
  </section>`;
}

export function wirePlan(el){
  const plan=el.querySelector('#level-plan');
  plan?.querySelector('.level-switch').addEventListener('click',event=>{
    const choice=event.target.closest('[data-level]');if(!choice)return;
    const level=Number(choice.dataset.level);
    plan.querySelectorAll('[data-level]').forEach(b=>b.setAttribute('aria-pressed',String(b===choice)));
    plan.querySelectorAll('[data-plan-side]').forEach(n=>n.textContent=num(2**level-1));
    plan.querySelector('[data-plan-reward]').textContent=num(30*level);
  });
}
export function historyRows(list){
  return list.map(entry=>{
    const positive=entry.amount>0;
    return `<li><span class="entry-mark ${positive?'':'debit'}">${symbol(positive?'coins':'history',18)}</span><div><strong>${positive?'استحقاق':'تسوية'} المستوى ${num(entry.level)}</strong><small>${entry.code?'<bdi>'+esc(entry.code)+'</bdi> · ':''}${dates.format(new Date(entry.at))}</small></div><b class="entry-amount ${positive?'':'debit'}"><bdi>${positive?'+':'−'}${num(Math.abs(entry.amount))}</bdi> <small>ر.ي</small></b></li>`;
  }).join('');
}
export function pager(prefix,page,total,size){
  if(total<=size)return '';
  return `<div class="net-pager"><button type="button" class="btn outline" data-page="${prefix}" data-number="${page-1}" ${page===0?'disabled':''}>السابق</button><span>صفحة ${num(page+1)} من ${num(Math.ceil(total/size))}</span><button type="button" class="btn outline" data-page="${prefix}" data-number="${page+1}" ${(page+1)*size>=total?'disabled':''}>التالي</button></div>`;
}
