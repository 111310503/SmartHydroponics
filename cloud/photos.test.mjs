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
});
