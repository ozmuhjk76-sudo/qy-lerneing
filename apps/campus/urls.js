import {has} from '../../scripts/service.js';
import {studentLogin,signup} from '../accounts/views.js';
import {intro,facultyPage} from '../faculty/views.js';
import {supportPage} from '../support/views.js';
import {room} from '../live/views.js';
import {frame,fill} from './models.js';
export const urls={
 faculty:'بوابة التدريس','faculty-register':'إنشاء حساب معلّم','faculty-login':'دخول المعلّم',
 support:'التواصل مع الإدارة',live:'المحاضرات والتكاليف',room:'قاعة المقرّر',campus:'إدارة التعليم',content:'المحتوى التعليمي'
};
export async function education(el,route,query){
 if(route==='support')return has('student')?supportPage(el):studentLogin(el,'support');
 if(route==='live')return has('student')?room(el,'student'):studentLogin(el,'live');
 if(!has('student')){
  if(route==='faculty-register')return signup(el,null,true);
  return route==='faculty-login'||route==='room'?studentLogin(el,'faculty'):intro(el);
 }
 return route==='room'?room(el,'faculty',query.get('course')):facultyPage(el);
}
export async function adminPage(el,route,query){
 if(route==='support')return supportPage(el,true);
 if(route==='room')return room(el,'admin',query.get('course'));
 if(route==='content'){
  fill(el,frame('الدورات والمواد','أضف مقررًا أو قسمًا أو درسًا، ثم راجع المواد قبل النشر.','<section id="materials" class="panel"></section>',true),'admin');
  const {mountContentAdmin}=await import('../../scripts/content-admin.js');
  return mountContentAdmin(el.querySelector('#materials'));
 }
 const {management}=await import('../faculty/admin.js');
 return management(el);
}
