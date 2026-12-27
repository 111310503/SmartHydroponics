(() => {
  const byId = id => document.getElementById(id);
  const dialog = byId('calendar');
  const taipei = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const weeks = '日一二三四五六';
  const characters = {};
  for (const pair of (
    '闰閏 腊臘 龙龍 马馬 鸡雞 猪豬 节節 阳陽 头頭 惊驚 蛰蟄 谷穀 满滿 种種 处處 ' +
    '开開 绘繪 齐齊 斋齋 庙廟 灶灶 谢謝 订訂 纳納 问問 归歸 宁寧 帐帳 进進 坟墳 启啟 钻鑽 寿壽 殓殮 ' +
    '门門 动動 竖豎 坏壞 补補 盖蓋 厕廁 仓倉 涂塗 桥橋 筑築 扫掃 饰飾 墙牆 挂掛 财財 买買 车車 产產 佣傭 ' +
    '货貨 机機 经經 络絡 酝醞 酿釀 铸鑄 渔漁 结結 网網 养養 习習 艺藝 学學 发髮 见見 贵貴 针針 ' +
    '猎獵 会會 亲親 医醫 词詞 讼訟 库庫 疗療 诸諸 馀餘 丧喪 断斷 蚁蟻 无無 东東'
  ).split(' ')) characters[pair[0]] = pair[1];

  function traditional(text) {
    return Array.from(text, char => characters[char] || char).join('');
  }

  function lunarDate(lunar) {
    return traditional(lunar.getMonthInChinese()+'月'+lunar.getDayInChinese());
  }

  function termText(lunar) {
    const next = lunar.getNextJieQi(true);
    const date = next.getSolar();
    const current = lunar.getJieQi() ? '今日節氣 ' + lunar.getJieQi() : lunar.getPrevJieQi(true).getName()+'期間';
    return traditional(current+' · '+date.getMonth()+'/'+date.getDay()+' '+next.getName());
  }

  function dateText(lunar) {
    return traditional(lunar.getYearInGanZhi()+'年 · '+lunarDate(lunar));
  }

  let today;
  let selected;
  const photos = new Map();
  const published = new Map();
  const uploads = new Map();
  const seedPhotos = new Map(), seedRows = new Map();
  const sowDay = '2026-12-27';
  let nurseryMode = true, seedReady = false, editingDay, revision = 0;
  const seedPanel = byId('nursery');
  const latestSeed=key=>seedRows.get([...seedRows.keys()].filter(d=>d<=key).sort().pop());
  const overhead=key=>batchOf(key)===3 && latestSeed(key)?.stage!=='移植';
  function updateHome(){
    const key=taipei.format(new Date()),row=latestSeed(key);
    byId('seedAge').textContent='第 '+Math.round((Date.parse(key)-Date.parse(sowDay))/86400000)+' 天';
    byId('seedToday').textContent=row?.sprouts!=null ?
      '發芽 '+row.sprouts+' / '+row.sown+' 粒 · '+(100*row.sprouts/row.sown).toFixed(1)+'%' : '今日育苗';
    byId('seedLatest').textContent=row?row.day+' · '+row.stage+(row.day===key?' · 已回報':' · 最近紀錄'):'育苗海綿 · 目標 30 株';
    byId('quickShot').lastChild.textContent=row?.stage==='移植'?'新增照片':'拍俯視照';
  }
  function seedInfo(key) {
    const row = seedRows.get(key);
    const previous = [...seedRows.keys()].filter(d=>d<key).sort().pop();
    const old = seedRows.get(previous);
    const elapsed = Math.round((Date.parse(key)-Date.parse(sowDay))/86400000);
    byId('seedDay').textContent = '小白菜育苗 · 第 '+elapsed+' 天';
    const known = row?.sprouts != null;
    byId('seedProgress').hidden = !known;
    if (known) {
      byId('seedProgress').max=row.sown;
      byId('seedProgress').value=row.sprouts;
    }
    const future = key>taipei.format(new Date());
    byId('seedSummary').textContent = !seedReady ? '正在讀取育苗紀錄…' : future ? '尚未到這一天' :
      row ? row.stage+' · 已播 '+row.sown+' 粒'+(known?' · 發芽 '+row.sprouts+' 粒（'+(row.sprouts/row.sown*100).toFixed(1)+'%）':' · 尚未觀察發芽數') :
      '當天尚未回報'+(old?' · 上次紀錄 '+previous.slice(5)+' '+old.stage:'');
    byId('seedEdit').hidden = future || !seedReady;
    if (editingDay===key && byId('seedEdit').open) return;
    editingDay=key;
    byId('seedEdit').open=false;
    byId('seedEdit').querySelector('summary').textContent=row?'修改當日紀錄':'填寫育苗紀錄';
    byId('seedCode').value='';
    byId('sown').value=row?.sown??old?.sown??'';
    byId('sprouts').value=row?.sprouts??'';
    byId('seedStage').value=row?.stage||old?.stage||'播種';
    byId('seedMessage').textContent='';
  }
  async function loadSeeds() {
    const ticket=++revision;
    try {
      const response=await fetch('/api/nursery',{cache:'no-store'});
      if (!response.ok) throw new Error();
      const rows=await response.json();
      if (ticket!==revision) return;
      seedRows.clear();
      for (const row of rows) seedRows.set(row.day,row);
      seedReady=true;
      updateHome();
      if (dialog.open) render(selected);
    } catch {
      if(ticket===revision) byId('seedSummary').textContent='讀取失敗，請重新開啟農民曆。';
    }
  }
  byId('seedForm').onsubmit=async event=>{
    event.preventDefault();
    const day=editingDay, sown=Number(byId('sown').value);
    const sprouts=byId('sprouts').value===''?null:Number(byId('sprouts').value);
    const stage=byId('seedStage').value;
    const msg=byId('seedMessage');
    if (sprouts>sown) {msg.textContent='發芽粒數不能超過播種粒數。';return;}
    byId('seedSave').disabled=true;
    try {
      const response=await fetch('/api/nursery',{method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+byId('seedCode').value.trim()},
        body:JSON.stringify({day,sown,sprouts,stage})});
      const row=await response.json();
      if (!response.ok) {if(day===editingDay)msg.textContent=row.error;return;}
      revision++;
      seedRows.set(day,row);
      updateHome();
      if (day===editingDay) byId('seedEdit').open=false;
      render(selected);
      if(day===editingDay)msg.textContent='已儲存 '+day+' 的育苗紀錄';
    } catch {if(day===editingDay)msg.textContent='無法確認儲存結果，請重開農民曆核對。';}
    finally {byId('seedSave').disabled=false;}
  };
  dialog.addEventListener('close',()=>{byId('seedCode').value='';byId('seedEdit').open=false;});
  // Only the seven archived pairs have a two-photo protocol.
  const firstBatch = ['10','11','12','17','18','20','23'].map(day=>'2026-11-'+day);
  const batchOf = key => nurseryMode && key>=sowDay ? 3 : firstBatch.includes(key) ? 1 : key >= '2026-12-09' ? 2 : 0;
  function openBatch(batch) {
    nurseryMode=batch===3;
    combinePhotos();
    if(nurseryMode){render(today,true);return;}
    const latest = [...photos.keys()].filter(key=>batchOf(key)===batch).sort().pop();
    const key = latest || (batch===1 ? firstBatch.at(-1) : '2026-12-09');
    render(Solar.fromYmd(...key.split('-').map(Number)),true);
  }
  byId('batchOne').onclick = () => openBatch(1);
  byId('batchTwo').onclick = () => openBatch(2);
  byId('batchThree').onclick = () => openBatch(3);
  function addUploads(rows) {
    for (const {date,src,batch} of rows) {
      if (!src.startsWith('/api/photos/')) continue;
      const store=batch===3?seedPhotos:uploads;
      if (!store.has(date)) store.set(date,[]);
      if (!store.get(date).includes(src)) store.get(date).push(src);
    }
    combinePhotos();
  }
  async function refreshUploads() {
    try {
      const response = await fetch('/api/photos',{cache:'no-store'});
      if (!response.ok) throw new Error();
      addUploads(await response.json());
    } catch { byId('photoLegend').textContent = '無法更新每日照片，請重新開啟農民曆。'; }
  }
  function combinePhotos() {
    photos.clear();
    for (const source of [published,uploads,seedPhotos,window.growthByDate || new Map()]) {
      for (const [date,urls] of source) {
        if ((batchOf(date)===3)!==(source===seedPhotos)) continue;
        if (date >= '1901-01-01' && date <= '2100-12-31')
          photos.set(date,[...(photos.get(date) || []),...urls]);
      }
    }
    const latest = [...photos.keys()].sort().pop();
    byId('lastPhoto').hidden = !latest;
    byId('lastPhoto').onclick = () => render(Solar.fromYmd(...latest.split('-').map(Number)),true);
    byId('photoLegend').textContent = latest ? '● 有生長照片 · 選日期查看，點照片放大' : '';
    if (dialog.open) render(selected);
  }
  window.addEventListener('growthchange',combinePhotos);
  byId('addDaily').onclick = () => {
    const seed=batchOf(selected.toYmd())===3;
    const key=selected.toYmd(), top=overhead(key);
    const row=latestSeed(key);
    byId('dailyDialog').dataset.top=top?'1':'0';
    byId('dailyDate').readOnly=seed;
    byId('libraryFiles').multiple=!top;
    byId('dailyLimit').hidden=top;
    byId('seedTotal').value=byId('sown').value||row?.sown||'';
    byId('trayStage').value=row?.stage==='移植'?'播種':row?.stage||'播種';
    byId('dailySave').textContent=top?'公開照片並儲存育苗紀錄':'公開上傳照片';
    byId('dailyDialog').dataset.batch=seed?'3':'';
    byId('dailyDate').min=seed?sowDay:'1901-01-01';
    byId('dailyTitle').textContent=top?'俯視照 · 發芽辨識':'新增每日照片';
    byId('seedHint').hidden=!top;
    byId('towerHint').hidden=top;
    byId('dailyDate').value = selected.toYmd();
    byId('dailyDialog').showModal();
  };
  window.addEventListener('dailysaved',({detail}) => {
    if(detail.record){
      revision++;
      seedReady=true;
      seedRows.set(detail.date,detail.record);
      byId('seedEdit').open=false;
      updateHome();
    }
    nurseryMode=detail.rows[0]?.batch===3;
    addUploads(detail.rows);
    render(Solar.fromYmd(...detail.date.split('-').map(Number)));
    byId('dailyResult').textContent = detail.partial?'照片已上傳，數量儲存失敗。請用「填寫育苗紀錄」補登，不必重傳照片。':detail.record?'已儲存俯視照與發芽紀錄':'已公開上傳 '+detail.rows.length+' 張照片';
    if(detail.partial){
      byId('seedEdit').open=true;
      byId('sown').value=detail.partial.sown;
      byId('sprouts').value=detail.partial.sprouts;
      byId('seedStage').value=detail.partial.stage;
    }
    byId('dayAlbum').scrollIntoView({block:'nearest'});
  });
  const viewer = byId('photoViewer');
  let position = 0;
  function showPhoto(index) {
    const key = selected.toYmd();
    const items = photos.get(key);
    position = (index + items.length) % items.length;
    const title = key+' · '+(position+1)+' / '+items.length;
    byId('photoTitle').textContent = title;
    byId('photoLarge').alt = '水培塔 '+title;
    byId('photoLarge').src = items[position];
    if (!viewer.open) viewer.showModal();
  }
  byId('photoClose').onclick = () => viewer.close();
  byId('photoBack').onclick = () => showPhoto(position-1);
  byId('photoNext').onclick = () => showPhoto(position+1);
  viewer.onkeydown = e => {
    if (e.key === 'ArrowLeft') showPhoto(position-1);
    if (e.key === 'ArrowRight') showPhoto(position+1);
  };
  function showDay(key) {
    const items = photos.get(key) || [];
    const strip = byId('dayPhotos');
    const publicDay = date => batchOf(date)===3 ? (seedPhotos.get(date)||[]) : [...(published.get(date)||[]),...(uploads.get(date)||[])];
    const batch = batchOf(key);
    seedPanel.hidden=batch!==3;
    if (batch===3) seedInfo(key);
    else {editingDay=null;byId('seedCode').value='';}
    byId('batchThree').setAttribute('aria-pressed',String(batch===3));
    byId('addDaily').textContent=overhead(key)?'＋ 俯視照辨識發芽數':'＋ 新增每日照片';
    byId('addDaily').disabled=batch===3&&key>taipei.format(new Date());
    const required = batch === 1 ? 2 : 4;
    byId('batchOne').setAttribute('aria-pressed',String(batch===1));
    byId('batchTwo').setAttribute('aria-pressed',String(batch===2));
    const prior = [...photos.keys()].filter(date => date < key && batchOf(date) === batch &&
      publicDay(date).length >= required).sort().pop();
    const observation = window.dailyPlantReport(key, overhead(key)?[]:publicDay(key), prior, publicDay(prior),required);
    window.cropContextReport(key,batch,observation);
    strip.classList.toggle('paired',batch===1||overhead(key));
    strip.replaceChildren();
    byId('dailyResult').textContent = '';
    const localCount = batch===3?0:window.growthByDate?.get(key)?.length || 0;
    const label = batch===3?'第三批小白菜':batch===1 ? '第一批小白菜' : batch===2 ? '第二批唐山萵苣' : '生長照片';
    byId('photoCount').textContent = items.length ? label+' · '+items.length+' 張'+(localCount ? '（本機 '+localCount+' 張）' : '') : '這天尚無照片';
    items.forEach((src,i) => {
      const button = document.createElement('button');
      const image = new Image();
      image.alt = key+' 水培塔照片 '+(i+1);
      image.src = src;
      if (src.startsWith('blob:')) button.className = 'localPhoto';
      button.append(image);
      button.onclick = () => showPhoto(i);
      strip.append(button);
    });
  }
  async function loadAlbum() {
    try {
      const response = await fetch('/album.json');
      if (!response.ok) throw new Error();
      const files = await response.json();
      for (const file of files.sort()) {
        const key = /^garden-(\d{4}-\d{2}-\d{2})-\d+\.jpg$/.exec(file)?.[1];
        if (!key) continue;
        if (!published.has(key)) published.set(key,[]);
        published.get(key).push('/'+file);
      }
      combinePhotos();
    } catch {
      combinePhotos();
      byId('photoLegend').textContent = '公開照片無法載入，目前只顯示本機照片。';
    }
  }
  function refreshToday() {
    const key = taipei.format(new Date());
    if (today?.toYmd() === key) return;
    const followToday = !selected || selected.toYmd() === today.toYmd();
    today = Solar.fromYmd(...key.split('-').map(Number));
    const lunar = today.getLunar();
    byId('solarMonth').textContent = today.getMonth()+' 月';
    byId('solarDay').textContent = today.getDay();
    byId('todayLunar').textContent = dateText(lunar);
    byId('todayTerm').textContent = termText(lunar);
    if (dialog.open) render(followToday ? today : selected);
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year,month,0)).getUTCDate();
  }

  function render(date, focusDay = false) {
    selected = date;
    const year = date.getYear();
    const month = date.getMonth();
    byId('monthTitle').textContent = year+' 年 '+month+' 月';
    byId('prevMonth').disabled = year === 1901 && month === 1;
    byId('nextMonth').disabled = year === 2100 && month === 12;
    const days = byId('monthDays');
    days.replaceChildren();
    const offset = Solar.fromYmd(year,month,1).getWeek();
    for (let i = 0; i < offset; i++) days.append(document.createElement('span'));
    const count = daysInMonth(year,month);
    for (let day = 1; day <= count; day++) {
      const solar = Solar.fromYmd(year,month,day);
      const lunar = solar.getLunar();
      const special = lunar.getJieQi() || lunar.getFestivals()[0];
      const caption = document.createElement('small');
      caption.textContent = traditional(special || (lunar.getDay() === 1
        ? lunar.getMonthInChinese()+'月' : lunar.getDayInChinese()));
      const button = document.createElement('button');
      button.append(String(day),caption);
      if (special) button.classList.add('occasion');
      if (today.toYmd() === solar.toYmd()) button.setAttribute('aria-current','date');
      button.setAttribute('aria-pressed', day === date.getDay());
      button.setAttribute('aria-label',solar.toYmd()+' 農曆'+lunarDate(lunar)+' '+traditional(special || ''));
      const items = photos.get(solar.toYmd());
      if (batchOf(solar.toYmd())===3 && seedRows.has(solar.toYmd())) {
        button.classList.add('seedRecorded');
        button.setAttribute('aria-label',button.getAttribute('aria-label')+'，有育苗紀錄');
      }
      if (items) {
        button.classList.add('hasPhotos');
        button.setAttribute('aria-label',button.getAttribute('aria-label')+'，'+items.length+' 張照片');
      }
      button.onclick = () => render(solar,true);
      days.append(button);
    }
    if (focusDay) days.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    const lunar = date.getLunar();
    showDay(date.toYmd());
    byId('chosenDate').textContent = year+' 年 '+month+' 月 '+date.getDay()+' 日　星期'+weeks[date.getWeek()];
    byId('chosenLunar').textContent = dateText(lunar)+' '+traditional(lunar.getFestivals().join(' '));
    byId('chosenCycle').textContent = traditional('生肖'+lunar.getYearShengXiao()+' · '+
      lunar.getDayInGanZhi()+'日 · 沖'+lunar.getDayChongShengXiao()+'煞'+lunar.getDaySha());
    byId('chosenTerm').textContent = termText(lunar).replace('今日節氣','節氣');
    byId('favorable').textContent = traditional(lunar.getDayYi().join('、'));
    byId('avoid').textContent = traditional(lunar.getDayJi().join('、'));
  }

  function moveMonth(step) {
    const first = new Date(Date.UTC(selected.getYear(),selected.getMonth()-1+step,1));
    const year = first.getUTCFullYear();
    const month = first.getUTCMonth()+1;
    render(Solar.fromYmd(year,month,Math.min(selected.getDay(),daysInMonth(year,month))));
  }

  byId('calendarOpen').onclick = () => {
    refreshToday();
    render(today);
    dialog.showModal();
    loadSeeds();
    refreshUploads();
  };
  byId('prevMonth').onclick = () => moveMonth(-1);
  byId('nextMonth').onclick = () => moveMonth(1);
  byId('goToday').onclick = () => render(today);
  byId('closeCalendar').onclick = () => dialog.close();
  function quickSeed(){
    nurseryMode=true;
    combinePhotos();
    byId('calendarOpen').click();
    seedPanel.scrollIntoView({block:'center'});
  }
  byId('quickSeed').onclick=quickSeed;
  byId('quickShot').onclick=()=>{quickSeed();byId('addDaily').click();};
  refreshToday();
  updateHome();
  loadSeeds();
  loadAlbum();
  setInterval(refreshToday,30000);
  document.addEventListener('visibilitychange',refreshToday);
})();
