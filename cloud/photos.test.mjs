import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './worker.mjs';
import {test} from 'node:test';

test('daily photos require an operator, keep same-day batches and serve individual JPEGs', async () => {
  const objects = new Map();
  const env = {
    OPERATOR_CODE_HASH: Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('fixture'))).toString('hex'),
    BUCKET: {
      put: async (key,value) => objects.set(key,Buffer.from(value)),
      list: async () => ({objects:Array.from(objects.keys(),key=>({key}))}),
      get: async (key,{range:{offset,length}}) => objects.has(key)
        ? {body:objects.get(key).subarray(offset,offset+length)} : null
    }
  };
  const call = (url,init) => worker.fetch(new Request('https://example.test'+url,init),env);
  const post = (photos,code='fixture',date='2026-12-26') => call('/api/photos',{
    method:'POST',headers:{Authorization:'Bearer '+code,'Content-Type':'application/json'},
    body:JSON.stringify({date,photos})
  });
  const pics = ['tower','lettuce'].map(name => readFileSync(new URL('../frontend/monitor/'+name+'.jpg',import.meta.url),'base64'));
  assert.equal((await post(pics,'wrong')).status,401);
  assert.equal((await post(pics,'fixture','2026-02-30')).status,400);
  assert.equal((await post([...pics,...pics,...pics])).status,400);
  assert.equal((await post([pics[0],'invalid'])).status,400);
  assert.equal(objects.size,0);
  assert.equal((await post([...pics,...pics])).status,201);
  assert.equal((await post([pics[0]])).status,201);
  const rows = await (await call('/api/photos')).json();
  assert.equal(rows.length,5);
  for (const [i,row] of rows.entries()) {
    assert.equal(row.date,'2026-12-26');
    const res = await call(row.src);
    assert.equal(res.headers.get('Content-Type'),'image/jpeg');
    assert.equal(Buffer.from(await res.arrayBuffer()).toString('base64'),pics[i%2]);
  }
  const seed=await call('/api/photos',{method:'POST',
    headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},
    body:JSON.stringify({date:'2026-12-27',batch:3,photos:[pics[0]]})});
  const [image]=await seed.json();
  assert.equal(image.batch,3);
  assert.equal((await call(image.src)).status,200);
  assert.equal((await (await call('/api/photos')).json()).filter(r=>r.batch===3).length,1);
  for(const tower of ['A','B']){
    const upload=await call('/api/photos',{method:'POST',
      headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},
      body:JSON.stringify({date:'2026-12-27',batch:3,tower,views:2,photos:pics})});
    const [row]=await upload.json();
    assert.equal(row.tower,tower);assert.equal(row.batch,3);assert.equal(row.views,2);
    assert.equal((await call(row.src)).status,200);
  }
  for(const count of [1,3,4]){
    const res=await call('/api/photos',{method:'POST',
      headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},
      body:JSON.stringify({date:'2026-12-27',batch:3,tower:'A',views:count,photos:[...pics,...pics].slice(0,count)})});
    assert.equal(res.status,400);
  }
  const groups=(await (await call('/api/photos')).json()).filter(row=>row.tower);
  assert.equal(groups.length,4);
  assert.ok(groups.every(row=>row.views===2));
});

test('seedling data needs operator code and distinguishes unknown from zero', async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-26T16:01:00Z'));
  const env={
    OPERATOR_CODE_HASH: Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('fixture'))).toString('hex'),
    DB:{prepare:()=>({bind:()=>({run:async()=>({})})})}
  };
  const submit=(sprouts,day='2026-12-27',code='fixture')=>worker.fetch(new Request('https://example.test/api/nursery',{
    method:'POST',headers:{Authorization:'Bearer '+code},
    body:JSON.stringify({day,sown:32,sprouts,stage:'播種'})
  }),env);
  assert.equal((await submit(0,undefined,'wrong')).status,401);
  assert.equal((await submit(33)).status,400);
  assert.equal((await submit(0,'2026-12-28')).status,400);
  for(const n of [null,0,15])assert.equal((await (await submit(n)).json()).sprouts,n);
});
