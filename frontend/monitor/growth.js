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
  }

  async function preview(file,i) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 15*1024*1024)
      throw new Error('請選擇 15 MB 內的 JPG、PNG 或 WebP。');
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
