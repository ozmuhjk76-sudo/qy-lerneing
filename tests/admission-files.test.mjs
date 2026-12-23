import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareFiles,documentFields} from '../apps/admissions/documents.js';
import {paymentFields} from '../apps/billing/views.js';
import notify from '../api/registration-notify.js';
const file=()=>new File(['%PDF-1.4 test bytes'],'test.pdf',{type:'application/pdf'});
test('school and teaching attachments have distinct limits and consent',async()=>{
 const d=new FormData();d.append('school',file());
 await assert.rejects(prepareFiles(d,'school'));
 d.set('consent','yes');assert.equal((await prepareFiles(d,'school')).length,1);
 d.append('cv',new File(['PKok'],'test.docx'));
 d.append('certificate',file());d.append('certificate',file());
 assert.equal((await prepareFiles(d,'faculty')).length,3);
 for(let n=0;n<4;n++)d.append('certificate',file());
 await assert.rejects(prepareFiles(d,'faculty'));
 d.set('school',new File(['not a pdf'],'test.pdf'));await assert.rejects(prepareFiles(d,'school'));
 d.set('school',new File([new Uint8Array(5242881)],'test.jpg'));await assert.rejects(prepareFiles(d,'school'));
 assert.match(documentFields('faculty'),/multiple/);
 assert.doesNotMatch(documentFields('school'),/name="cv"/);
});
test('shared payment controls include consent, currency, amount and receipt',()=>{
 const html=paymentFields({country:'YE-N'});
 for(const k of ['receipt','provider','country','confirmation','currency','reported','full_name','phone','dob'])assert.ok(html.includes('name="'+k+'"'));
});
for(const state of ['ok','telegramError','crossAccount','missingSession','partnerOnly']){
 test('document transport '+state,async()=>{
  const old=globalThis.fetch;
  const uid='11111111-1111-4111-8111-111111111111',path=uid+'/school/'+uid+'.pdf';
  let ack=false,download=false,form;
  const token='fake',chat='test';
  process.env.TELEGRAM_BOT_TOKEN=token;process.env.TELEGRAM_CHAT_ID=chat;
  const res={setHeader(){},status(n){this.n=n;return this},json(obj){this.obj=obj;return this}};
  globalThis.fetch=async(url,o)=>{
   if(url.endsWith('/auth/v1/user'))return Response.json({id:uid,app_metadata:{qy_partner_only:state==='partnerOnly'}});
   if(url.endsWith('/rpc/qy_documents')){
    const {op,d}=JSON.parse(o.body);
    if(op==='claim')return Response.json(ack?{}:{code:'qy0011',kind:'school',ticket:'test',path:state==='crossAccount'?'22222222-2222-4222-8222-222222222222'+path.slice(36):path});
    if(op==='delivered'){ack=d.ticket==='test';return Response.json({ok:ack});}
    return Response.json([]);
   }
   if(url.endsWith('/authenticated/qy-qualifications/'+path)){download=true;return new Response(file());}
   if(url==='https://api.telegram.org/botfake/sendDocument'){form=o.body;return Response.json({ok:state==='ok'});}
   throw Error('unexpected url');
  };
  try{
   await notify({method:'POST',headers:state==='missingSession'?{}:{authorization:'Bearer test'},query:{event:'documents'},body:{path:'ignored'}},res);
   assert.equal(ack,state==='ok');assert.equal(res.obj.ok,ack);
   assert.equal(download,['telegramError','ok'].includes(state));
   if(download){
    assert.ok(form instanceof FormData);assert.equal(form.get('chat_id'),chat);
    assert.equal(form.get('protect_content'),'true');assert.ok(!form.get('caption').includes(uid));
    assert.equal(await form.get('document').text(),await file().text());assert.equal(form.get('document').type,'application/pdf');
   }
  }finally{globalThis.fetch=old;}
 });
}
