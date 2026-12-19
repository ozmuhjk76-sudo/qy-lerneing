// One landscape A4 page. Render both scripts locally, keeping names off external services.
export function pdfFromJpeg(bytes,w,h){
 const chunks=[],offsets=[0],encode=new TextEncoder();
 let length=0;
 function add(x){const b=typeof x==='string'?encode.encode(x):x;chunks.push(b);length+=b.byteLength;}
 function obj(i,data){offsets[i]=length;add(i+' 0 obj\n'+data+'\n');}
 add('%PDF-1.4\n%âãÏÓ\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>\nendobj');
 obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Img 4 0 R >> >> /Contents 5 0 R >>\nendobj');
 obj(4,'<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream');
 add(bytes);add('\nendstream\nendobj\n');
 const draw='q 842 0 0 595 0 0 cm /Img Do Q\n';
 obj(5,'<< /Length '+draw.length+' >>\nstream\n'+draw+'endstream\nendobj');
 const start=length;
 add('xref\n0 6\n0000000000 65535 f \n');
 offsets.slice(1).forEach(n=>add(String(n).padStart(10,'0')+' 00000 n \n'));
 add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}

export async function certificate(a,lang){
 const ar=lang==='ar';
 if(!a?.serial||!a[lang])throw Error('بيانات الشهادة ناقصة.');
 await Promise.all([document.fonts.load('700 60px QY'),document.fonts.load('400 38px QY')]);
 const canvas=document.createElement('canvas');
 canvas.width=2105;canvas.height=1488;
 const c=canvas.getContext('2d'),cx=1052.5,ink='#0a3839',gold='#976722',paper='#fffcf5';
 c.fillStyle=paper;c.fillRect(0,0,2105,1488);
 function border(x,color,w){c.strokeStyle=color;c.lineWidth=w;c.strokeRect(x,x,2105-2*x,1488-2*x);}
 border(28,ink,56);border(78,gold,3);border(92,'#cda96f',1);
 for(const [x,y] of [[93,93],[2012,93],[93,1395],[2012,1395]]){
  c.save();c.translate(x,y);c.strokeStyle=gold;c.lineWidth=3;
  for(let j=0;j<3;j++){c.rotate(Math.PI/4);c.strokeRect(-24,-24,48,48);}c.restore();
 }
 c.textAlign='center';c.textBaseline='middle';
 function line(t,y,size,bold=false,color=ink,max=1750,rtl=ar){
  c.direction=rtl?'rtl':'ltr';
  c.fillStyle=color;
  const font=rtl?'QY, Tahoma, sans-serif':'Georgia, serif';
  do{c.font=(bold?'700 ':'400 ')+size+'px '+font;size--;}while(c.measureText(t).width>max&&size>17);
  c.fillText(t,cx,y,max);
 }
 c.fillStyle=ink;c.beginPath();c.arc(cx,200,73,0,Math.PI*2);c.fill();
 line('QY',204,55,true,'#f1d495',160,false);
 line(ar?'أكاديمية التعلّم المهني':'QY ACADEMY',329,42,true,gold);
 line(ar?'شهادة إتمام دورة':'Certificate of Completion',467,96,true);
 line(ar?'تشهد الأكاديمية بأنّ':'This certificate is presented to',598,42);
 const name=a[lang];
 const split=name.length>45?name.lastIndexOf(' ',Math.ceil(name.length*.6)):-1;
 if(split>0){line(name.slice(0,split),700,69,true,gold);line(name.slice(split+1),784,69,true,gold);}
 else line(name,734,92,true,gold);
 c.fillStyle='#bd995e';c.fillRect(487,849,1131,2);
 line(ar?'أتمّ متطلبات الدورة واجتاز جميع اختبارات المحاضرات':'for completing the course and passing all lesson assessments in',931,41);
 line(a['title_'+lang],1053,67,true);
 line(ar?'شهادة إتمام داخلية صادرة عن أكاديمية التعلّم المهني':'Issued by QY Academy as an internal record of course completion',1165,34,false,ink);
 line((ar?'تاريخ الإصدار   ':'Issued   ')+a.issued,1253,33,true,gold);
 line('QY  /  '+a.serial+'  /  '+lang.toUpperCase(),1321,31,false,ink,1700,false);
 const jpg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.95));
 if(!jpg)throw Error('تعذّر إنشاء الملف.');
 return pdfFromJpeg(new Uint8Array(await jpg.arrayBuffer()),canvas.width,canvas.height);
}
export async function downloadCertificate(a,lang){
 const file=await certificate(a,lang),url=URL.createObjectURL(file);
 const link=document.createElement('a');
 link.href=url;link.download='QY-'+a.serial+'-'+lang+'.pdf';
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),90000);
}
