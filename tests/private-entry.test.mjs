import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canManage,logout,has,save} from '../scripts/service.js';
import {coursePrice,syncCatalog,localPrice,countries,tuitionLabel} from '../scripts/data.js';

test('No public link or hash handler can reveal the private sign-in screen',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 for(const path of ['index.html','partner/index.html','admin/index.html'])
  assert.doesNotMatch(read(path),/دخول الإدارة|href="\/admin\/|type="password"/);
 assert.match(read('admin/index.html'),/noindex,nofollow/);
 assert.doesNotMatch(read('scripts/app.js'),/case 'admin'|import .*admin\.js/);
});

test('Management access requires a successful exact match to the current ID',async t=>{
 const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original;});
 for(const [rows,allowed] of [[[],false],[[{user_id:'other'}],false],[[{user_id:'owner'}],true]]){
  globalThis.fetch=async(url,o)=>{
   assert.ok(url.endsWith('/qy_admins?user_id=eq.owner&select=user_id'));
   assert.equal(o.headers.Authorization,'Bearer fixture');
   return Response.json(rows);
  };
  assert.equal(await canManage('fixture','owner'),allowed);
 }
 globalThis.fetch=async()=>{throw Error('offline');};
 assert.equal(await canManage('fixture','owner'),false);
 assert.equal(await canManage(null,'owner'),false);
});

test('Logging out also invalidates the separate management session',async t=>{
 const original=globalThis.fetch,events=globalThis.window;
 t.after(()=>{globalThis.fetch=original;globalThis.window=events;});
 globalThis.window=new EventTarget();
 const tokens=[];
 globalThis.fetch=async(_,o)=>{tokens.push(o.headers.Authorization);return Response.json({});};
 for(const role of ['student','admin'])save(role,{access_token:role});
 await logout('student');
 assert.deepEqual(tokens.sort(),['Bearer admin','Bearer student']);
 assert.ok(!has('admin')&&!has('student'));
});

test('New tuition, regional estimates and published overrides stay distinct',async()=>{
 assert.equal(coursePrice('AI','Example'),100);
 assert.equal(tuitionLabel,Number(100).toLocaleString('ar')+' دولار أمريكي');
 for(const [id,total] of [['YE-N',50000],['YE-S',150000],['SA',375],['US',100]]){
  const region=countries.find(c=>c[0]===id);
  assert.equal(localPrice(region),total.toLocaleString('ar')+' '+region[2]);
  assert.equal(localPrice(region,50),(total/2).toLocaleString('ar')+' '+region[2]);
 }
 await syncCatalog(async()=>[{specialty:'AI',title:'Example',price_usd:108}]);
 assert.equal(coursePrice('AI','Example'),108);
});
