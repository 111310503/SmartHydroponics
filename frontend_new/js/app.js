// 路由：網址 #/home #/live #/daily #/chart #/about；沒帶 # 時一律進首頁
(() => {
  const viewEl = document.getElementById('view');
  let current = null;

  function closeMenu() { document.body.classList.remove('menu-open'); }

  function route() {
    let name = (location.hash.match(/^#\/(\w+)/) || [])[1];
    if (!Views[name]) { location.replace('#/home'); return; }   // 沒有或打錯 → 首頁

    if (current && Views[current].destroy) Views[current].destroy();   // 先停掉舊分頁的輪詢與圖表
    current = name; App.page = name;
    viewEl.innerHTML = '';
    Views[name].render(viewEl);

    document.querySelectorAll('#sidebar a').forEach(a =>
      a.classList.toggle('active', a.dataset.route === name));
    document.title = 'Iot智慧水培塔監測系統';
    closeMenu();
    window.scrollTo(0, 0);
  }

  document.getElementById('menuBtn').onclick = () => document.body.classList.toggle('menu-open');
  document.getElementById('backdrop').onclick = closeMenu;
  window.addEventListener('hashchange', route);

  Chat.init();
  route();
})();
