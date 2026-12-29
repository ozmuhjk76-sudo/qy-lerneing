import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const text=readFileSync(new URL('../apps/staff/tools.js',import.meta.url),'utf8');
const view=readFileSync(new URL('../apps/staff/view.js',import.meta.url),'utf8');
const {guide}=new Function(text.replace(/^export .*$/m,'')+';return {guide};')();
const catalog=[['مدخل الذكاء الاصطناعي',100]];
const cases=[
  [
    "اشتي أجرّب قبل ما أسجّل، كيف؟",
    "بدون حساب"
  ],
  [
    "هل فيه درس مجاني؟",
    "تجربة مجانية"
  ],
  [
    "أريد تجربة الدورات",
    "بدون حساب"
  ],
  [
    "هل الشهادة معتمدة حكومياً؟",
    "لا يوجد لدي دليل"
  ],
  [
    "الشهادة معترف بها خارج اليمن؟",
    "لا يوجد لدي دليل"
  ],
  [
    "متى أحصل على الشهادة؟",
    "اجتز اختبارات"
  ],
  [
    "كيف أسجل حساب جديد؟",
    "إنشاء الحساب"
  ],
  [
    "بكم الكورس؟",
    "100 دولار"
  ],
  [
    "كيف أحول من السعودية؟",
    "لا تحوّل"
  ],
  [
    "مشكلة، ما يشتغل الفيديو في الدرس المجاني",
    "صف المشكلة"
  ]
];
for(const [q,expected] of cases)test(q,()=>assert.ok(guide(q,catalog).includes(expected)));
test('Reception has a first-party free-trial shortcut',()=>assert.ok(view.includes("['trial','تجربة مجانية']")&&view.includes("'تجربة درس مجاني'")));
