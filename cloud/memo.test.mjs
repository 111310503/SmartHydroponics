import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('mobile daily notes are local, date-specific and protect unsaved edits',()=>{
  const read=file=>readFileSync(new URL('../frontend/monitor/'+file,import.meta.url),'utf8');
  const html=read('index.html'), js=read('app.js');
  const ids=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],{value:'',setAttribute(){},replaceChildren(){},removeAttribute(){},addEventListener(){}}]));
  const el=k=>ids[k], dlg=ids.memoDialog, note=ids.memoText;
  let approve=false, calendar=false;
  ids.calendarOpen.click=()=>calendar=true;
  dlg.showModal=()=>dlg.open=true;
  dlg.close=()=>dlg.open=false;
  ids.memoList.replaceChildren=()=>{};
  ids.memoList.append=b=>ids.memoList.row=b;
  const localStorage={};
  Object.defineProperties(localStorage,{
    getItem:{value:k=>localStorage[k]??null},setItem:{value:(k,v)=>localStorage[k]=v},removeItem:{value:k=>delete localStorage[k]}
  });
  vm.runInNewContext(js.slice(js.indexOf("el('phoneToday').onclick"),js.indexOf('\nrefresh();',js.indexOf('// Daily memos'))),
    {el,localStorage,location:{hash:''},crypto,setInterval(){},document:{addEventListener(){},createElement:()=>({})},confirm:()=>approve});
  ids.phoneToday.onclick();assert.equal(calendar,true);
  ids.phoneMemo.onclick();ids.privateTab.onclick();assert.equal(dlg.open,true);
  const day=ids.memoDate.value;
  note.value='A 組觀察';note.oninput();ids.memoClose.onclick();assert.equal(dlg.open,true);
  ids.memoSave.onclick();ids.memoClose.onclick();ids.phoneMemo.onclick();ids.privateTab.onclick();assert.equal(note.value,'A 組觀察');
  ids.memoDate.value='2020-01-01';ids.memoDate.onchange();assert.equal(note.value,'');
  ids.memoList.row.onclick();assert.equal(ids.memoDate.value,day);
  ids.memoDelete.onclick();assert.equal(note.value,'A 組觀察');
  approve=true;ids.memoDelete.onclick();assert.equal(Object.keys(localStorage).length,0);
});
import worker from './worker.mjs';
test('team memo access, conflicts, private image lifecycle',async()=>{
  let row=null;
  const files=new Map();
  const env={OPERATOR_CODE_HASH:Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('test'))).toString('hex'),
    BUCKET:{put:async(k,v)=>files.set(k,v),get:async k=>({body:files.get(k)}),delete:async k=>files.delete(k)},
    DB:{prepare(sql){return {all:()=>({results:row?[row]:[]}),bind(...v){return {
      first:()=>row&&{...row},all:()=>({results:row&&!row.deleted&&row.day===v[0]?[row]:[]}),
      run(){if(sql.startsWith('INSERT')){
        const [id,day,author,body,photo,updated]=v;
        row={id,day,author,body,photo,updated,revision:1};
      }else{
        const [author,body,photo,updated,deleted]=v;
        Object.assign(row,{author,body,photo,updated,deleted,revision:row.revision+1});
      }return {meta:{changes:1}};}
    };}};}}};
  const day='2026-12-28',id=crypto.randomUUID();
  const call=(data,code='test',query='?day='+day)=>worker.fetch(new Request('https://example.org/api/memos'+query,{
    method:data?'POST':'GET',headers:{Authorization:'Bearer '+code},body:data?JSON.stringify(data):undefined}),env);
  const entry={day,id,author:'甲',body:'觀察',revision:0,photo:'/9j/2Q=='};
  assert.equal((await call(null,'wrong')).status,401);
  assert.equal((await call(entry,'wrong')).status,401);
  assert.equal((await call({...entry,author:''})).status,400);
  assert.equal((await call({...entry,photo:'abcd'})).status,400);
  assert.equal((await call(entry)).status,200);
  assert.equal((await (await call()).json()).rows[0].author,'甲');
  assert.equal((await call(entry)).status,409);
  assert.equal((await call(null,'wrong','?photo='+id)).status,401);
  const photo=await call(null,'test','?photo='+id);
  assert.equal(photo.headers.get('Content-Type'),'image/jpeg');
  assert.match(photo.headers.get('Cache-Control'),/no-store/);
  assert.equal((await call({...entry,revision:1,photo:undefined})).status,200);
  assert.equal(files.size,1);
  assert.equal((await call({...entry,revision:2,remove:true})).status,200);
  assert.equal(files.size,0);
  assert.equal((await (await call()).json()).rows.length,0);
});
