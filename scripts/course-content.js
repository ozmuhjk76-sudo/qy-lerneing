const BUCKET = 'qy-course-content';
const order = (a,b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id.localeCompare(b.id);
const rows = value => Array.isArray(value) ? value : [];
const exact = value => 'eq.'+String(value);

export async function readClassContent(rest, access, enrollment) {
 if (!access || enrollment?.status !== 'approved') return null;
 const query = new URLSearchParams({
  title: exact(enrollment.course), specialty: exact(enrollment.specialty), is_published:'eq.true', limit:'2',
  select:'id,title,description,qy_course_sections(id,title,sort_order,qy_course_lessons(id,title,description,duration_seconds,sort_order,qy_course_files(id,file_name,file_type,object_key,storage_provider)))'
 });
 const matched = await rest('qy_courses?'+query,access);
 if (!Array.isArray(matched) || matched.length !== 1) return null;
 const course=matched[0];
 return {...course, qy_course_sections:rows(course.qy_course_sections).slice().sort(order).map(section=>({
  ...section, qy_course_lessons:rows(section.qy_course_lessons).slice().sort(order).map(lesson=>({
   ...lesson, qy_course_files:rows(lesson.qy_course_files)
  }))
 }))};
}

export async function lessonStorage(access,body){
 const response=await fetch('https://qy-lerneing.vercel.app/api/lesson-file',{
   method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
   body:JSON.stringify(body),cache:'no-store',redirect:'error'
 });
 if(!response.ok)throw Error('تعذر الوصول لمخزن الدروس الخاص. تحقّق من صلاحيتك وأعد المحاولة.');
 const result=await response.json();
 if(result.url){
   const url=new URL(result.url);
   if(url.protocol!=='https:'||!url.hostname.endsWith('.r2.cloudflarestorage.com'))throw Error('عنوان التخزين غير صالح.');
 }
 return result;
}

export async function makeCourseFileLink(http, base, access, file) {
 if(file?.storage_provider==='r2'){
  const result=await lessonStorage(access,{action:'read',id:file.id});
  if(!result.url)throw Error('تعذر فتح الدرس.');
  return result.url;
 }
 const parts=typeof file?.object_key==='string'?file.object_key.split('/'):[];
 if (!access || !parts.length || parts.some(p=>!p || p==='.' || p==='..' || /[\\\u0000-\u001f]/.test(p))) {
  throw Error('مسار الملف غير صالح.');
 }
 const path=parts.map(encodeURIComponent).join('/');
 const result=await http('/storage/v1/object/sign/'+BUCKET+'/'+path,{
  method:'POST',token:access,body:{expiresIn:300}
 });
 const relative=result?.signedURL;
 if(typeof relative!=='string'||!relative.startsWith('/object/sign/'+BUCKET+'/'))throw Error('تعذر إنشاء رابط الملف.');
 const url=new URL('/storage/v1'+relative,base);
 if(url.origin!==new URL(base).origin||!url.pathname.startsWith('/storage/v1/object/sign/'+BUCKET+'/')||!url.searchParams.has('token')){
  throw Error('تعذر إنشاء رابط الملف.');
 }
 return url.href;
}

export function showClassContent(root, course, openFile, escape) {
 if (!course?.qy_course_sections.length) {
  root.innerHTML='<p>اشتراكك معتمد. لم تُنشر مواد هذا المقرر بعد.</p>';
  return;
 }
 const files=[];
 root.innerHTML=(course.description?'<p>'+escape(course.description)+'</p>':'')+
 course.qy_course_sections.map(section=>'<section class="panel"><h3>'+escape(section.title)+'</h3>'+
  (section.qy_course_lessons.length?section.qy_course_lessons.map(lesson=>'<details><summary>'+escape(lesson.title)+'</summary>'+
   (lesson.description?'<p>'+escape(lesson.description)+'</p>':'')+
   (lesson.qy_course_files.length?'<ul class="resources">'+lesson.qy_course_files.map(file=>{
    const i=files.push(file)-1;
    return '<li><button class="btn outline" type="button" data-course-file="'+i+'">'+escape(file.file_name)+'</button><div aria-live="polite"></div></li>';
   }).join('')+'</ul>':'<p>لا توجد ملفات لهذا الدرس بعد.</p>')+'</details>').join(''):'<p>لا توجد دروس منشورة هنا بعد.</p>')+'</section>').join('');
 root.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-course-file]');if(!button||button.disabled)return;
  const file=files[Number(button.dataset.courseFile)],output=button.nextElementSibling;
  button.disabled=true;output.textContent='جارٍ فتح الملف…';
  try{
   const url=await openFile(file);if(!button.isConnected)return;
   const doc=root.ownerDocument;output.replaceChildren();
   if(file.file_type==='video'){
    const video=doc.createElement('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.style.maxWidth='100%';video.src=url;
    // New range requests after expiration need a fresh access check.
    let refreshedAt=0;
    video.addEventListener('error',async()=>{
     if(!video.isConnected)return;
     const time=video.currentTime;
     if(Date.now()-refreshedAt<30000){
      output.textContent='تعذّر تشغيل الفيديو. أعد فتح الملف أو تحقق من تنسيقه.';
      return;
     }
     refreshedAt=Date.now();
     try{
      const renewed=await openFile(file);
      if(!video.isConnected)return;
      video.addEventListener('loadedmetadata',()=>{if(time>0)video.currentTime=time;},{once:true});
      video.src=renewed;
      video.load();
     }catch{if(video.isConnected)output.textContent='تعذر تجديد رابط الدرس. أعد فتح الملف من حسابك.';}
    });
    output.append(video);
   }else{
    const a=doc.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='فتح الملف';output.append(a);
   }
  }catch{output.textContent='تعذّر فتح الملف. تحقّق من حالة الاشتراك وحاول مرة ثانية.';}
  finally{button.disabled=false;}
 });
}
