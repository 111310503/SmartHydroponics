(() => {
  const el = id => document.getElementById(id);
  const date = el('shotDate'), pick = el('albumPick'), note = el('shotNote');
  const status = el('shotStatus'), save = el('saveShot'), list = el('timeline');
  const now = new Date();
  date.value = new Date(now - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  pick.onchange = () => {
    const dates = new Set(Array.from(pick.files, f =>
      /^LINE_ALBUM_(\d{4})(\d{2})(\d{2})_/.exec(f.name)?.slice(1).join('-')));
    if (dates.size === 1 && !dates.has(undefined)) date.value = [...dates][0];
    status.textContent = dates.size > 1 ? '檔名日期不同，請確認是否同一天拍攝。' : '';
  };

  let db;
  function access(action) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction('records',action ? 'readwrite' : 'readonly');
      const store = tx.objectStore('records');
      if (action) action(store);
      const request = store.getAll();
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  const urls = [];
  function draw(rows) {
    const local = new Map();
    list.replaceChildren();
    urls.splice(0).forEach(url => URL.revokeObjectURL(url));
    if (!rows.length) list.textContent = '尚無生長紀錄';
    rows.sort((a,b) => b.date.localeCompare(a.date) || b.id-a.id);
    for (const row of rows) {
      const card = document.createElement('article');
      const title = document.createElement('strong');
      title.textContent = row.date + '　' + row.note;
      const strip = document.createElement('div');
      for (const photo of row.photos) {
        const link = document.createElement('a'), img = new Image();
        const url = URL.createObjectURL(photo.blob);
        urls.push(url);
        if (!local.has(row.date)) local.set(row.date,[]);
        local.get(row.date).push(url);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
        img.loading = 'lazy';
        img.src = url;
        img.alt = row.date + photo.label;
        link.append(img,photo.label);
        strip.append(link);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '刪除此筆';
      remove.onclick = async () => {
        if (!confirm('刪除 '+row.date+' 這筆本機紀錄？')) return;
        try {
          draw(await access(store => store.delete(row.id)));
          status.textContent = '已刪除。';
        } catch { status.textContent = '刪除失敗，請重新整理後再試。'; }
      };
      card.append(title,strip,remove);
      list.append(card);
    }
    window.growthByDate = local;
    window.dispatchEvent(new Event('growthchange'));
  }

  async function preview(file,i) {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.size > 15*1024*1024)
      throw new Error('請選擇 15 MB 內的照片，建議使用 JPG、PNG 或 WebP。');
    const img = await createImageBitmap(file);
    const scale = Math.min(1,1200/Math.max(img.width,img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1,Math.round(img.width*scale));
    c.height = Math.max(1,Math.round(img.height*scale));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    img.close();
    const blob = await new Promise(resolve => c.toBlob(resolve,'image/jpeg',0.9));
    if (!blob) throw new Error('無法儲存照片。');
    return {label:'照片 '+(i+1),blob};
  }

  save.onclick = async () => {
    if (!date.reportValidity()) return;
    const files = Array.from(pick.files);
    if (files.length > 4) { status.textContent = '每筆最多選 4 張。'; return; }
    save.disabled = true;
    try {
      const row = {date:date.value,note:note.value.trim(),photos:[]};
      if (files.length) {
        for (const [i,file] of files.entries()) row.photos.push(await preview(file,i));
      } else {
        for (const {label,src} of globalThis.growthPhotos()) {
          const raw = atob(src.split(',')[1]);
          row.photos.push({label,blob:new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:'image/jpeg'})});
        }
      }
      if (!row.photos.length) { status.textContent = '請先加入至少一張照片。'; return; }
      draw(await access(store => store.add(row)));
      note.value = pick.value = '';
      status.textContent = '已儲存 '+row.photos.length+' 張照片到此瀏覽器。';
    } catch (e) {
      status.textContent = e.name === 'Error' ? e.message : '無法儲存，請確認照片及裝置可用空間。';
    } finally { save.disabled = false; }
  };

  save.disabled = true;
  const daily = el('dailyDialog'), pending = [];
  const feedback = el('dailyError');
  let busy = false;
  const overhead=()=>daily.dataset.top==='1';
  const canvas=el('trayView'), total=el('seedTotal'), count=el('trayCount');
  let shot,points=[],warning='',rows=0,cols=0;
  function rate(){
    const valid=total.value&&total.validity.valid&&count.value&&count.validity.valid;
    el('trayResult').textContent='標記 '+points.length+' 株 · '+(valid&&+count.value<=+total.value?
      '發芽率 '+(100*count.value/total.value).toFixed(1)+'%':'請核對粒數');
    el('trayWarn').textContent=+count.value>+total.value&&total.value?'發芽粒數不能超過播種粒數。':
      rows&&total.value&&rows*cols!==+total.value?'格數與播種粒數不同，請確認空穴。':warning;
    if(+count.value>0&&el('trayStage').value==='播種')el('trayStage').value='出芽';
  }
  function paintPoints(){
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    ctx.putImageData(shot.frame,0,0);
    ctx.strokeStyle='#fff9';ctx.lineWidth=2;
    if(rows&&cols)for(let i=0;i<rows*cols;i++)ctx.strokeRect(i%cols*w/cols,Math.floor(i/cols)*h/rows,w/cols,h/rows);
    for(const {x,y} of points){
      ctx.beginPath();ctx.arc(x,y,Math.max(5,w*.019),0,2*Math.PI);
      ctx.lineWidth=6;ctx.strokeStyle='#123831';ctx.stroke();
      ctx.lineWidth=3;ctx.strokeStyle='#ffde52';ctx.stroke();
    }
    count.value=points.length;
    rate();
  }
  function detect(){
    const grid=el('trayMode').value==='grid';
    el('trayGrid').hidden=!grid;
    if(!shot)return;
    rows=grid?+el('trayRows').value:0;cols=grid?+el('trayCols').value:0;
    if(grid&&(!el('trayRows').validity.valid||!el('trayCols').validity.valid||!rows||!cols)){
      el('trayWarn').textContent='排數和每排穴數請填 1～50 的整數。';return;
    }
    ({points,warning}=window.findSprouts(shot.frame,shot.forest,rows,cols));
    paintPoints();
  }
  for(const id of ['trayMode','trayRows','trayCols'])el(id).onchange=detect;
  el('trayReset').onclick=detect;
  total.oninput=count.oninput=rate;
  canvas.onclick=e=>{
    if(busy||!shot)return;
    const rect=canvas.getBoundingClientRect();
    const x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height;
    const index=points.findIndex(p=>Math.hypot(x-p.x,y-p.y)<canvas.width*16/rect.width);
    if(index<0)points.push({x,y});else points.splice(index,1);
    paintPoints();
  };
  function controls(value) {
    busy = value;
    for(const input of el('seedReview').querySelectorAll('input,select,button'))input.disabled=busy;
    for (const id of ['dailyClose','dailyLibrary','dailyCamera','dailyDate','dailyCode']) el(id).disabled = busy;
    el('dailySave').disabled = busy || !pending.length || (!!daily.dataset.tower&&pending.length!==2);
    if(daily.dataset.tower&&!busy)el('dailySave').textContent=pending.length===2?'公開上傳 '+daily.dataset.tower+' 組兩張照片':pending.length?'還差一張照片':'請選兩張照片';
    for (const button of el('dailyPreview').children) button.disabled = busy;
  }
  function previews() {
    el('seedReview').hidden=!overhead()||!pending.length;
    if(!pending.length){shot=null;points=[];canvas.width=1;}
    const panel = el('dailyPreview');
    panel.replaceChildren();
    pending.forEach((item,i) => {
      const button = document.createElement('button'), image = new Image();
      image.src = item.url;
      image.alt = '移除第 '+(i+1)+' 張';
      button.append(image);
      if(daily.dataset.tower){
        const angle=document.createElement('span');
        angle.textContent='第 '+(i+1)+' 張';
        button.append(angle);
      }
      button.onclick = () => {
        URL.revokeObjectURL(item.url);
        pending.splice(i,1);
        feedback.textContent = '';
        previews();
      };
      panel.append(button);
    });
    controls(false);
  }
  daily.oncancel = e => { if (busy) e.preventDefault(); };
  daily.onclose = () => {
    for (const item of pending.splice(0)) URL.revokeObjectURL(item.url);
    el('dailyCode').value = feedback.textContent = '';
    previews();
  };
  el('dailyClose').onclick = () => daily.close();
  el('dailyCamera').onclick = () => el('cameraFile').click();
  el('dailyLibrary').onclick = () => el('libraryFiles').click();
  async function pickDaily(event) {
    const files = Array.from(event.target.files);
    event.target.value = '';
    if(daily.dataset.tower&&files.length+pending.length>2){
      feedback.textContent='每組限兩張，請移除多餘照片後再選。';return;
    }
    if((overhead()||daily.dataset.views==='1')&&files.length+pending.length>1){
      feedback.textContent='請先點縮圖的 × 移除原照，再選一張俯視照。';return;
    }
    if (files.length + pending.length > 4) {
      feedback.textContent = '一次最多 4 張，儲存後可再新增。';
      return;
    }
    controls(true);
    feedback.textContent = '正在處理照片…';
    try {
      for (const file of files) {
        const photo = await preview(file,pending.length);
        if(overhead()){
          feedback.textContent='正在辨識綠芽…';
          shot=await window.seedFrame(photo.blob);
          canvas.width=shot.frame.width;canvas.height=shot.frame.height;
          detect();
        }
        pending.push({photo,url:URL.createObjectURL(photo.blob)});
      }
      feedback.textContent = '';
    } catch (e) {
      feedback.textContent = e.name === 'Error' ? e.message : '無法讀取這張照片，請改選 JPG 或 PNG。';
    } finally { previews(); }
  }
  el('cameraFile').onchange = el('libraryFiles').onchange = pickDaily;
  el('dailySave').onclick = async () => {
    if (!el('dailyDate').reportValidity() || !pending.length || busy) return;
    if (!el('dailyCode').reportValidity()) return;
    const date = el('dailyDate').value;
    const tower=daily.dataset.tower||undefined,views=tower?Number(daily.dataset.views):undefined;
    if(tower&&pending.length!==views){feedback.textContent='本組需要 '+views+' 張照片';return;}
    let nursery;
    if(overhead()){
      if(!total.reportValidity()||!count.reportValidity())return;
      if(el('trayMode').value==='grid'&&(!el('trayRows').value||!el('trayCols').value||
         !el('trayRows').reportValidity()||!el('trayCols').reportValidity()))return;
      if(+count.value>+total.value){feedback.textContent='請核對發芽數和播種數。';return;}
      nursery={day:date,sown:+total.value,sprouts:+count.value,stage:el('trayStage').value};
    }
    const code = el('dailyCode').value.trim();
    if (!code) { feedback.textContent = '請輸入回報代碼。'; return; }
    controls(true);
    feedback.textContent = '正在上傳…';
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),60000);
    try {
      const photos = await Promise.all(pending.map(({photo})=>new Promise((resolve,reject)=>{
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(photo.blob);
      })));
      const response = await fetch('/api/photos',{method:'POST',signal:controller.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+code},
        body:JSON.stringify({date,photos,tower,views,batch:daily.dataset.batch==='3'?3:undefined})});
      const rows = await response.json();
      if (!response.ok) { feedback.textContent = rows.error || '上傳失敗'; return; }
      let record;
      if(nursery){
        try{
          const saved=await fetch('/api/nursery',{method:'POST',signal:controller.signal,
            headers:{'Content-Type':'application/json',Authorization:'Bearer '+code},body:JSON.stringify(nursery)});
          if(saved.ok)record=await saved.json();
        }catch { /* Keep the successful photo and offer to retry only the record. */ }
      }
      daily.close();
      window.dispatchEvent(new CustomEvent('dailysaved',{detail:{date,rows,record,partial:!record&&nursery}}));
    } catch {
      feedback.textContent = '無法確認上傳結果，請先重新開啟月曆查看，避免重複上傳。';
    } finally { clearTimeout(timer); controls(false); }
  };
  function offline() { status.textContent = '無法開啟本機紀錄，請允許網站儲存資料。'; }
  try {
    const open = indexedDB.open('hydro-growth',1);
    open.onupgradeneeded = () => open.result.createObjectStore('records',{keyPath:'id',autoIncrement:true});
    open.onerror = offline;
    open.onsuccess = async () => {
      db = open.result;
      try { draw(await access()); save.disabled = false; } catch { offline(); }
    };
  } catch { offline(); }
})();
