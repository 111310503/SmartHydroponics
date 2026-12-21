// 目前由前端用最近 1000 筆統計；之後資料量大時，改成呼叫後端 /api/data/daily
Views.daily = (() => {
  let rows = [];

  function summarize(data) {
    const days = {};
    for (const r of data) {
      const d = days[taipeiDay(r.created_at)] ??= { n: 0, w: [], h: [] };
      d.n++; d.w.push(r.air_temp); d.h.push(r.humidity);
    }
    const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
    return Object.entries(days).sort((a, b) => b[0].localeCompare(a[0])).map(([day, d]) => ({
      day, n: d.n,
      wMin: Math.min(...d.w), wMax: Math.max(...d.w), wAvg: avg(d.w),
      hMin: Math.min(...d.h), hMax: Math.max(...d.h), hAvg: avg(d.h),
    }));
  }

  function toCSV(list) {
    const head = ['日期', '筆數', '氣溫最低', '氣溫最高', '氣溫平均', '濕度最低', '濕度最高', '濕度平均'];
    const body = list.map(r => [r.day, r.n, r.wMin, r.wMax, r.wAvg.toFixed(2), r.hMin, r.hMax, r.hAvg.toFixed(2)]);
    return '\uFEFF' + [head, ...body].map(l => l.join(',')).join('\r\n');   // BOM 讓 Excel 正確顯示中文
  }

  return {
    async render(el) {
      el.innerHTML = `
        <h2>每日紀錄</h2>
        <div class="toolbar"><button class="btn" id="dyCsv">匯出 CSV</button>
          <span class="muted">以最近 1000 筆資料統計（台北時間）</span><span id="dyMsg" class="warn"></span></div>
        <div class="panel table-wrap"><table>
          <thead><tr><th>日期</th><th>筆數</th><th>氣溫 最低</th><th>最高</th><th>平均</th>
            <th>濕度 最低</th><th>最高</th><th>平均</th></tr></thead>
          <tbody id="dyBody"><tr><td colspan="8">讀取中…</td></tr></tbody></table></div>`;
      try {
        rows = summarize(await api('/api/data/history?limit=1000'));
        const f = x => x.toFixed(1);
        el.querySelector('#dyBody').innerHTML = rows.length
          ? rows.map(r => `<tr><td>${r.day}</td><td>${r.n}</td><td>${r.wMin}</td><td>${r.wMax}</td><td>${f(r.wAvg)}</td>
              <td>${r.hMin}</td><td>${r.hMax}</td><td>${f(r.hAvg)}</td></tr>`).join('')
          : '<tr><td colspan="8">尚無資料</td></tr>';
      } catch (e) {
        el.querySelector('#dyBody').innerHTML = '';
        el.querySelector('#dyMsg').textContent = '無法取得資料：' + e.message;
      }
      el.querySelector('#dyCsv').onclick = () => {
        if (!rows.length) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }));
        a.download = '每日紀錄.csv';
        a.click();
        URL.revokeObjectURL(a.href);
      };
    },
    destroy() {},
  };
})();
