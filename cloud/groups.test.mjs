import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import worker from './worker.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('Taipei daily schedule, overnight, preserve manual bits',()=>{
  const source=read('./worker.mjs');
  const calc=vm.runInNewContext(source.slice(source.indexOf('function scheduledMask'),source.indexOf('async function plansFor'))+';scheduledMask');
  const a={tower:'A',enabled:1,start:'06:00',stop:'18:00'};
  const b={tower:'B',enabled:1,start:'20:00',stop:'04:00'};
  for(let h=0;h<24;h++)for(let m=0;m<60;m++){
    const now=(86400+(h-8)*3600+m*60);
    const left=h>=6&&h<18?15:0,right=h>=20||h<4?240:0;
    assert.equal(calc(0,[a,b],now),left|right);
    assert.equal(calc(0xa3,[a],now),left|0xa0);
    assert.equal(calc(0xa3,[b],now),right|3);
  }
});
test('plans reject invalid time and wrong credentials, save groups independently',async()=>{
  const rows={};
  const env={OPERATOR_CODE_HASH:Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('test'))).toString('hex'),
    DB:{prepare:()=>({all:()=>({results:Object.values(rows)}),bind:(tower,enabled,start,stop)=>({run:()=>rows[tower]={tower,enabled,start,stop}})})}};
  const set=(tower,stop,code='test')=>worker.fetch(new Request('https://example.test/api/light-plan',{method:'POST',
    headers:{Authorization:'Bearer '+code},body:JSON.stringify({tower,enabled:true,start:'08:00',stop})}),env);
  assert.equal((await set('A','14:00','wrong')).status,401);
  for(const t of ['08:00','24:05','12:60'])assert.equal((await set('A',t)).status,400);
  await set('A','16:00');
  assert.equal((await (await set('B','20:00')).json()).plans.length,2);
  assert.equal(rows.A.stop,'16:00');
});
test('comparison uses both groups and refuses reused images',async()=>{
  const src=read('../frontend/monitor/plant.js'),window={};
  const fake='async function measure(src){return {fingerprint:src,cover:src/100,green:0.6,yellow:0.1}}';
  vm.runInNewContext(src.slice(0,src.indexOf('async function measure'))+fake+
    src.slice(src.indexOf('async function dailyMetrics'),src.indexOf('function paint('))+'})();',
    {window,fetch:async()=>({ok:true,json:async()=>[]})});
  const [a,b]=await window.measurePair([[10,20,30,40],[50,60,70,80]],4);
  assert.equal(a.cover,.25);assert.equal(b.cover,.65);
  const [left,right]=await window.measurePair([[10,30],[50,70]],2);
  assert.equal(left.cover,.2);assert.equal(right.cover,.6);
  await assert.rejects(window.measurePair([[10,30],[30,40]],2),/重複/);
  await assert.rejects(window.measurePair([[10],[10]],1),/重複/);
  await assert.rejects(window.measurePair([[10],[20]],4),/不足/);
});
