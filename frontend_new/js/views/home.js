Views.home = (() => {
  let timer = null, root = null;

  async function refresh() {
    if (!root) return;
    const status = root.querySelector('#hmStatus');
    try {
      const d = await api('/api/data');
      App.latest = d;
      root.querySelector('#hmWater').textContent = d.air_temp;
      root.querySelector('#hmHum').textContent = d.humidity;
      root.querySelector('#hmTime').textContent = '最後更新：' + fmtDateTime(d.created_at);
      const mins = (Date.now() - toDate(d.created_at).getTime()) / 60000;
      if (mins > CONFIG.STALE_MINUTES) {
        status.className = 'status bad';
        status.textContent = `⚠ 已 ${Math.floor(mins)} 分鐘沒有新資料`;
      } else {
        status.className = 'status';
        status.textContent = '● 資料正常';
      }
    } catch (e) {
      status.className = 'status bad';
      status.textContent = e.status === 404 ? '尚無資料' : '無法連線到伺服器';
    }
  }

  return {
    render(el) {
      root = el;
      el.innerHTML = `
        <h2>首頁</h2>
        <div class="cards">
          <div class="card"><div class="label">${FIELDS.air_temp.icon} 氣溫</div>
            <div class="value"><span id="hmWater">--</span><span class="unit">°C</span></div></div>
          <div class="card"><div class="label">${FIELDS.humidity.icon} 濕度</div>
            <div class="value"><span id="hmHum">--</span><span class="unit">%</span></div></div>
        </div>
        <div class="panel"><span id="hmStatus" class="status">讀取中…</span>
          <span id="hmTime" class="muted" style="margin-left:10px"></span></div>`;
      refresh();
      timer = setInterval(refresh, 5000);
    },
    destroy() { clearInterval(timer); timer = null; root = null; },
  };
})();
