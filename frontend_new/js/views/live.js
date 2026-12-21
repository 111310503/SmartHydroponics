// 【預留】實時影像監測：之後決定攝影機方案，只要在 common.js 填 CONFIG.CAMERA_URL 即可
Views.live = {
  render(el) {
    const url = CONFIG.CAMERA_URL;
    el.innerHTML = `<h2>實時影像監測</h2><div class="slot" id="camSlot"></div>`;
    const slot = el.querySelector('#camSlot');
    if (!url) {
      slot.innerHTML = '<div style="font-size:40px"></div><div>影像功能尚未啟用</div>' +
        '<div class="muted">於 js/common.js 設定 CONFIG.CAMERA_URL 後啟用</div>';
      return;
    }
    const img = new Image();
    img.alt = '即時影像';
    img.onerror = () => { slot.innerHTML = '<div style="font-size:40px">⚠️</div><div>影像無法連線</div>'; };
    img.src = url;
    slot.appendChild(img);
  },
  destroy() {
    // 離開時中斷串流，避免背景持續佔頻寬
    const img = document.querySelector('#camSlot img');
    if (img) img.src = '';
  },
};
