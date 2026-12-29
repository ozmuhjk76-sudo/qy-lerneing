import {esc,msg,feedback} from '../../scripts/ui.js';
import {token,rest,http} from '../../scripts/service.js';
import {BASE} from '../../scripts/config.js';
import {makeCourseFileLink} from '../../scripts/course-content.js';

export async function manage(op,d={},write=false){
 const r=await rest('rpc/'+(write?'qy_edit_material':'qy_management'),await token('admin'),'POST',{op,d});
 if(r?.error)throw Error(r.error);
 return r;
}
const names=['الموقف','الفكرة الأساسية','مثال محلول','جرّب مع مساعد ذكي','تطبيقك العملي','قارن إجابتك'];
const seq=n=>Array.from({length:n},(_,i)=>i);
export function unitFields(u){
 return `<fieldset class="stack"><legend>محتوى المحاضرة</legend>
 ${names.map((v,i)=>`<label class="field">${v}<textarea name="part${i}" rows="3" required maxlength="12000">${esc(u?.parts[i])}</textarea></label>`).join('')}
 </fieldset>${seq(3).map(i=>`<fieldset class="stack"><legend>سؤال ${i+1}</legend>
 ${seq(4).map(j=>`<label class="field">${j?'الخيار '+j:'نص السؤال'}<input name="q${i}_${j}" required maxlength="1600" value="${esc(u?.questions[i][j])}"></label>`).join('')}
 <label class="field">الإجابة الصحيحة<select name="a${i}">${seq(3).map(j=>`<option value="${j}" ${u?.solution[i]===j?'selected':''}>الخيار ${j+1}</option>`).join('')}</select></label></fieldset>`).join('')}`;
}
export function unitData(form){
 const read=k=>String(form.get(k)||'').trim();
 const parts=seq(6).map(i=>read('part'+i)),questions=seq(3).map(i=>seq(4).map(j=>read('q'+i+'_'+j))),solution=seq(3).map(i=>Number(form.get('a'+i)));
 if([...parts,...questions.flat()].some(v=>!v)||questions.some(q=>new Set(q.slice(1)).size!==3)||solution.some(a=>![0,1,2].includes(a)))throw Error('أكمل نص الدرس وضع ثلاثة خيارات مختلفة لكل سؤال.');
 return {parts,questions,solution};
}
function btn(op,id,title,danger=false){
 return `<button type="button" data-lib="${op}" data-key="${esc(id)}" class="btn outline ${danger?'danger':''}">${title}</button>`;
}
export function folder(data,active){
 const by=(list,key,value)=>list.filter(x=>x[key]===value);
 const asset=f=>`<div class="material"><b>${esc(f.file_name)}</b><p>${f.file_type==='video'?'فيديو':'PDF'} · ${esc(f.storage_provider)} · ${(f.file_size/1048576).toFixed(2)} MB</p><div class="actions">${btn('view',f.id,'معاينة')}${btn('rename_file',f.id,'تعديل الاسم')}${btn('remove_file',f.id,'إزالة من الدرس',true)}</div><div data-media></div></div>`;
 const lesson=l=>{
  const files=by(data.files,'lesson_id',l.id);
  return `<details ${active.lesson===l.id?'open':''}><summary>${l.position||l.sort_order} · ${esc(l.title)}<small>${files.length} ملف · ${l.attempted} متقدم للاختبار · ${l.passed} اجتازوا</small></summary>
  <div class="actions">${btn('preview',l.id,'معاينة الدرس')}${btn('lesson',l.id,'تعديل وإرفاق ملفات')}${btn('remove_lesson',l.id,'حذف الدرس',true)}</div>
  <div data-lesson></div>${files.map(asset).join('')||'<p>لا توجد ملفات مرتبطة بهذا الدرس.</p>'}</details>`;
 };
 const section=s=>{
  const lessons=by(data.lessons,'section_id',s.id);
  return `<details ${active.section===s.id?'open':''}><summary>${esc(s.title)}<small>${lessons.length} درس</small></summary><div class="actions">${btn('add_lesson',s.id,'إضافة درس')}${btn('section',s.id,'تعديل القسم')}${btn('remove_section',s.id,'حذف القسم',true)}</div>${lessons.map(lesson).join('')}</details>`;
 };
 return `<div class="library" data-library><div class="row"><h2>فهرس المقررات</h2>${btn('add_course','','إضافة دورة')}</div><p>${data.courses.length} دورات · ${data.sections.length} أقسام · ${data.lessons.length} درسًا · ${data.files.length} ملفًا</p><label class="field">ابحث في الدورات والأقسام والدروس والملفات<input type="search" data-search placeholder="عنوان أو اسم ملف"></label>${feedback}
 ${data.courses.map(c=>{
  const sections=by(data.sections,'course_id',c.id);
  return `<details ${active.course===c.id?'open':''}><summary>${esc(c.title)}<small>${c.is_published?'منشورة':'مسودة'} · ${esc(c.price_usd)} USD · ${sections.length} قسم · ${c.tracked?'اختبارات وشهادة':'مواد تعليمية'}</small></summary>
  <p>${esc(c.description)}</p><div class="actions">${btn('course',c.id,'إدارة الدورة')}${btn('add_section',c.id,'إضافة قسم')}${!c.is_published?btn('rename_course',c.id,'تعديل الاسم')+btn('remove_course',c.id,'حذف المسودة',true):''}</div>
  ${sections.map(section).join('')}</details>`;
 }).join('')}</div>`;
}
export function connect(root,data,navigate,refresh){
 const box=root.querySelector('[data-library]');
 const at=(a,id)=>a.find(x=>x.id===id);
 box.querySelector('[data-search]').oninput=e=>{
  const q=e.target.value.trim().toLowerCase();
  for(const item of box.querySelectorAll('details')){
   const match=item.textContent.toLowerCase().includes(q);
   item.hidden=!!q&&!match&&!item.parentElement.closest('details')?.querySelector('summary').textContent.toLowerCase().includes(q);
   item.open=!!q&&match;
  }
 };
 box.onclick=async e=>{
  const b=e.target.closest('[data-lib]');if(!b||b.disabled)return;
  const {lib:op,key:id}=b.dataset,f=at(data.files,id),l=at(data.lessons,id),s=at(data.sections,id)||at(data.sections,l?.section_id),c=at(data.courses,id)||at(data.courses,s?.course_id);
  const notice=box.querySelector('[role=status]');msg(notice,'');
  b.disabled=true;
  try{
   if(op==='view'){
    const host=b.closest('.material').querySelector('[data-media]');
    if(host.firstChild){host.replaceChildren();b.textContent='معاينة';return;}
    const url=await makeCourseFileLink(http,BASE,await token('admin'),f);
    const a=document.createElement('a');a.href=url;a.className='inline';a.target='_blank';a.rel='noreferrer noopener';a.textContent='فتح في نافذة جديدة';
    const player=document.createElement(f.file_type==='video'?'video':'iframe');
    player.title=f.file_name;player.src=url;player.controls=true;player.playsInline=true;player.referrerPolicy='no-referrer';
    host.append(a,player);b.textContent='إغلاق المعاينة';return;
   }
   if(op==='preview'){
    const host=b.closest('details').querySelector('[data-lesson]');
    if(host.firstChild){host.replaceChildren();b.textContent='معاينة الدرس';return;}
    const u=l.position?await manage('unit',{id}):null;
    host.innerHTML=`<article class="panel"><h3>${esc(l.title)}</h3><p>${esc(l.description)}</p>${u?u.parts.map((p,i)=>`<h4>${names[i]}</h4><p>${esc(p)}</p>`).join('')+'<h3>أسئلة الاختبار</h3>'+u.questions.map(([q,...a],i)=>`<p>${esc(q)}</p><ol>${a.map((v,j)=>`<li>${esc(v)}${u.solution[i]===j?' ✓':''}</li>`).join('')}</ol>`).join(''):''}</article>`;
    b.textContent='إغلاق المعاينة';return;
   }
   if(op.startsWith('rename_')){
    const title=prompt('الاسم الجديد',f?.file_name||c.title)?.trim();if(!title)return;
    await manage(op,{id,title},true);await refresh('تم تحديث الاسم.');return;
   }
   if(op.startsWith('remove_')){
    if(!confirm('تأكيد إزالة «'+(f?.file_name||l?.title||s?.title||c.title)+'»؟ '+(f?'سيُزال ارتباط الملف بالدرس ويظل الأصل في التخزين الخاص.':'لن تُحذف العناصر المرتبطة تلقائيًا.')))return;
    await manage(op,{id},true);await refresh('تمت الإزالة وحُفظ سجل العملية.',true);return;
   }
   await navigate({course:c?.id||'',section:s?.id||'',lesson:l?.id||''},op.replace('add_',''));
  }catch(error){msg(notice,error.message,true);notice.scrollIntoView({block:'center'});}
  finally{b.disabled=false;}
 };
}
