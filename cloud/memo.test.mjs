import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('mobile daily notes are local, date-specific and protect unsaved edits',()=>{
  const read=file=>readFileSync(new URL('../frontend/monitor/'+file,import.meta.url),'utf8');
  const html=read('index.html'), js=read('app.js');
  const ids=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],{}]));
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
    {el,localStorage,document:{createElement:()=>({})},confirm:()=>approve});
  ids.phoneToday.onclick();assert.equal(calendar,true);
  ids.phoneMemo.onclick();assert.equal(dlg.open,true);
  const day=ids.memoDate.value;
  note.value='A 組觀察';note.oninput();ids.memoClose.onclick();assert.equal(dlg.open,true);
  ids.memoSave.onclick();ids.memoClose.onclick();ids.phoneMemo.onclick();assert.equal(note.value,'A 組觀察');
  ids.memoDate.value='2020-01-01';ids.memoDate.onchange();assert.equal(note.value,'');
  ids.memoList.row.onclick();assert.equal(ids.memoDate.value,day);
  ids.memoDelete.onclick();assert.equal(note.value,'A 組觀察');
  approve=true;ids.memoDelete.onclick();assert.equal(Object.keys(localStorage).length,0);
});
