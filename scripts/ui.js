const paths={
 search:'<circle cx="10.5" cy="10.5" r="6.6"/><path d="m16 16 5 5"/>',user:'<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 book:'<path d="M3 5c4-1 6-.5 9 1.5 3-2 5-2.5 9-1.5v13.5c-4-1-6-.5-9 1.5-3-2-5-2.5-9-1.5zM12 6.5V20"/>',
 cpu:'<rect x="5.5" y="5.5" width="13" height="13" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
 pen:'<path d="m4 20 3-9 10-7 3 3-7 10-9 3Zm0 0 7-7M14 6l4 4"/><circle cx="12" cy="12" r="1.2"/>',bag:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12c5 3 13 3 18 0"/>',
 megaphone:'<path d="m3 10 4-1 12-5v15L7 14l-4-1zm4 4 1.5 6h3L10 15M7 9v5"/>',down:'<path d="m6 9 6 6 6-6"/>',chev:'<path d="m15 6-6 6 6 6"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
 shield:'<path d="m12 2 8 4v5c0 5-3 8-8 11-5-3-8-6-8-11V6z"/><path d="m8 12 3 3 5-6"/>',team:'<circle cx="8" cy="8" r="3"/><path d="M2 20a6 6 0 0 1 12 0m1-15a3 3 0 0 1 0 6m1 3a6 6 0 0 1 5 6"/>',check:'<path d="m4 13 5 5L21 6"/>',cap:'<path d="m2 9 10-5 10 5-10 5zM6 11v6c4 3 8 3 12 0v-6M22 9v6"/>'
};
export const ic=(s,n=20)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[s]||''}</svg>`;
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const link=(url,title,theme='primary',symbol='')=>`<a href="${esc(url)}" class="btn ${theme}">${symbol?ic(symbol):''}${esc(title)}</a>`;
export const kicker=s=>`<p class="kicker"><i></i>${esc(s)}</p>`;
export const crumb=(name,parent='')=>`<nav class="crumb" aria-label="مسار الصفحة"><a href="/#home">الرئيسية</a>${ic('chev',14)}${parent?'<a href="/#catalog">المسارات</a>'+ic('chev',14):''}<span>${esc(name)}</span></nav>`;
export const opts=(data,selected)=>data.map(v=>{const [k,label]=Array.isArray(v)?v:[v,v];return `<option value="${esc(k)}" ${k===selected?'selected':''}>${esc(label)}</option>`;}).join('');
export const field=(label,name,type='text',extra='required')=>`<label class="field"><span>${esc(label)}</span><input name="${name}" type="${type}" ${extra}></label>`;
export const pass=(label,name='password',mode='current-password',extra='')=>`<label class="field"><span>${label}</span><span class="password"><input type="password" name="${name}" autocomplete="${mode}" dir="auto" required ${extra}><button type="button" data-password aria-label="إظهار كلمة المرور" aria-pressed="false">${ic('eye')}</button></span></label>`;
export const feedback='<p class="feedback" role="status" aria-live="polite"></p>';
export function msg(el,s,error=false){if(!el)return;el.textContent=s;el.classList.toggle('error',error);}
export function bind(form,handler){form.onsubmit=async e=>{e.preventDefault();if(form.dataset.busy||!form.reportValidity())return;const b=e.submitter||form.querySelector('button[type=submit]'),out=form.querySelector('[role=status]');form.dataset.busy='1';if(b)b.disabled=true;msg(out,'جارٍ تنفيذ الطلب…');try{await handler(new FormData(form),out);}catch(err){msg(out,err.message,true);}finally{delete form.dataset.busy;if(b)b.disabled=false;}};}
export function auth(title,intro,body,role='student'){
 const copy={student:['QY ACADEMY','مسارك في مكان واحد.','من بطاقة العضوية إلى دورتك القادمة، تابع رحلتك التعليمية في أكاديمية QY.','cap'],partner:['QY NETWORK','شركاء نشر المعرفة.','بوابة مستقلة لأعضاء برنامج الشراكة في أكاديمية QY.','team'],admin:['QY MANAGEMENT','إدارة القبول الأكاديمي.','طلبات التسجيل ووثائق الاشتراك في مكان واحد.','shield']}[role];
 return `<section class="container page">${crumb(title)}<div class="auth-layout"><div class="auth-form">${kicker(copy[0])}<h1>${title}</h1><p class="intro">${intro}</p>${body}</div><aside class="auth-art ${role}"><div>${ic(copy[3],34)}<h2>${copy[1]}</h2><p>${copy[2]}</p></div></aside></div></section>`;
}
export const loading='<div class="loading" role="status">جارٍ تحميل حسابك…</div>';

export function guidedEmailField(partner=false){
 const id=partner?'partner-email-help':'signup-email-help';
 const label=partner?'بريد حساب الطالب':'البريد الإلكتروني';
 const hint=partner?'استخدم البريد نفسه الذي سجّلت به في الدورة، مثل name@example.com':'اكتب بريدك كاملاً، مثل name@example.com';
 return field(label,'email','email','dir="ltr" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" inputmode="email" required placeholder="name@example.com" aria-describedby="'+id+'"')+
  '<small id="'+id+'" data-email-help aria-live="polite">'+hint+'</small>';
}
export function guideEmail(form){
 const input=form.elements.email;
 const hint=form.querySelector('[data-email-help]');
 const example=hint.textContent;
 function update(show){
  input.setCustomValidity('');
  const v=input.value;
  let error='';
  if(!v)error='أدخل البريد الإلكتروني الذي تستخدمه.';
  else if(!v.includes('@'))error='أضف علامة @ واسم مزوّد البريد، مثل name@example.com';
  else if(v.startsWith('@')||v.indexOf('@')!==v.lastIndexOf('@'))error='اكتب اسم البريد ثم علامة @ واحدة، مثل name@example.com';
  else if(v.endsWith('@'))error='أكمل العنوان بعد علامة @. إذا كنت تستخدم Gmail فاكتب gmail.com';
  else if(input.validity.typeMismatch)error='راجع كتابة العنوان وأزل أي مسافة داخله، مثل name@example.com';
  const visible=show&&Boolean(error);
  input.setAttribute('aria-invalid',String(visible));
  hint.textContent=visible?error:example;
  hint.classList.toggle('error',visible);
  hint.classList.toggle('feedback',visible);
  if(visible)input.setCustomValidity(error);
 }
 function clean(){
  // Strip only invisible direction and zero-width marks introduced by clipboard text.
  const value=input.value.replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu,'').trim();
  if(value!==input.value)input.value=value;
  update(false);
 }
 input.addEventListener('input',event=>{if(!event.isComposing)clean();});
 input.addEventListener('compositionend',clean);
 input.addEventListener('change',clean);
 input.addEventListener('blur',()=>update(Boolean(input.value)));
 input.addEventListener('invalid',()=>update(true));
 form.addEventListener('reset',()=>update(false));
}
