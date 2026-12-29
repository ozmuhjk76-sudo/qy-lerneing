export const staff={
 dev:{file:'/assets/meeting/mawaddah.mp3',name:'مودّة',job:'الهندسة وإدارة الموقع',color:'#24516e',pitch:.92,rate:.94},
 host:{file:'/assets/meeting/sara.mp3',name:'سارة',job:'الاستقبال وخدمة الطلاب',color:'#92512e',pitch:1.1,rate:1},
 coach:{file:'/assets/meeting/nimah.mp3',name:'نعمة',job:'التدريب الشخصي',color:'#206457',pitch:1.2,rate:.91},
 guard:{file:'/assets/meeting/ola.mp3',name:'عُلا',job:'أمن المعلومات',color:'#614580',pitch:1,rate:1.06}
};
export const people=Object.keys(staff);
export function localVoice(key){
 let uri='';
 try{uri=localStorage.getItem('qy.voice.'+key)||'';}catch{}
 return {...staff[key],uri,index:people.indexOf(key)};
}
