import {BASE,KEY} from './scripts/config.js';
const email=process.env.QY_OWNER_EMAIL_TEST;
if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='qa/owner-mail-1219-b92e5595'&&email){
 const response=await fetch(BASE+'/auth/v1/otp',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email,create_user:false}),redirect:'error',signal:AbortSignal.timeout(12000)});
 const body=await response.json().catch(()=>({}));
 console.log('QY_MAIL_RESULT',response.status,response.ok?'ACCEPTED':String(body.error_code||'error').replace(/[^a-z_]/g,''));
}else console.log('QY_MAIL_RESULT 000 SKIPPED');