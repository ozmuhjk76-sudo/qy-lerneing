import {doc,connectDocs,submit,uploadCampus,validateFile} from '../campus/models.js';
import {field,bind,esc,msg} from '../../scripts/ui.js';
import {token,rest} from '../../scripts/service.js';
import {PRODUCTION} from '../../scripts/config.js';
const labels={cv:'السيرة الذاتية',certificate:'شهادة مهنية أو أكاديمية',school:'شهادة الثانوية العامة'};
const endpoint='rpc/qy_documents';
const input=(kind,many=false)=>field(many?'الشهادات والمؤهلات · حتى ٥ ملفات':labels[kind],kind,'file',`accept=".pdf,.jpg,.jpeg,.png${kind==='cv'?',.docx':''}" required ${many?'multiple':''}`);
function documentFields(mode){
 return `<fieldset class="credential-set"><legend>${mode==='faculty'?'مرفقات التدريس':'المؤهل الدراسي'}</legend>
 ${mode==='faculty'?input('cv')+input('certificate',true):input('school')}
 <small>PDF أو JPG أو PNG${mode==='faculty'?'، وتُقبل صيغة Word ‏(DOCX) للسيرة الذاتية أيضاً':''}. الحد الأقصى ٥ ميغابايت لكل ملف.</small>
 <label class="check"><input name="consent" type="checkbox" value="yes" required><span>أوافق على حفظ ${mode==='faculty'?'سيرتي الذاتية وشهاداتي':'شهادة الثانوية'} وإرسال نسخة إلى إدارة الأكاديمية عبر بوت تيليجرام.</span></label></fieldset>`;
}
async function prepareFiles(d,mode){
 const items=mode==='faculty'?[['cv',d.get('cv')],...d.getAll('certificate').map(f=>['certificate',f])]:[['school',d.get('school')]];
 if(items.length>6||mode==='faculty'&&items.length<2)throw Error('أرفق السيرة الذاتية ومن شهادة إلى خمس شهادات.');
 if(d.get('consent')!=='yes')throw Error('راجع موافقة إرسال المرفقات.');
 for(const [kind,f] of items){
  if(!f?.size||f.size>5242880)throw Error('اختر ملفاً غير فارغ حتى ٥ ميغابايت لكل مرفق.');
  await validateFile(f,kind);
 }
 return items;
}
async function saveDocuments(items,mode){
 const files=[];
 for(const [kind,file] of items)files.push({kind,path:await uploadCampus(file,kind,'student')});
 return rest(endpoint,await token('student'),'POST',{op:'save',d:{files,mode,consent:'yes'}});
}
const documents=async mode=>rest(endpoint,await token('student'),'POST',{op:'get',d:{mode}});
const buttons=items=>(items||[]).map((f,i)=>doc(f.path,labels[f.kind]+(f.kind==='certificate'?' '+i:''),'qy-qualifications')).join('');
function adminDocuments(items,person){
 if(!items?.length)return '';
 return `<div class="actions">${buttons(items)}${items.some(x=>!x.sent)?`<button type="button" class="btn outline" data-resend="${esc(person)}">إعادة محاولة الإرسال إلى تيليجرام</button>`:''}</div>`;
}
function bindRetry(root){
 for(const b of root.querySelectorAll('[data-resend]'))b.onclick=async e=>{
  e.stopPropagation();b.disabled=true;
  try{await deliver(await token('admin'),b.dataset.resend);b.textContent='تم إرسال المرفقات';}
  catch{b.textContent='لم يكتمل الإرسال · أعد المحاولة بعد دقيقتين';b.disabled=false;}
 };
}
async function deliver(access,person){
 const r=await fetch(PRODUCTION+'/api/registration-notify?event=documents',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({person}),cache:'no-store'});
 if(!r.ok)throw Error('delivery');
}
function portfolio(mode,items,change=false){
 let retry=false;
 try{retry=sessionStorage.getItem('qy-upload-retry')===mode;if(retry&&items.length)sessionStorage.removeItem('qy-upload-retry');}catch{}
 const title=mode==='faculty'?'السيرة الذاتية والشهادات':'شهادة الثانوية العامة';
 return `<section class="panel qualification-panel" data-credentials><h3>${title}</h3>
 ${retry&&!items.length?'<p class="review-note">تم إنشاء حسابك. لم يكتمل رفع المستندات، أعد اختيارها هنا.</p>':''}
 ${items.length?`<div class="actions">${buttons(items)}</div>`:''}
 ${!items.length||change?`<form class="stack" id="qualify">${documentFields(mode)}${submit(items.length?'استبدال المرفقات':'حفظ المرفقات')}</form>`:''}</section>`;
}
function bindPortfolio(el,mode,items,refresh){
 const box=el.querySelector('[data-credentials]');
 if(!box)return;
 connectDocs(box,'student');
 if(items.some(x=>!x.sent))token('student').then(t=>deliver(t)).catch(()=>{
  // Keep the saved file available even if the bot is unavailable.
  if(box.isConnected)setTimeout(()=>{if(box.isConnected)token('student').then(t=>deliver(t)).catch(()=>{});},125000);
 });
 const form=box.querySelector('form');
 if(form)bind(form,async (d,out)=>{
  msg(out,'جارٍ رفع المرفقات…');
  await saveDocuments(await prepareFiles(d,mode),mode);
  if(el.isConnected)await refresh();
 });
}
export {documents,adminDocuments,bindRetry,portfolio,bindPortfolio,documentFields,prepareFiles,saveDocuments};
