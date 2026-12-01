// 公开页面只读取当前推广来源、清单进度和本机预览事件。
(function () {
  const page = document.body.dataset.page;
  // 首次只看公开页也能准备离线资源，不因 worker 更新打断当前阅读或表单。
  try {
    if (/^https?:$/.test(location.protocol) && navigator.serviceWorker
        && (!navigator.webdriver || localStorage.getItem('gefei-quest-sw-test') === '1')) {
      navigator.serviceWorker.register(document.body.dataset.root + 'sw.js').catch(() => {});
    }
  } catch { /* 无存储权限时仍可在线阅读 */ }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  let source = {};
  try {
    source = JSON.parse(sessionStorage.getItem('public-source')) || {};
    if (!source.page) {
      const query = new URLSearchParams(location.search);
      source = { page, channel: (query.get('utm_source') || 'direct').slice(0, 80) };
      sessionStorage.setItem('public-source', JSON.stringify(source));
    }
  } catch { source = { page, channel: 'direct' }; }
  function record(event) {
    try {
      const events = read('public-preview-events', []);
      events.push({ event, page, source, at: new Date().toISOString() });
      localStorage.setItem('public-preview-events', JSON.stringify(events.slice(-500)));
    } catch { /* 隐私模式下仍可阅读正文 */ }
  }
  if (/^(guides|cases)\/.+\/index/.test(page)) record('article_view');
  if (document.querySelector('#tasks')) {
    const fields = [...document.querySelectorAll('.task input')];
    function render() {
      const state = QuestSave.loadSave();
      const checked = state.kit?.checks || {};
      for (const field of fields) {
        field.checked = !!checked[field.value];
        field.disabled = false;
      }
      const done = fields.filter(field => field.checked).length;
      document.querySelector('#progress').value = done;
      document.querySelector('#count').textContent = '已完成 ' + done + ' / ' + fields.length + ' 项';
      const next = fields.find(field => !field.checked);
      document.querySelector('#next').textContent = next ? '下一项 · ' + next.closest('label').querySelector('strong').textContent : '六项检查均已完成。';
    }
    record('checklist_start');
    document.querySelector('#tasks').addEventListener('change', function (event) {
      const field = event.target;
      const item = QuestLaunchChecks.find(check => check.id === field.value);
      if (!item) return;
      const result = QuestBoard.setLaunchCheck(QuestSave.loadSave(), item, field.checked);
      QuestSave.saveSave(result.state);
      if (result.first) record('first_item_done');
      render();
    });
    document.querySelector('#print').addEventListener('click', () => window.print());
    window.addEventListener('pageshow', render);
    window.addEventListener('storage', event => {
      if (event.storageArea === localStorage && (event.key === QuestSave.SAVE_KEY || event.key === null)) render();
    });
    render();
  }
  const form = document.querySelector('#lead');
  if (!form) return;
  // GitHub Pages 没有写入接口：不向线上访客展示或收集测试表单。
  if (location.protocol !== 'file:' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
  form.hidden = false;
  document.querySelector('#lead-preview-note').hidden = false;
  const receipt = document.querySelector('#receipt');
  const button = form.querySelector('button');
  const pendingKey = 'public-pending-lead:' + location.pathname;
  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(pendingKey)); } catch { /* 仍支持当前页重试 */ }

  async function requestKey(body) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const digest = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
    if (pending?.digest !== digest || !pending.key) {
      pending = { digest, key: crypto.randomUUID() };
      try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch { /* 使用内存中的编号 */ }
    }
    return pending.key;
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (button.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    for (const name of Object.keys(data)) data[name] = data[name].trim();
    if (!/^https?:\/\//i.test(data.projectUrl) || !data.question || !data.contact) {
      receipt.textContent = '请填写 HTTP(S) 项目地址、具体问题和联系方式。'; return;
    }
    const body = JSON.stringify({ ...data, source });
    button.disabled = true;
    try {
      if (location.protocol === 'file:') {
        const reference = 'LOCAL-' + crypto.randomUUID().slice(0, 8);
        try { localStorage.setItem('public-last-preview-reference', reference); } catch { /* 可直接查看当前回执 */ }
        receipt.textContent = '本机模拟回执 ' + reference + '。';
      } else {
        const key = await requestKey(body);
        const response = await fetch(document.body.dataset.root + 'api/v1/leads', {
          method:'POST', headers:{'Content-Type':'application/json','Idempotency-Key':key}, body
        });
        if (![200, 201].includes(response.status)) throw Error();
        const { reference } = await response.json();
        if (typeof reference !== 'string' || !reference.trim()) throw Error();
        receipt.textContent = '本地预约已保存，回执 ' + reference + '。';
        record('lead_created');
        pending = null;
        try { sessionStorage.removeItem(pendingKey); } catch { /* 当前页已完成 */ }
      }
      form.reset();
    } catch { receipt.textContent = '提交未完成，输入已保留。请检查本地服务后重试。'; }
    finally { button.disabled = false; }
  });
})();
