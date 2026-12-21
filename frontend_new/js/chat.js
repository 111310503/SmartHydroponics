// AI 對話框：後端 /api/ai/chat 還沒做時，會顯示「尚未啟用」，之後接上模型前端不用改
const Chat = (() => {
  const KEY = 'ai_chat_history';
  const $ = id => document.getElementById(id);
  let history = [], busy = false;

  function load() { try { history = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (_) { history = []; } }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(history)); } catch (_) {} }

  function bubble(role, text) {
    const d = document.createElement('div');
    d.className = 'msg ' + role;
    d.textContent = text;            // 用 textContent，避免被注入 HTML
    $('chatLog').appendChild(d);
    $('chatLog').scrollTop = $('chatLog').scrollHeight;
    return d;
  }

  function renderAll() {
    $('chatLog').innerHTML = '';
    if (!history.length) bubble('sys', 'AI 助理尚未啟用，之後會在這裡回答你的問題。');
    history.forEach(m => bubble(m.role, m.text));
  }

  function toggle(open) {
    open = open ?? !document.body.classList.contains('chat-open');
    document.body.classList.toggle('chat-open', open);
    $('aiBtn').setAttribute('aria-expanded', open);
    $('chatPanel').setAttribute('aria-hidden', !open);
    if (open) $('chatInput').focus();
  }

  async function send(e) {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text || busy) return;
    $('chatInput').value = '';
    history.push({ role: 'user', text }); bubble('user', text);
    busy = true; $('chatSend').disabled = true;
    const wait = bubble('ai', '思考中…');
    try {
      const res = await api('/api/ai/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, context: { page: App.page, latest: App.latest } }),
      });
      wait.textContent = res.reply;
      history.push({ role: 'ai', text: res.reply });
    } catch (err) {
      const reply = (err.status === 404 || err.status === 503) ? 'AI 功能尚未啟用。' : '發生錯誤：' + err.message;
      wait.textContent = reply;
      history.push({ role: 'ai', text: reply });
    }
    save(); busy = false; $('chatSend').disabled = false; $('chatInput').focus();
  }

  function init() {
    load(); renderAll();
    $('aiBtn').onclick = () => toggle();
    $('chatClose').onclick = () => toggle(false);
    $('chatClear').onclick = () => { history = []; save(); renderAll(); };
    $('chatForm').onsubmit = send;
  }
  return { init };
})();
