import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from './worker.mjs';

test('daily measurements use Taiwan midnight and exclude notes', async () => {
  const DB = {
    prepare(sql) {
      assert.doesNotMatch(sql,/note/);
      return {bind(...bounds) {
        assert.deepEqual(bounds,['2026-12-08T16:00:00.000Z','2026-12-09T16:00:00.000Z']);
        return sql;
      }};
    },
    async batch([air,water]) {
      assert.match(air,/avg\(temperature\)/);
      assert.match(water,/PARTITION BY tower ORDER BY measured_at DESC,id DESC/);
      assert.match(water,/WHERE position=1/);
      return [{results:[{n:0,mean:null,peak:null}]},{results:[]}];
    }
  };
  const day=d=>worker.fetch(new Request('https://example.org/api/history?day='+d),{DB});
  assert.equal((await day('2026-02-30')).status,400);
  assert.equal((await (await day('2026-12-09')).json()).water,null);
});

test('crop-specific interpretations with and without usable photos and readings',async()=>{
  const src=readFileSync(new URL('../frontend/monitor/plant.js',import.meta.url),'utf8');
  const panel={replaceChildren(){this.items=[]},append(item){this.items.push(item)}};
  const document={getElementById:()=>panel,createElement:()=>({})};
  const window={};
  let data;
  vm.runInNewContext(src.slice(0,src.indexOf('function paint('))+'})();',{
    document,window,AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:true,json:async()=>data})
  });
  async function report(batch,stats) {
    await window.cropContextReport(data.day,batch,stats);
    return panel.items.map(node=>node.textContent).join(' ');
  }
  data={day:'2026-12-09',air:{mean:20,peak:24,n:4},water:{ec:1400,ph:5.8,measured_at:'2026-12-08T16:05:00Z'}};
  assert.match(await report(2),/曾達 24°C.*EC 在參考範圍內.*pH 低於參考範圍.*00:05/);
  assert.match(await report(1,{yellow:.3}),/冬、夏兩類.*EC 低於參考範圍.*照片偏黃/);
  data={day:'2026-11-10',air:{n:0},water:null};
  assert.match(await report(1),/缺少當日實測/);
});

test('A/B water uses a single batch, rejects invalid pairs and converts EC independently',async()=>{
  const batches=[];
  const env={OPERATOR_CODE_HASH:Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('test'))).toString('hex'),
    DB:{prepare(sql){assert.match(sql,/INSERT INTO water.*tower/);return {bind:(...args)=>args};},
        async batch(rows){batches.push(rows);return rows.map((_,i)=>({meta:{last_row_id:i+1}}));}}};
  const a={tower:'A',ec:1.25,ec_unit:'mS/cm',ph:6,water_temperature:22,note:'one'};
  const b={tower:'B',ec:950,ec_unit:'uS/cm',ph:6.5,water_temperature:23,note:'two'};
  const send=(readings,code='test')=>worker.fetch(new Request('https://example.org/api/water',{method:'POST',
    headers:{Authorization:'Bearer '+code},body:JSON.stringify({measured_at:'2025-01-01T08:00:00+08:00',readings})}),env);
  assert.equal((await send([a,b],'wrong')).status,401);
  for(const invalid of [[a,a],[a,{...b,ph:15}],[{...a,tower:'C'}],[]])assert.equal((await send(invalid)).status,400);
  assert.equal(batches.length,0);
  assert.equal((await send([a,b])).status,201);
  assert.deepEqual(batches[0].map(row=>row.slice(1)),[[1250,22,6,'one','A'],[950,23,6.5,'two','B']]);
  assert.equal((await send([b])).status,201);
  assert.equal(batches[1].length,1);
});
