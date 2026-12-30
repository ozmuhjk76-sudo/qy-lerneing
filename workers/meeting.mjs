// The same Supabase checks, daily quota and context filtering as the Vercel endpoint.
import handler from '../api/team.mjs';
export default {
 async fetch(request,env){
  const {pathname}=new URL(request.url);
  if(pathname!=='/api/team')return new Response(null,{status:404});
  const headers=new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  let status=200,reply=null;
  const res={
   setHeader(k,v){headers.set(k,v);},
   status(code){status=code;return this;},
   json(data){headers.set('Content-Type','application/json; charset=utf-8');reply=JSON.stringify(data);},
   end(){}
  };
  const req={method:request.method,headers:{origin:request.headers.get('origin'),authorization:request.headers.get('authorization')},aiBinding:env.AI};
  if(req.method==='POST'){
   if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')||Number(request.headers.get('content-length'))>32000)return new Response(null,{status:400});
   try{req.body=await request.json();}catch{return new Response(null,{status:400});}
   if(req.body?.inspect)return new Response(null,{status:400});
  }
  await handler(req,res);
  return new Response(reply,{status,headers});
 }
};
