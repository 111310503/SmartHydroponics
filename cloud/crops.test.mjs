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
      assert.match(water,/ORDER BY measured_at DESC,id DESC LIMIT 1/);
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
