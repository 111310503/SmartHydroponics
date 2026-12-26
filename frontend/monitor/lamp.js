(() => {
  const get = id => document.getElementById(id);
  const dialog = get('lampDialog');
  const toggle = get('lampSwitch');
  const tower = get('tower');
  let physical = false;
  let previewOn = false;
  let device = null;
  let target;
  let revision = 0;
  let sending = false;

  function render() {
    const online = device?.online === true;
    const waiting = online && device.pending !== null;
    const on = physical ? online && device.on : previewOn;
    const locked = physical && (!online || waiting || sending);
    get('demoLamp').setAttribute('aria-pressed',!physical);
    get('realLamp').setAttribute('aria-pressed',physical);
    tower.disabled = toggle.disabled = locked;
    tower.setAttribute('aria-pressed',on);
    toggle.setAttribute('aria-checked',on);
    let label = on ? '模擬開燈' : '模擬關燈';
    let message = '點選水培塔或開關，預覽補光效果。';
    if (physical) {
      label = online ? (on ? '輸出已開' : '輸出已關') : '狀態未知';
      message = '點選水培塔或開關，輸入回報代碼控制補光燈。';
      if (!device) message = '正在取得控制板狀態…';
      else if (device.error) message = '連線失敗，稍後自動重試。';
      else if (!online) message = '控制板尚未連線，請先設定 ESP32。';
      else if (waiting) message = '已送出'+(device.pending ? '開燈' : '關燈')+'指令，等待控制板回報。';
    }
    get('lampLabel').textContent = label;
    get('lampStatus').textContent = message;
    tower.setAttribute('aria-label','水培塔，'+label+(locked ? '' : '，點擊切換'));
  }

  async function poll() {
    if (!physical || sending || document.hidden) return;
    const id = ++revision;
    try {
      const state = await getData('/api/lamp');
      if (id === revision) device = state;
    } catch {
      if (id === revision) device = {error:true};
    }
    if (id === revision) render();
  }

  function changeMode(real) {
    physical = real;
    revision++;
    device = null;
    render();
    poll();
  }

  function switchLight() {
    if (!physical) {
      previewOn = !previewOn;
      render();
      return;
    }
    if (toggle.disabled) return;
    target = !device.on;
    get('lampTitle').textContent = target ? '開啟實體補光燈' : '關閉實體補光燈';
    get('lampError').textContent = '';
    dialog.showModal();
  }

  get('lampForm').onsubmit = async event => {
    event.preventDefault();
    if (sending) return;
    sending = true;
    revision++;
    get('sendLamp').disabled = true;
    get('cancelLamp').disabled = true;
    try {
      device = await getData('/api/lamp',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+get('lampCode').value.trim()},
        body:JSON.stringify({on:target})
      });
      dialog.close();
    } catch (error) {
      get('lampError').textContent = error.name === 'Error' ? error.message : '無法確認結果，請先查看裝置狀態。';
    } finally {
      sending = false;
      get('sendLamp').disabled = get('cancelLamp').disabled = false;
      render();
      poll();
    }
  };
  get('cancelLamp').onclick = () => dialog.close();
  dialog.oncancel = event => { if (sending) event.preventDefault(); };
  dialog.onclose = () => get('lampForm').reset();
  get('demoLamp').onclick = () => changeMode(false);
  get('realLamp').onclick = () => changeMode(true);
  toggle.onclick = tower.onclick = switchLight;
  document.addEventListener('visibilitychange',poll);
  setInterval(poll,10000);
  render();
})();
