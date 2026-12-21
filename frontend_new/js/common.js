// ===== 共用設定與工具 =====
const CONFIG = {
  // 用 Live Server (5500) 或直接開檔案時，API 要指向 Flask；由 Flask 提供網頁時用同一個網址
  API_BASE: (location.port === '5500' || location.protocol === 'file:') ? 'http://127.0.0.1:8080' : '',
  CAMERA_URL: '',          // 【預留】攝影機串流網址，例如 'http://<Pi_IP>:8081/stream'，空字串 = 未設定
  STALE_MINUTES: 5,        // 超過幾分鐘沒新資料就警示
};

// 全站共用狀態：最新一筆數據（AI 對話會一起送出）
const App = { latest: null, page: 'home' };

async function api(path, options) {
  const r = await fetch(CONFIG.API_BASE + path, options);
  let body = null;
  try { body = await r.json(); } catch (_) {}
  if (!r.ok) {
    const err = new Error((body && (body.message || body.error)) || ('HTTP ' + r.status));
    err.status = r.status;
    throw err;
  }
  return body;
}

// 資料庫的 created_at 是 UTC 字串 "YYYY-MM-DD HH:MM:SS"
const toDate = s => new Date(String(s).replace(' ', 'T') + 'Z');
const fmtDateTime = s => toDate(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
const fmtTime = s => toDate(s).toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, hour: '2-digit', minute: '2-digit' });
// 台北日期 YYYY-MM-DD
const taipeiDay = s => new Date(toDate(s).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

const FIELDS = {
  air_temp:   { label: '氣溫', unit: '°C', icon: '🌡️' },
  humidity:   { label: '濕度', unit: '%',  icon: '💧' },
};

// 各分頁都註冊在這裡：Views[name] = { title, render(el), destroy() }
const Views = {};

// 今天的台北日期 YYYY-MM-DD（不要用 toISOString，那是 UTC，台北早上 8 點前會變成前一天）
const taipeiToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
