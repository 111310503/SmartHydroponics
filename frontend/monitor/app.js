const el = id => document.getElementById(id);
const tablet = /^\/tablet\/?$/.test(location.pathname);
const fields = {
  environment: [
    ['temperature','空氣溫度','°C','M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0 M12 10v8'],
    ['humidity','相對溼度','%','M12 2Q5 11 5 15a7 7 0 0 0 14 0Q19 11 12 2 M9 15q0 3 3 3'],
    ['light_raw','光敏電阻','ADC','M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1']
  ],
  water: [
    ['ec','電導度 EC','µS/cm','M14 2 4 14h7l-1 8 10-12h-7z'],
    ['water_temperature','水溫','°C','M8 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0 M16 7h4m-4 5h3m-3 5h4'],
    ['ph','酸鹼值','pH','M8 3h8M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3 M8 14h8']
  ]
};
for (const [group, items] of Object.entries(fields)) {
  el(group).innerHTML = items.map(([key,label,unit,path]) =>
    `<article><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
    <div>${label}<div><strong id="${key}">—</strong> <small>${unit}</small></div></div></article>`
  ).join('');
}
el('waterB').innerHTML=el('water').innerHTML.replaceAll('id="','id="B_');
if (tablet) {
  document.body.classList.add('tablet');
  el('mode').href = '/';
  el('mode').textContent = '網頁版';
  el('full').hidden = !document.fullscreenEnabled;
  el('full').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  };
  document.onfullscreenchange = () => {
    el('full').textContent = document.fullscreenElement ? '退出全螢幕' : '全螢幕';
  };
}
const formatDate = value => new Date(value).toLocaleString('zh-TW',{hour12:false});
const formatNumber = number => number.toLocaleString('zh-TW',{maximumFractionDigits:6});
let latest;
let request = 0;
let historyMode = false;

async function getData(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),8000);
  try {
    const response = await fetch(path,{...options,signal:controller.signal});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function showDashboard(data) {
  latest = data;
  for (const group of ['environment']) {
    for (const [key] of fields[group]) {
      el(key).textContent = data[group] ? formatNumber(data[group][key]) : '—';
    }
  }
  const now = Date.parse(data.server_time);
  el('sync').textContent = '同步於 ' + new Date(now).toLocaleTimeString('zh-TW',{hour12:false}) + ' · 每 15 秒更新';
  if (data.environment) {
    const time = data.environment.measured_at;
    const stale = now - Date.parse(time) > 180000;
    el('envTime').textContent = (stale ? '逾 3 分鐘未回報 · ' : '最近回報 · ') + formatDate(time);
  } else el('envTime').textContent = '等待感測器回報';
  const waters=data.waters||(data.water?[data.water]:[]);
  for(const tower of ['A','B']){
    const water=waters.find(row=>row.tower===tower);
    el('waterTime'+tower).textContent=water?formatDate(water.measured_at):'尚未回報';
    for(const [key] of fields.water)el((tower==='A'?'':'B_')+key).textContent=water?formatNumber(water[key]):'—';
  }
  el('waterTime').textContent=waters.some(r=>!r.tower)?'未分塔舊資料請見歷史紀錄':'分塔量測';
  drawChart();
}

function drawChart() {
  if (!latest || historyMode) return;
  const chart = el('chart');
  const width = chart.clientWidth;
  const height = chart.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  chart.width = width * ratio;
  chart.height = height * ratio;
  const ctx = chart.getContext('2d');
  ctx.scale(ratio,ratio);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#56716c';
  ctx.textAlign = 'center';
  const key = el('metric').value;
  const points = latest.trend;
  const values = points.map(point => point[key]);
  const low = Math.floor(Math.min(...values));
  const high = Math.max(low + 1,Math.ceil(Math.max(...values)));
  const end = Date.parse(latest.server_time) / 1000;
  const left = 46;
  const x = time => left + (width-left-23) * (1-(end-time)/86400);
  const y = value => 12 + (height-42)*(high-value)/(high-low);
  ctx.strokeStyle = '#dfe9e6';
  for (let i=0; i<=4; i++) {
    const line = 12 + (height-42)*i/4;
    ctx.beginPath();
    ctx.moveTo(left,line);
    ctx.lineTo(width-23,line);
    ctx.stroke();
    if (points.length) ctx.fillText(Number((high-(high-low)*i/4).toFixed(2)),21,line+4);
    const time = end - 86400 + 21600*i;
    ctx.fillText(new Date(time*1000).toTimeString().slice(0,5),x(time),height-5);
  }
  if (!points.length) {
    ctx.fillText('收到環境讀值後，這裡會顯示趨勢',width/2, height/2-12);
    return;
  }
  ctx.strokeStyle = ctx.fillStyle = '#08796e';
  ctx.lineWidth = 2;
  let previous;
  for (const point of points) {
    const px = Math.max(left,x(point.bucket));
    const py = y(point[key]);
    if (previous && point.bucket - previous.bucket === 300) {
      ctx.beginPath();
      ctx.moveTo(Math.max(left,x(previous.bucket)),y(previous[key]));
      ctx.lineTo(px,py);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(px,py,2.4,0,Math.PI*2);
    ctx.fill();
    previous = point;
  }
}

function renderTable(kind, rows) {
  const head = document.querySelector('thead');
  const body = document.querySelector('tbody');
  head.replaceChildren();
  body.replaceChildren();
  const titles = ['量測時間', ...fields[kind].map(([,label,unit]) => label+' ('+unit+')')];
  if (kind === 'water') {titles.splice(1,0,'塔別');titles.push('備註');}
  const header = head.insertRow();
  for (const title of titles) {
    const th = document.createElement('th');
    th.textContent = title;
    header.append(th);
  }
  for (const row of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = formatDate(row.measured_at);
    if(kind==='water')tr.insertCell().textContent=row.tower?row.tower+' 塔':'未分塔';
    for (const [key] of fields[kind]) tr.insertCell().textContent = formatNumber(row[key]);
    if (kind === 'water') tr.insertCell().textContent = row.note;
    Array.from(tr.cells).forEach((cell,i) => cell.dataset.label = titles[i]);
  }
  if (!rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = titles.length;
    cell.textContent = '尚無紀錄';
  }
}

async function refresh() {
  const id = ++request;
  const kind = el('kind').value;
  el('towerFilter').hidden=kind!=='water';
  const url = '/api/history?kind=' + kind+(kind==='water'?'&tower='+el('towerFilter').value:'');
  el('export').href = url + '&format=csv';
  try {
    const data = await getData(historyMode ? url : '/api/dashboard');
    if (request !== id) return;
    el('notice').textContent = '';
    if (historyMode) renderTable(kind,data.records);
    else showDashboard(data);
  } catch {
    if (request !== id) return;
    el('notice').textContent = '無法更新，畫面可能保留舊資料。系統會自動重試。';
    el('sync').textContent = '連線中斷';
  }
}
function switchView(records) {
  historyMode = records;
  el('dashboard').hidden = records;
  el('records').hidden = !records;
  el('overview').setAttribute('aria-pressed',!records);
  el('history').setAttribute('aria-pressed',records);
  document.body.classList.remove('analysisOnly');
  phoneActive(records ? 'History' : 'Home');
  refresh();
}
el('overview').onclick = () => switchView(false);
el('history').onclick = () => switchView(true);
el('towerFilter').onchange=el('kind').onchange = () => {
  document.querySelector('thead').replaceChildren();
  document.querySelector('tbody').replaceChildren();
  refresh();
};
el('metric').onchange = drawChart;
window.addEventListener('resize',drawChart);
const form = el('form');
function setupWater(){
  for(const tower of ['A','B']){
    const set=el('fields'+tower),ec=el('ecInput'+tower),unit=form.elements[tower+'_ec_unit'];
    set.disabled=set.hidden=!el('towerChoice').value.includes(tower);
    let scale=unit.value==='mS/cm'?1000:1;
    function hint(){
      ec.max=String(1000000/scale);
      el('ecHint'+tower).textContent=ec.value&&ec.validity.valid?'換算後 '+formatNumber(ec.valueAsNumber*scale)+' µS/cm':'1 mS/cm 等於 1,000 µS/cm';
    }
    ec.oninput=hint;
    unit.onchange=()=>{
      const next=unit.value==='mS/cm'?1000:1;
      if(ec.value)ec.value=String(Number((ec.valueAsNumber*scale/next).toPrecision(15)));
      scale=next;hint();
    };
    hint();
  }
}
el('towerChoice').onchange=setupWater;
el('entry').oncancel=e=>{if(el('save').disabled)e.preventDefault();};
el('entry').onclose=()=>{form.reset();setupWater();};
el('add').onclick = () => {
  const now = new Date();
  form.elements.measured_at.value = new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  el('error').textContent = '';
  setupWater();el('entry').showModal();el('entry').scrollTop=0;
};
el('cancel').onclick = () => el('entry').close();
form.onsubmit = async event => {
  event.preventDefault();
  const input=new FormData(form),code=input.get('code');
  const readings=[...el('towerChoice').value].map(tower=>{
    const read=key=>input.get(tower+'_'+key);
    return {tower,ec:Number(read('ec')),ec_unit:read('ec_unit'),water_temperature:Number(read('water_temperature')),ph:Number(read('ph')),note:read('note')};
  });
  const body={measured_at:new Date(input.get('measured_at')).toISOString(),readings};
  el('cancel').disabled = el('save').disabled = true;
  try {
    await getData('/api/water',{
      method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+code.trim()},
      body:JSON.stringify(body)
    });
    form.reset();
    el('entry').close();
    await refresh();
    el('notice').textContent = '已儲存 '+readings.map(r=>r.tower+' 塔').join('、')+' 水質紀錄。';
  } catch (error) {
    el('error').textContent = error instanceof TypeError || error.name === 'AbortError'
      ? '無法確認是否已儲存，請先檢查歷史紀錄。' : error.message;
  } finally {
    el('cancel').disabled = el('save').disabled = false;
  }
};
function phoneActive(view) {
  for (const tab of ['Home','AI','History']) {
    el('phone'+tab).setAttribute('aria-pressed',String(tab === view));
  }
}
const compact = matchMedia('(max-width: 700px)');
function adjustPhone() {
  const phone = compact.matches || /^\/mobile\/?$/.test(location.pathname);
  document.body.classList.toggle('phone',phone);
  if (!phone) document.body.classList.remove('analysisOnly');
  phoneActive(historyMode ? 'History' : document.body.classList.contains('analysisOnly') ? 'AI' : 'Home');
  requestAnimationFrame(drawChart);
}
compact.addEventListener('change',adjustPhone);
adjustPhone();
for (const tab of ['Home','AI','History']) {
  el('phone'+tab).onclick = () => {
    if(tab==='AI')return el('lettuceTrend').click();
    switchView(tab === 'History');
    document.body.classList.toggle('analysisOnly',tab === 'AI');
    phoneActive(tab);
    window.scrollTo(0,0);
  };
}
el('phoneWater').onclick = () => el('add').click();
el('phoneToday').onclick = () => el('calendarOpen').click();
// Daily memos stay in this browser.
(() => {
  const dialog=el('memoDialog'), date=el('memoDate'), note=el('memoText');
  const status=el('memoStatus'), list=el('memoList'), prefix='hydro.memo.v1.';
  let day='', saved='';
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date());
  const discard=()=>note.value===saved || confirm('備忘錄尚未儲存，確定放棄變更？');
  function renderList(){
    list.replaceChildren();
    const keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix)&&/^\d{4}-\d\d-\d\d$/.test(k.slice(prefix.length))).sort().reverse();
    if(!keys.length)list.textContent='尚無備忘錄';
    for(const key of keys){
      const button=document.createElement('button'), d=key.slice(prefix.length);
      button.textContent=d+'　'+localStorage.getItem(key).slice(0,48);
      button.onclick=()=>selectDay(d);
      list.append(button);
    }
  }
  function selectDay(next){
    if(!next || (next===day&&dialog.open) || (dialog.open&&!discard())){date.value=day;return;}
    date.value=day=next;
    try{
      note.value=saved=localStorage.getItem(prefix+day)||'';
      note.disabled=false;
      renderList();
      status.textContent=saved?'已載入本機備忘錄':'';
    }catch{
      note.value=saved='';
      note.disabled=true;
      status.textContent='無法讀取本機資料，請確認瀏覽器允許網站儲存。';
    }
    update();
    dialog.scrollTop=0;
  }
  function update(){
    el('memoSave').disabled=note.disabled||!note.value.trim()||note.value===saved;
    el('memoDelete').hidden=!saved;
  }
  function write(remove){
    if(remove&&!confirm('確定刪除 '+day+' 的備忘錄？'))return;
    try{
      if(localStorage.getItem(prefix+day)!==(saved||null)){
        status.textContent='其他分頁已修改這天的備忘錄，請先複製文字再重新開啟。';return;
      }
      if(remove)localStorage.removeItem(prefix+day);
      else localStorage.setItem(prefix+day,note.value);
      saved=remove?'':note.value;
      note.value=saved;
      update();
      renderList();
      status.textContent=remove?'已刪除':'已儲存在此裝置';
    }catch{status.textContent='儲存失敗，請先複製文字並檢查裝置空間。';}
  }
  date.onchange=()=>selectDay(date.value);
  el('memoToday').onclick=()=>selectDay(today());
  note.oninput=()=>{update();status.textContent=note.value===saved?'':'尚未儲存';};
  el('memoSave').onclick=()=>write(false);
  el('memoDelete').onclick=()=>write(true);
  const $=el, message=$('teamStatus'), dayInput=$('teamDay'), name=$('teamName'), body=$('teamBody');
  const picker=$('teamFile'), preview=$('teamPreview'), rows=$('teamRows');
  let deviceKey='';
  function boardKey(){
    if(!deviceKey){
      try{deviceKey=localStorage.getItem('hydro.board.key')||crypto.randomUUID();
        localStorage.setItem('hydro.board.key',deviceKey);
      }catch{deviceKey=crypto.randomUUID();}
    }
    return deviceKey;
  }
  let selected='', editing=null, draftId='', imported='', pending=false, local=false, serial=0, photoChange;
  const link=/^#memo=(20\d\d-\d\d-\d\d)(?:\/([a-f0-9-]{36}))?$/.exec(location.hash);
  let wanted=link?.[2];
  const urls=[];
  function objectUrl(file){const url=URL.createObjectURL(file);urls.push(url);return url;}
  function clearRows(){
    rows.replaceChildren();
    while(urls.length)URL.revokeObjectURL(urls.pop());
  }
  const dirty=()=>body.value!==(editing?.body||'')||name.value!==(editing?.author||'')||photoChange!==undefined;
  const leave=()=>!pending&&(local?discard():!dirty()||confirm('尚未同步，確定放棄變更？'));
  function edit(row=null,src=''){
    editing=row;draftId=row?.id||crypto.randomUUID?.()||'';
    name.value=row?.author||'';body.value=row?.body||'';
    photoChange=undefined;picker.value='';
    preview.hidden=$('clearTeamImage').hidden=!row?.image;
    if(src)preview.src=src;else preview.removeAttribute('src');
    $('teamHeading').textContent=row?'編輯留言':'新增留言';
  }
  function mode(isLocal){
    local=isLocal;
    $('teamPane').hidden=local;$('localPane').hidden=!local;
    $('sharedTab').setAttribute('aria-pressed',String(!local));
    $('privateTab').setAttribute('aria-pressed',String(local));
    if(local){selectDay(selected||today());}
    else{
      edit();dayInput.value=selected;
      dayInput.max=today();dayInput.min='2026-12-27';
      task(()=>loadDay(selected));
    }
    dialog.scrollTop=0;
  }
  async function api(path='',data){
    const res=await fetch('/api/board'+path,{method:data?'POST':'GET',cache:'no-store',
      headers:{'X-Board-Key':boardKey(),...(data?{'Content-Type':'application/json'}:{})},
      body:data?JSON.stringify(data):undefined});
    if(!res.ok)throw Error((await res.json()).error||'同步失敗');
    return path.startsWith('?photo=')?res.blob():res.json();
  }
  async function task(fn){
    if(pending)return;
    pending=true;$('memoTeam').inert=true;message.textContent='同步中…';
    try{await fn();}catch(e){message.textContent=e instanceof TypeError?'連線中斷，請確認紀錄後再試。':e.message;}
    finally{pending=false;$('memoTeam').inert=false;}
  }
  function action(label,handler){
    const b=document.createElement('button');b.textContent=label;b.onclick=handler;return b;
  }
  let snapshot='';
  async function loadDay(d,existing){

    const data=existing||await api('?day='+encodeURIComponent(d));
    snapshot=JSON.stringify(data);
    ++serial;
    selected=dayInput.value=d;clearRows();edit();
    $('teamSubmit').textContent='公開送出';
    $('teamDays').replaceChildren(new Option('選擇有紀錄的日期',''),...data.days.map(x=>new Option(x,x)));
    for(const r of data.rows){
      const card=document.createElement('article'),title=document.createElement('strong'),text=document.createElement('p');
      title.textContent=r.author+' · '+new Date(r.updated).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'});
      text.textContent=r.body;card.append(title,text);
      let src='';
      if(r.image){
        const img=new Image();img.alt='讀取圖片中';card.append(img);
        const version=serial;
        api('?photo='+r.id).then(blob=>{
          if(version!==serial)return;
          src=img.src=objectUrl(blob);img.alt='留言照片';
          if(editing?.id===r.id&&photoChange===undefined)preview.src=src;
        }).catch(()=>{img.alt='照片載入失敗，請按更新';});
      }
      if(r.mine)card.append(action('編輯',()=>{if(leave()){edit(r,src);name.focus();}}),
        action('刪除',()=>{if(leave()&&confirm('刪除這則留言與附圖？'))task(async()=>{
          await api('',{id:r.id,day:d,revision:r.revision,remove:true});edit();await loadDay(d);
        });}));
      rows.append(card);
      if(wanted===r.id){card.className='memoTarget';card.scrollIntoView({block:'center'});wanted='';}
    }
    message.textContent=data.rows.length?'已同步 '+data.rows.length+' 則':'這天還沒有留言。';
    if(imported){body.value=imported;imported='';message.textContent='已帶入本機內容，填妥姓名後按公開送出才會分享。';}
  }
  function change(d){
    dayInput.value=selected;$('teamDays').value='';
    if(d&&leave())task(()=>loadDay(d));
  }
  $('teamReload').onclick=()=>change(selected);
  dayInput.onchange=()=>change(dayInput.value);
  $('teamDays').onchange=()=>change($('teamDays').value);
  function lock(){
    ++serial;snapshot=imported='';$('teamDays').replaceChildren();
    clearRows();edit();message.textContent='';
  }
  $('teamNew').onclick=()=>{if(leave())edit();};
  $('clearTeamImage').onclick=()=>{picker.value='';photoChange=null;preview.hidden=$('clearTeamImage').hidden=true;preview.removeAttribute('src');};
  picker.onchange=()=>task(async()=>{
    const file=picker.files[0];
    if(!file){message.textContent='';return;}
    if(file.size>15000000)throw Error('請選擇 15 MB 以內的照片');
    const img=new Image();img.src=objectUrl(file);
    try{await img.decode();}catch{throw Error('無法讀取，請改用 JPG 或 PNG');}
    const canvas=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(img.width,img.height));
    canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    const result=canvas.toDataURL('image/jpeg',.82).split(',')[1];
    if(!result||result.length>1800000)throw Error('圖片太大，請選擇其他照片');
    preview.src=img.src;preview.hidden=$('clearTeamImage').hidden=false;photoChange=result;
    message.textContent='圖片已選取，儲存後上傳。';
  });
  $('teamSubmit').onclick=()=>task(async()=>{
    if(!name.value.trim()||!body.value.trim())throw Error('請輸入姓名和留言內容');
    await api('',{id:draftId,revision:editing?.revision||0,day:selected,author:name.value,body:body.value,photo:photoChange});
    edit();await loadDay(selected);dialog.scrollTop=0;
    message.textContent='已公開留言，午夜整理到 Notion。';
  });
  $('privateTab').onclick=()=>{if(!local&&leave()){lock();mode(true);}};
  $('sharedTab').onclick=()=>{if(local&&leave())mode(false);};
  $('shareLocal').onclick=()=>{
    if(!note.value.trim()||note.value!==saved){status.textContent='請先儲存本機筆記';return;}
    selected=day;imported=saved;mode(false);
  };
  $('phoneMemo').onclick=()=>{selected=link?.[1]||today();mode(false);dialog.showModal();};
  $('memoClose').onclick=()=>{if(leave())dialog.close();};
  dialog.oncancel=e=>{if(!leave())e.preventDefault();};
  dialog.addEventListener('close',()=>{lock();note.value=saved='';list.replaceChildren();day='';});
  async function refreshMemos(){
    if(document.hidden||!dialog.open||local||pending||editing||dirty())return;
    const version=serial,d=selected;
    try{
      const data=await api('?day='+d);
      if(version===serial&&!pending&&!editing&&!dirty()&&JSON.stringify(data)!==snapshot)await loadDay(d,data);
    }catch{if(version===serial)message.textContent='自動同步失敗，請按更新';}
  }
  setInterval(refreshMemos,30000);
  document.addEventListener('visibilitychange',refreshMemos);
  if(link)$('phoneMemo').click();
})();
refresh();
setInterval(refresh,15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
