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
  function controls(value) {
    busy = value;
    for (const id of ['dailyClose','dailyLibrary','dailyCamera','dailyDate','dailyCode']) el(id).disabled = busy;
    el('dailySave').disabled = busy || !pending.length;
    for (const button of el('dailyPreview').children) button.disabled = busy;
  }
  function previews() {
    const panel = el('dailyPreview');
    panel.replaceChildren();
    pending.forEach((item,i) => {
      const button = document.createElement('button'), image = new Image();
      image.src = item.url;
      image.alt = '移除第 '+(i+1)+' 張';
      button.append(image);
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
    if (files.length + pending.length > 4) {
      feedback.textContent = '一次最多 4 張，儲存後可再新增。';
      return;
    }
    controls(true);
    feedback.textContent = '正在處理照片…';
    try {
      for (const file of files) {
        const photo = await preview(file,pending.length);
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
        body:JSON.stringify({date,photos,batch:daily.dataset.batch==='3'?3:undefined})});
      const rows = await response.json();
      if (!response.ok) { feedback.textContent = rows.error || '上傳失敗'; return; }
      daily.close();
      window.dispatchEvent(new CustomEvent('dailysaved',{detail:{date,rows}}));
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
