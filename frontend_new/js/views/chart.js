// 數據折線圖：單日（每小時）、整月（每天），右側是異常資料查詢
// 用到的 API：/api/data/day、/api/data/month、/api/data/anomalies
Views.chart = (() => {
  let chart = null, root = null;
  let mode = 'day';          // 'day' 單日 | 'month' 整月
  let labelsKey = [];        // 目前圖上每一格代表的值（單日：0~23 小時；整月：YYYY-MM-DD）

  const $ = sel => root.querySelector(sel);
  const pad = n => String(n).padStart(2, '0');
  const daysInMonth = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };

  // 換月份時，日期只能選這個月內
  function syncDateRange() {
    const month = $('#chMonth').value;
    if (!month) return;
    const d = $('#chDate');
    d.min = `${month}-01`;
    d.max = `${month}-${pad(daysInMonth(month))}`;
    if (!d.value.startsWith(month)) d.value = d.min;
  }

  function setMode(m) {
    mode = m;
    root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    $('#chDateWrap').hidden = (m === 'month');
    load();
  }

  async function load() {
    if (!root) return;
    const field = $('#chField').value;
    const month = $('#chMonth').value;
    const date = $('#chDate').value;
    const msg = $('#chMsg');
    msg.textContent = '';
    try {
      let rows, labels, title;
      if (mode === 'day') {
        rows = await api('/api/data/day?date=' + date);
        labelsKey = Array.from({ length: 24 }, (_, h) => h);
        labels = labelsKey.map(h => pad(h) + ':00');
        title = `${date} 每小時`;
        draw(labels, fill(rows, 'hour', field), title, field);
      } else {
        rows = await api('/api/data/month?month=' + month);
        labelsKey = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${pad(i + 1)}`);
        labels = labelsKey.map(d => Number(d.slice(8)) + '日');
        title = `${month} 每日（點一下可看那一天）`;
        draw(labels, fill(rows, 'day', field), title, field);
      }
      const total = rows.reduce((s, r) => s + r.count, 0);
      $('#chInfo').textContent = total ? `共 ${total} 筆原始資料` : '';
      if (!rows.length) msg.textContent = '這段期間沒有資料';
    } catch (e) {
      msg.textContent = '無法取得資料：' + e.message;
    }
  }

  // 先建好完整的格子，沒資料的時段填 null，圖上才會留空白，不會把斷線期間連起來
  function fill(rows, key, field) {
    const map = new Map(rows.map(r => [r[key], r]));
    const pick = s => labelsKey.map(k => map.has(k) ? map.get(k)[`${field}_${s}`] : null);
    return { avg: pick('avg'), min: pick('min'), max: pick('max') };
  }

  function draw(labels, v, title, field) {
    if (!window.Chart) { $('#chMsg').textContent = 'Chart.js 未載入'; return; }
    const meta = FIELDS[field];
    $('#chTitle').textContent = `${meta.label}（${meta.unit}）${title}`;
    const line = (label, data, color, dash) => ({
      label, data, borderColor: color, backgroundColor: color, borderDash: dash,
      borderWidth: dash.length ? 1.5 : 2.5, pointRadius: 3, tension: .3, spanGaps: false,
    });
    const data = {
      labels,
      datasets: [
        line('平均', v.avg, '#2e7d5b', []),
        line('最高', v.max, '#c0392b', [4, 4]),
        line('最低', v.min, '#2f6fb5', [4, 4]),
      ],
    };
    if (chart) { chart.data = data; chart.update(); return; }
    chart = new Chart($('#chCanvas'), {
      type: 'line', data,
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom' } },
        onClick: (_, els) => {
          // 整月模式：點某一天 → 切到那天的單日圖
          if (mode !== 'month' || !els.length) return;
          openDay(labelsKey[els[0].index]);
        },
      },
    });
  }

  function openDay(day) {
    $('#chMonth').value = day.slice(0, 7);
    syncDateRange();
    $('#chDate').value = day;
    setMode('day');
  }

  // ===== 異常資料查詢 =====
  async function searchAnomalies() {
    const month = $('#anMonth').value;
    const metric = $('#anField').value;
    const box = $('#anResult');
    if (!month) { box.innerHTML = '<p class="warn">請選擇月份</p>'; return; }
    box.innerHTML = '<p class="muted">查詢中…</p>';
    try {
      const list = await api(`/api/data/anomalies?month=${month}&metric=${metric}`);
      const unit = FIELDS[metric].unit;
      if (!list.length) { box.innerHTML = '<p class="muted">這段期間沒有異常</p>'; return; }
      box.innerHTML = `
        <p class="muted">共 ${list.length} 筆${list.length >= 500 ? '（只顯示前 500 筆）' : ''}，點一列可看那天的圖</p>
        <div class="table-wrap"><table class="an-table">
          <thead><tr><th>時間</th><th>數值</th><th>狀態</th></tr></thead>
          <tbody>${list.map(a => `
            <tr data-day="${a.time.slice(0, 10)}">
              <td>${a.time.slice(5, 16)}</td><td>${a.value}${unit}</td>
              <td class="${a.reason === '過高' ? 'hi' : 'lo'}">${a.reason}</td></tr>`).join('')}
          </tbody></table></div>`;
      // 時間已是台北時間，直接顯示，不要再用 toDate 轉
      box.querySelectorAll('tr[data-day]').forEach(tr => tr.onclick = () => {
        $('#chField').value = metric;
        openDay(tr.dataset.day);
      });
    } catch (e) {
      box.innerHTML = `<p class="warn">無法查詢：${e.message}</p>`;
    }
  }

  const fieldOptions = () => Object.entries(FIELDS)
    .map(([k, v]) => `<option value="${k}">${v.label} (${v.unit})</option>`).join('');

  return {
    render(el) {
      root = el;
      const today = taipeiToday();
      el.innerHTML = `
        <h2>數據折線圖</h2>
        <div class="chart-page">
          <section>
            <div class="toolbar">
              <div class="seg">
                <button type="button" data-mode="day">單日</button>
                <button type="button" data-mode="month">整月</button>
              </div>
              <label>月份 <input type="month" id="chMonth" value="${today.slice(0, 7)}"></label>
              <label id="chDateWrap">日期 <input type="date" id="chDate" value="${today}"></label>
              <label>指標 <select id="chField">${fieldOptions()}</select></label>
              <span id="chMsg" class="warn"></span>
            </div>
            <div class="panel">
              <div class="chart-head"><strong id="chTitle"></strong><span id="chInfo" class="muted"></span></div>
              <div class="chart-wrap"><canvas id="chCanvas"></canvas></div>
            </div>
          </section>

          <aside class="panel anomaly-panel">
            <h3>異常資料查詢</h3>
            <label>月份 <input type="month" id="anMonth" value="${today.slice(0, 7)}"></label>
            <label>指標 <select id="anField">${fieldOptions()}</select></label>
            <button type="button" class="btn" id="anSearch">查詢</button>
            <div id="anResult"><p class="muted">選擇月份與指標後按查詢</p></div>
          </aside>
        </div>`;

      root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
      $('#chMonth').onchange = () => { syncDateRange(); load(); };
      $('#chDate').onchange = load;
      $('#chField').onchange = load;
      $('#anSearch').onclick = searchAnomalies;

      syncDateRange();
      setMode('day');
    },
    destroy() {
      if (chart) { chart.destroy(); chart = null; }   // 離開分頁一定要銷毀，否則再進來會疊圖
      root = null;
    },
  };
})();
