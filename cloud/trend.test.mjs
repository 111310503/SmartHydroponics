import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../frontend/monitor/'+f,import.meta.url),'utf8');
test('linked plots distinguish missing samples, real zero and one-sided photos',async()=>{
  let download;
  const element=()=>({value:'',dataset:{},lastChild:{},children:[],classList:{toggle(){},add(){}},
    querySelectorAll:()=>[],append(){},addEventListener(){},reportValidity:()=>true,
    replaceChildren(){this.children=[];},insertRow(){const row={insertCell:element};this.children.push(row);return row;},
    click(){this.onclick?.();},showModal(){this.open=true;}});
  const ids=Object.fromEntries([...read('index.html').matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],element()]));
  const document={getElementById:k=>ids[k],createElement:element,addEventListener(){}};
  const day='2026-12-27';
  const pics=['A','B'].flatMap(tower=>[0,1].map(i=>({date:day,batch:3,views:2,tower,taken:1,src:'/api/photos/'+tower+i})));
  pics.push(...pics.slice(0,2).map(r=>({...r,date:'2026-12-28'})));
  const getData=async url=>url==='/api/photos'?pics:{days:[{day,tracked:36000,a:28800,b:0}],plans:[]};
  const window={addEventListener(){},measurePair:async sets=>sets.map((_,i)=>({cover:i?.4:.3,green:.8,yellow:.1}))};
  const context=vm.createContext({document,window,getData,fetch:async()=>({ok:true,json:async()=>[]}),setInterval(){},setTimeout(){},
    Blob,URL:{createObjectURL:b=>{download=b;return 'fixture';}}});
  for(const file of ['lunar.js','calendar.js'])vm.runInContext(read(file),context);
  ids.trendViews.value='2';ids.trendSpan.value='7';ids.trendEnd.value='2026-12-29';ids.trendBatch.value='3';
  await ids.trendEnd.onchange();
  assert.equal(ids.trendRows.children.length,7);
  assert.match(ids.trendFocus.textContent,/缺少 B/);
  assert.match(ids.growthPlot.innerHTML,/circle/);
  ids.trendCsv.onclick();
  const csv=await download.text();
  assert.match(csv,/2026-12-27,3,2,30.00,80.00,10.00,40.00,80.00,10.00,8.0000,0.0000,10.0000/);
  assert.match(csv,/2026-12-29,3,2,,,+/);
});
