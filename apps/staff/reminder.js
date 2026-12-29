import {rest,token} from '../../scripts/service.js';
import {phase} from './room-data.js';
export function reminders(el){
 const link=el.querySelector('a[href="/admin/#meeting"]');
 if(!link)return;
 let disposed=false,fetching=false;
 async function refresh(){
  if(document.hidden||disposed||fetching)return;
  fetching=true;
  try{
   const {rooms,now}=await rest('rpc/qy_meeting',await token('admin'),'POST',{op:'list',d:{}});
   if(disposed)return;
   const t=Date.parse(now);
   const next=rooms.filter(r=>['live','scheduled'].includes(phase(r,t))).sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts))[0];
   const remaining=next?Math.ceil((Date.parse(next.starts)-t)/60000):null;
   link.textContent=remaining===null?'غرفة الاجتماعات':remaining<=0?'الاجتماع جارٍ · انضم الآن':remaining<=60?'اجتماع بعد '+remaining+' د':'غرفة الاجتماعات';
  }catch{}finally{fetching=false;}
 }
 link.setAttribute('aria-live','polite');
 refresh();const timer=setInterval(refresh,30000);
 document.addEventListener('visibilitychange',refresh);
 el.addEventListener('qy-leave',()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);},{once:true});
}
