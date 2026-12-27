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
  for (const group of Object.keys(fields)) {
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
  el('waterTime').textContent = data.water ? formatDate(data.water.measured_at) : '尚未回報';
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
  if (kind === 'water') titles.push('備註');
  const header = head.insertRow();
  for (const title of titles) {
    const th = document.createElement('th');
    th.textContent = title;
    header.append(th);
  }
  for (const row of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = formatDate(row.measured_at);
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
  const url = '/api/history?kind=' + kind;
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
el('kind').onchange = () => {
  document.querySelector('thead').replaceChildren();
  document.querySelector('tbody').replaceChildren();
  refresh();
};
el('metric').onchange = drawChart;
window.addEventListener('resize',drawChart);
const form = el('form');
el('add').onclick = () => {
  const now = new Date();
  form.elements.measured_at.value = new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  el('error').textContent = '';
  el('entry').showModal();
};
el('cancel').onclick = () => el('entry').close();
form.onsubmit = async event => {
  event.preventDefault();
  const {code,...body} = Object.fromEntries(new FormData(form));
  for (const [key] of fields.water) body[key] = Number(body[key]);
  body.measured_at = new Date(body.measured_at).toISOString();
  el('save').disabled = true;
  try {
    await getData('/api/water',{
      method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+code.trim()},
      body:JSON.stringify(body)
    });
    form.reset();
    el('entry').close();
    await refresh();
    el('notice').textContent = '已儲存水質紀錄，可在歷史紀錄查看。';
  } catch (error) {
    el('error').textContent = error instanceof TypeError || error.name === 'AbortError'
      ? '無法確認是否已儲存，請先檢查歷史紀錄。' : error.message;
  } finally {
    el('save').disabled = false;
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
  el('phoneMemo').onclick=()=>{selectDay(today());dialog.showModal();};
  date.onchange=()=>selectDay(date.value);
  el('memoToday').onclick=()=>selectDay(today());
  note.oninput=()=>{update();status.textContent=note.value===saved?'':'尚未儲存';};
  el('memoSave').onclick=()=>write(false);
  el('memoDelete').onclick=()=>write(true);
  el('memoClose').onclick=()=>{if(discard())dialog.close();};
  dialog.oncancel=e=>{if(!discard())e.preventDefault();};
})();
refresh();
setInterval(refresh,15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
