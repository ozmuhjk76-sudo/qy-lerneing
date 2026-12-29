import {manage,unitData,unitFields,folder,connect} from './library.js';
import {lessonStorage} from '../../scripts/course-content.js';
import {field,opts,feedback,bind,msg,esc} from '../../scripts/ui.js';
import {token,rest,http} from '../../scripts/service.js';
import {tracks,BASE_TUITION} from '../../scripts/data.js';

const fields={
 course:['qy_courses','id,title,specialty,description,price_usd,is_published','title'],
 section:['qy_course_sections','id,course_id,title,sort_order','sort_order.asc,title.asc'],
 lesson:['qy_course_lessons','id,section_id,title,description,duration_seconds,sort_order','sort_order.asc,title.asc']
};
export function contentPayload(kind,data,{id='',parent=''}={}){
 const title=String(data.get('title')||'').trim();
 const description=String(data.get('description')||'').trim();
 const count=k=>{const value=String(data.get(k)||'0'); if(!/^\d{1,7}$/.test(value))throw Error('أدخل ترتيبًا أو مدة صحيحة.');return Number(value);};
 if((kind!=='course'||!id)&&(!title||title.length>150))throw Error('أدخل عنوانًا من ١ إلى ١٥٠ حرفًا.');
 if(description.length>2000)throw Error('الوصف أطول من الحد المسموح.');
 if(kind==='course'){
  const price=Number(data.get('price')??BASE_TUITION);
  if(!Number.isFinite(price)||price<=0||price>99999||Math.abs(price*100-Math.round(price*100))>0.000001)throw Error('أدخل ثمناً صحيحاً بالدولار.');
  if(id)return {description,price_usd:price};
  const specialty=String(data.get('specialty')||'');
  if(!tracks.some(t=>t.id===specialty))throw Error('اختر مسارًا معتمدًا.');
  return {title,specialty,description,price_usd:price,is_published:false};
 }
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(parent))throw Error('اختر العنصر الأعلى أولاً.');
 if(kind==='section')return {title,sort_order:count('sort_order'),...(!id?{course_id:parent}:{})};
 if(kind==='lesson')return {title,description,sort_order:count('sort_order'),duration_seconds:count('duration_seconds'),...(!id?{section_id:parent}:{})};
 throw Error('نوع محتوى غير معروف.');
}

const uploadTypes={'application/pdf':['pdf','pdf'],'video/mp4':['video','mp4'],'video/webm':['video','webm']};
export async function identifyUpload(file,large=false){
 const spec=uploadTypes[file?.type];
 if(!spec||!file.size||file.size>(large?512:6)*1024*1024)throw Error(large?'اختر PDF أو MP4 أو WebM حتى ٥١٢ ميغابايت.':'اختر PDF أو MP4 أو WebM حتى ٦ ميغابايت.');
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const has=(at,values)=>values.every((n,i)=>bytes[at+i]===n);
 const valid=file.type==='application/pdf'?has(0,[37,80,68,70,45]):file.type==='video/mp4'?has(4,[102,116,121,112]):has(0,[26,69,223,163]);
 if(!valid)throw Error('نوع الملف لا يطابق محتواه.');
 return spec;
}

export async function publishCourse(rest,access,course){
 if(!access||!course?.id||course.is_published)throw Error('اختر مسودة دورة أولاً.');
 if(!course.title||!tracks.some(t=>t.id===course.specialty))throw Error('اختر دورة ضمن مسار معتمد.');
 const filter='?id=eq.'+encodeURIComponent(course.id);
 const rows=await rest('qy_courses'+filter+'&select=id,qy_course_sections(qy_course_lessons(qy_course_files(id)))',access);
 const hasFile=rows?.[0]?.qy_course_sections?.some(s=>s.qy_course_lessons?.some(l=>l.qy_course_files?.length));
 if(!hasFile)throw Error('أضف درسًا وفيه ملف قبل نشر الدورة.');
 const result=await rest('qy_courses'+filter+'&is_published=eq.false',access,'PATCH',{is_published:true});
 if(result?.length!==1||result[0].is_published!==true)throw Error('تغيّرت حالة الدورة. حدّث الصفحة وتحقق.');
}

export async function mountContentAdmin(root){
 let course='',section='',lesson='',revision=0,busy=false;
 const ids=()=>({course,section,lesson});
 const set=(kind,id)=>{if(kind==='course'){course=id;section='';lesson='';}else if(kind==='section'){section=id;lesson='';}else lesson=id;};
 const get=async(kind,t,parent)=>{const [table,select,order]=fields[kind];if(kind!=='course'&&!parent)return [];
  const fk=kind==='section'?'course_id':'section_id';
  return await rest(table+'?select='+select+'&order='+order+(parent?'&'+fk+'=eq.'+encodeURIComponent(parent):''),t);
 };
 const markup=(kind,label,rows,row)=>{
  const sel='<select name="pick" aria-label="'+label+'">'+opts([['','إضافة '+label],...rows.map(v=>[v.id,v.title])],row?.id||'')+'</select>';
  const input=(name,value,max=150)=>'<input name="'+name+'" value="'+esc(value??'')+'" maxlength="'+max+'" required>';
  const title=kind==='course'&&row?'<p><strong>'+esc(row.title)+'</strong> · '+(row.is_published?'منشورة':'مسودة')+'</p>':'<label class="field">العنوان'+input('title',row?.title)+'</label>';
  const desc='<label class="field">الوصف<textarea name="description" maxlength="2000" rows="3">'+esc(row?.description||'')+'</textarea></label>';
  const numeric=(name,label,value)=>'<label class="field">'+label+'<input type="number" name="'+name+'" min="0" max="9999999" value="'+esc(value??0)+'"></label>';
  const detail=kind==='course'?(row?'':'<label class="field">المسار<select name="specialty" required>'+opts(tracks.map(t=>[t.id,t.name]))+'</select></label>')+desc+'<label class="field">سعر الدورة بالدولار<input type="number" step="0.01" min="0.01" max="99999" name="price" value="'+esc(row?.price_usd??BASE_TUITION)+'" required></label>':numeric('sort_order','الترتيب',row?.sort_order)+(kind==='lesson'?desc+numeric('duration_seconds','المدة بالثواني',row?.duration_seconds):'');
  return '<section class="panel"><h3>'+label+'</h3>'+sel+'<form class="stack">'+title+detail+'<button type="submit" class="btn primary">'+(row?'حفظ التعديلات':'إضافة '+label)+'</button>'+feedback+'</form></section>';
 };
 async function draw(message=''){
  const rev=++revision,t=await token('admin'),current=ids();
  const [courses,sections,lessons]=await Promise.all([get('course',t,''),get('section',t,current.course),get('lesson',t,current.section)]);
  if(!root.isConnected||rev!==revision)return;
  const data={course:courses,section:sections,lesson:lessons};
  const groups=[['course','دورة'],...(current.course?[['section','قسم']]:[]),...(current.section?[['lesson','درس']]:[])];
  const catalog=await manage('catalog');
  const tracked=catalog.courses.find(c=>c.id===current.course)?.tracked;
  const unit=tracked&&current.lesson?await manage('unit',{id:current.lesson}):null;
  if(!root.isConnected||rev!==revision)return;
  root.innerHTML='<div class="library" data-editor><h2>إدارة المحتوى التعليمي</h2><p>تُنشأ الدورات كمسودات. يظهر المقرر في دليل التسجيل بعد إضافة ملف درس ونشره. يمكنك تعديل السعر والوصف.</p>'+feedback+groups.map(([k,label])=>markup(k,label,data[k],data[k].find(v=>v.id===current[k]))).join('')+'</div>';
  if(tracked&&current.section){
   const form=root.querySelector('[data-editor] section:last-of-type form');
   if(form){
    const order=form.querySelector('[name=sort_order]');
    if(order){order.closest('label').hidden=true;order.value=unit?.pos||0;}
    form.querySelector('button[type=submit]').insertAdjacentHTML('beforebegin',
     '<p>يُضاف الدرس الجديد في آخر تسلسل الاختبارات. لا تتغيّر درجات من اجتازوا الاختبار سابقًا.</p>'+unitFields(unit));
   }
  }
  if(current.lesson){
   root.insertAdjacentHTML('beforeend','<form id="lesson-upload" class="panel stack"><h3>إرفاق ملف خاص بالدرس المحدد</h3><label class="field">ملف PDF أو فيديو (MP4 أو WebM)<input name="material" type="file" accept="application/pdf,video/mp4,video/webm" required></label><label class="field">المخزن الخاص<select name="storage"><option value="r2">Cloudflare R2 · حتى ٥١٢ ميغابايت</option><option value="supabase">Supabase · حتى ٦ ميغابايت</option></select></label><button class="btn primary" type="submit">رفع الملف</button>'+feedback+'</form>');
   bind(root.querySelector('#lesson-upload'),async(d,out)=>{
    if(busy)throw Error('انتظر حتى ينتهي الحفظ الحالي.');
    busy=true;
    try{
     const storage=d.get('storage'),file=d.get('material'),[fileType,extension]=await identifyUpload(file,storage==='r2');
     const access=await token('admin'),filename=String(file.name).trim().slice(0,150);
     if(!filename)throw Error('اسم الملف مطلوب.');
     let key;
     if(storage==='r2'){
      const details={id:current.lesson,extension,size:file.size};
      const slot=await lessonStorage(access,{action:'upload',...details});
      key=slot.key;
      msg(out,'جارٍ رفع الملف إلى المخزن الخاص…');
      const uploaded=await fetch(slot.url,{method:'PUT',body:file,headers:{'Content-Type':file.type},redirect:'error'});
      if(!uploaded.ok)throw Error('لم يكتمل رفع الملف. أعد المحاولة.');
      const checked=await lessonStorage(await token('admin'),{action:'verify',key,...details});
      if(!checked.verified)throw Error('تعذّر تأكيد حفظ الملف.');
     }else{
      key=current.lesson+'/'+crypto.randomUUID()+'.'+extension;
      await http('/storage/v1/object/qy-course-content/'+key,{method:'POST',token:access,body:file,headers:{'Content-Type':file.type,'x-upsert':'false'}});
     }
     let saved;
     try{saved=await rest('qy_course_files',await token('admin'),'POST',{storage_provider:storage,lesson_id:current.lesson,file_name:filename,file_type:fileType,object_key:key,file_size:file.size});}
     catch{throw Error('رُفع الملف بشكل خاص، لكن لم يتأكد ربطه بالدرس. المرجع: '+key);}
     if(!Array.isArray(saved)||saved.length!==1)throw Error('لم يتأكد ربط الملف بالدرس.');
     await draw('تم رفع الملف وربطه بالدرس.');
    }finally{busy=false;}
   });
  }
  const status=root.querySelector('[role=status]');if(message)msg(status,message);
  const selected=courses.find(r=>r.id===current.course);
  if(selected?.is_published){
   root.insertAdjacentHTML('beforeend','<button class="btn outline" type="button" id="pause-course">إعادة الدورة إلى المسودات</button>');
   root.querySelector('#pause-course').onclick=async()=>{
    if(busy||!confirm('سيُحجب المحتوى عن الطلاب حتى تعيد نشره. متابعة؟'))return;
    busy=true;
    try{
     await rest('qy_courses?id=eq.'+selected.id,await token('admin'),'PATCH',{is_published:false});
     await draw('عادت الدورة إلى المسودات.');
    }catch(e){msg(status,e.message,true);}finally{busy=false;}
   };
  }
  if(selected && !selected.is_published){
   root.insertAdjacentHTML('beforeend','<div class="panel"><button class="btn outline" type="button" id="publish-course">نشر الدورة للطلاب المعتمدين</button></div>');
   const publish=root.querySelector('#publish-course');
   publish.onclick=async()=>{
    if(busy||!window.confirm('نشر هذه الدورة يتيح دروسها وملفاتها للطلاب المعتمدين. تريد المتابعة؟'))return;
    busy=true;publish.disabled=true;
    try{await publishCourse(rest,await token('admin'),selected);await draw('نُشرت الدورة للطلاب المعتمدين.');}
    catch(e){msg(status,e.message,true);}
    finally{busy=false;publish.disabled=false;}
   };
  }

  root.querySelectorAll('[data-editor] section').forEach((box,i)=>{
   const [kind]=groups[i],id=current[kind],parent=kind==='section'?current.course:kind==='lesson'?current.section:'';
   const picker=box.querySelector('select[name=pick]'),form=box.querySelector('form');
   picker.onchange=()=>{if(busy){picker.value=id;return;}set(kind,picker.value);draw().catch(e=>msg(status,e.message,true));};
   bind(form,async (d,out)=>{
    if(busy)throw Error('انتظر حتى ينتهي الحفظ الحالي.');
    busy=true;
    try{
     const payload=contentPayload(kind,d,{id,parent}),table=fields[kind][0],access=await token('admin');
     if(kind==='lesson'&&tracked){
      const saved=await manage('save_unit',{...payload,...unitData(d),before:unit,id:id||null,section:parent},true);
      set('lesson',saved.id);
      await draw('تم حفظ الدرس والاختبار.');return;
     }
     const rows=await rest(table+(id?'?id=eq.'+encodeURIComponent(id):''),access,id?'PATCH':'POST',payload);
     if(!Array.isArray(rows)||rows.length!==1)throw Error('لم يُحفظ العنصر. تحقق من الصلاحيات وأعد التحميل.');
     if(!id)set(kind,rows[0].id);
     await draw('تم حفظ المحتوى.');
    }finally{busy=false;}
   });
  });
  root.insertAdjacentHTML('afterbegin',folder(catalog,current));
  connect(root,catalog,async(next,kind)=>{
   if(busy)return;
   course=next.course;section=next.section;lesson=next.lesson;
   await draw();
   root.querySelectorAll('[data-editor] section')[['course','section','lesson'].indexOf(kind)]?.scrollIntoView({block:'start'});
  },async(note,reset)=>{
   if(reset)set('course','');
   await draw(note);
  });
  if(message){
   const notice=root.querySelector('[data-library] [role=status]');
   msg(notice,message);notice.scrollIntoView({block:'center'});
  }
 }
 await draw();
}
