import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
const read=name=>readFileSync(new URL('../frontend/monitor/'+name,import.meta.url),'utf8');
const src=read('plant.js'),forest=JSON.parse(read('forest.json')),window={};
vm.runInNewContext(src.slice(0,src.indexOf('function paint('))+'})();',{window});
function tray(count){
  const width=360,height=300,data=new Uint8ClampedArray(width*height*4).fill(190);
  for(let i=0;i<count;i++){
    const x=i%6*60+30,y=Math.floor(i/6)*60+30;
    for(const dx of [-4,4])for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)
      data.set([68,146,45,255],4*((y+b)*width+x+dx+a));
  }
  data.set([68,146,45,255],20);
  return {width,height,data};
}
for(const n of [0,1,17,30])test('paired cotyledons on synthetic tray '+n,()=>{
  for(const layout of [[0,0],[5,6]])assert.equal(window.findSprouts(tray(n),forest,...layout).points.length,n);
});
