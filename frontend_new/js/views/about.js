Views.about = {
  render(el) {
    el.innerHTML = `
      <h2>關於我們</h2>
      <div class="panel"><h3>專案介紹</h3>
        <p>魚菜共生監測系統：以感測器量測水溫與濕度，資料經 Arduino 傳到 Raspberry Pi，儲存於資料庫並顯示於本網頁。</p></div>
      <div class="panel"><h3>系統架構</h3>
        <p>DHT11 感測器 → Arduino UNO → Raspberry Pi 4（Flask + SQLite）→ 網頁</p></div>
      <div class="panel"><h3>團隊成員</h3><p class="muted">資工三 謝承諺、資工三 楊承哲、資工三 羅汶傑、資工三 丁旭凱、資工三 陳盈圳</p></div>`;
  },
  destroy() {},
};
