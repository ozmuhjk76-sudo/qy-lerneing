import qr from './qrcode.js';
import {codeOf} from '../../scripts/data.js';
import {PRODUCTION} from '../../scripts/config.js';
import {http,token,upload,trustDevice} from '../../scripts/service.js';
import {bind,feedback,msg} from '../../scripts/ui.js';
export const courseURL=PRODUCTION+'/#classroom';
export async function portrait(file){
 if(!file?.size||file.size>5242880||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('اختر صورة شخصية JPG أو PNG أو WebP حتى ٥ ميغابايت.');
 const img=await createImageBitmap(file),c=document.createElement('canvas');c.width=540;c.height=660;
 const d=c.getContext('2d'),scale=Math.max(c.width/img.width,c.height/img.height);
 d.fillStyle='white';d.fillRect(0,0,c.width,c.height);d.drawImage(img,(540-img.width*scale)/2,(660-img.height*scale)/2,img.width*scale,img.height*scale);img.close();
 const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.91));
 if(!blob)throw Error('تعذّر تجهيز الصورة.');
 return blob;
}
function face(c,info,photo,back){
 c.width=1014;c.height=638;
 const d=c.getContext('2d'),color=d.createLinearGradient(0,0,990,630);
 color.addColorStop(0,'#082531');color.addColorStop(1,'#10594f');
 d.fillStyle=color;d.fillRect(0,0,1014,638);
 d.strokeStyle='#edce881e';d.lineWidth=3;
 for(let i=0;i<17;i++){d.beginPath();d.arc(38,65,145+i*21,0,Math.PI*2);d.stroke();}
 function label(s,x,y,size,max=850,tone='#fff',side='right'){
  d.font='bold '+size+'px Arial, sans-serif';d.textAlign=side;d.fillStyle=tone;
  d.direction=/^[a-zA-Z]/.test(s)?'ltr':'rtl';d.fillText(s,x,y,max);
 }
 const gold='#edce88';
 label('QY',52,85,66,180,gold,'left');label('أكاديمية التعلّم المهني',960,81,39);
 d.fillStyle=gold;d.fillRect(54,119,906,3);
 if(!back){
  d.fillStyle='#ffffff19';d.fillRect(54,171,265,324);
  if(photo)d.drawImage(photo,54,171,265,324);else label('طالب',186,340,44,210,gold,'center');
  label('بطاقة الطالب',960,194,32,600,gold);
  label(info.name,960,266,48,605);
  label('الجنسية',960,335,29,200,gold);label(info.nation,960,389,37,286);
  label('رقم العضوية',620,335,29,270,gold);label(info.member,620,389,42,270);
  label('رقم عضوية الداعي',960,456,29,490,gold);label(info.inviter,960,510,40,460);
  label(info.course,960,592,34,905,gold);
 }else{
  const code=qr(0,'M');code.addData(courseURL);code.make();
  const n=code.getModuleCount(),s=Math.floor(410/(n+8)),w=(n+8)*s;
  d.fillStyle='#fff';d.fillRect(54,172,w,w);d.fillStyle='#082531';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))d.fillRect(54+(x+4)*s,172+(y+4)*s,s,s);
  label('الوصول إلى الدورة',960,264,44,465,gold);label('امسح الرمز من جهازك الموثوق',960,339,31,470);
  label('افتح الرابط بحسابك التعليمي',960,394,31,470);
  label(info.member,960,503,51,470,gold);label('qy-lerneing.vercel.app',960,587,28,600);
 }
}
// Both faces are rendered locally with Arabic shaping, at 300 dpi on an A4 sheet.
export function cardPDF(canvases){
 const enc=new TextEncoder(),chunks=[],offset=[];let pos=0;
 const write=v=>{const b=typeof v==='string'?enc.encode(v):v;chunks.push(b);pos+=b.length;};
 const obj=(n,body)=>{offset[n]=pos;write(n+' 0 obj\n'+body+'\n');};
 write('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>\nendobj');
 obj(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Front 5 0 R /Back 6 0 R >> >> /Contents 4 0 R >>\nendobj');
 const ops='q 242.65 0 0 153 176 594 cm /Front Do Q\nq 242.65 0 0 153 176 416 cm /Back Do Q\n';
 obj(4,'<< /Length '+ops.length+' >>\nstream');write(ops+'endstream\nendobj\n');
 canvases.forEach((canvas,i)=>{
  const bytes=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.97).split(',')[1]),v=>v.charCodeAt(0));
  obj(i+5,'<< /Type /XObject /Subtype /Image /Width 1014 /Height 638 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream');
  write(bytes);write('\nendstream\nendobj\n');
 });
 const start=pos;write('xref\n0 7\n0000000000 65535 f \n');
 for(let i=1;i<=6;i++)write(String(offset[i]).padStart(10,'0')+' 00000 n \n');
 write('trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
 return new Blob(chunks,{type:'application/pdf'});
}
export async function mountCard(el,u,m,row,manager){
 const meta=u.user_metadata||{},info={member:codeOf(m.member_no),name:meta.name_ar||meta.name_en||'عضو الأكاديمية',nation:meta.nationality||'غير محددة',inviter:m.inviter_code||'بدون داعٍ',course:row?.course||'عضوية تعليمية'};
 el.innerHTML=`<section class="stack" style="min-width:0"><h2>بطاقتي الدراسية</h2><canvas style="width:100%;border-radius:14px" aria-label="وجه البطاقة"></canvas><canvas hidden style="width:100%;border-radius:14px" aria-label="رمز دخول الدورة"></canvas>
 <div class="actions"><button class="btn outline" data-flip>ظهر البطاقة</button><button class="btn primary" data-pdf disabled>تنزيل PDF للطباعة</button></div>
 <small>اطبع الوجهين من ملف PDF بالحجم الفعلي. يفتح الرمز دورتك المعتمدة على متصفحك الموثوق.</small>
 ${manager?'':'<button class="btn outline" data-trust>تذكّر جهازي الخاص ٧ أيام</button><small data-hint>استخدمه على جهازك فقط. تسجيل الخروج يلغي التذكّر.</small>'}
 <small data-photo-state>أرفق صورة شخصية مستقلة ليتمكن المدير من مراجعتها.</small><form hidden class="stack"><label class="field">ارفع صورتك الشخصية للبطاقة ومراجعة الإدارة دون إظهار هويتك<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required></label><button class="btn outline" type="submit">حفظ الصورة</button>${feedback}</form></section>`;
 const [a,b]=el.querySelectorAll('canvas'),flip=el.querySelector('[data-flip]'),download=el.querySelector('[data-pdf]'),form=el.querySelector('form');
 const trust=el.querySelector('[data-trust]');
 if(trust)trust.onclick=async()=>{
  trust.disabled=true;
  try{await trustDevice();el.querySelector('[data-hint]').textContent='تم تذكّر هذا المتصفح. افتح رمز البطاقة فيه للوصول للدورة.';}
  catch{el.querySelector('[data-hint]').textContent='إذا لم يُحفظ الجهاز، امسح الرمز وسجّل دخول الطالب مع تفعيل التذكّر.';trust.disabled=false;}
 };
 flip.onclick=()=>{a.hidden=!a.hidden;b.hidden=!a.hidden;flip.textContent=a.hidden?'وجه البطاقة':'ظهر البطاقة';};
 face(b,info,null,true);face(a,info,null,false);
 const load=async()=>{
  const r=await http('/storage/v1/object/authenticated/qy-portraits/'+u.id+'/portrait.jpg',{token:await token('student'),raw:true});
  const bitmap=await createImageBitmap(await r.blob());face(a,info,bitmap,false);bitmap.close();form.hidden=true;el.querySelector("[data-photo-state]").textContent="صورة البطاقة محفوظة ومتاحة للإدارة للمراجعة.";
 };
 try{await load();}catch{form.hidden=false;}
 bind(form,async(d,s)=>{
   await upload('qy-portraits',u.id,'portrait.jpg',await portrait(d.get('photo')),await token('student'));
   await load();msg(s,'حُفظت الصورة.');
 });
 download.disabled=false;download.onclick=()=>{
  const url=URL.createObjectURL(cardPDF([a,b])),link=document.createElement('a');
  link.href=url;link.download=info.member+'-card.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 };
}
