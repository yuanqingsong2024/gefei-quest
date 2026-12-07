// 公开页面只读取当前推广来源、清单进度和本机预览事件。
(function () {
  const page = document.body.dataset.page;
  // 复用工作台的主菜单、下拉项和主题控件；不启动工作台路由。
  window.QuestNav?.renderTopNav();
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
  // 项目身份来自链接，不用“最近打开的站”猜测归属；普通书签保持旧行为。
  const siteId = new URLSearchParams(location.search).get('site');
  function projectLink(path) {
    const url = new URL(document.body.dataset.root + path, location.href);
    url.searchParams.set('site', siteId);
    return url.href;
  }
  if (siteId !== null && (page === 'overview.html' || page.startsWith('guides/') || document.querySelector('#tasks'))) {
    for (const link of document.querySelectorAll('.lesson-nav a, .reading a.row, body[data-page="overview.html"] main a, [data-section="learn"]')) {
      const url = new URL(link.href);
      url.searchParams.set('site', siteId);
      link.href = url.href;
    }
    for (const a of document.querySelectorAll('[data-section="work"]')) a.href = projectLink('app.html#work');
    for (const a of document.querySelectorAll('[data-section="check"]')) a.href = projectLink('toolbox/launch-checklist/index.html');
  }
  const overviewScope = document.querySelector('#overview-scope');
  if (siteId !== null && overviewScope) {
    const site = read('gefei-quest-save-v1', {})?.sites?.items?.find(s => s.id === siteId);
    overviewScope.hidden = false;
    overviewScope.textContent = site ? '当前项目：' + site.name : '本机找不到此项目，教程仍可阅读。';
  }
  const guideScope = document.querySelector('#guide-scope');
  if (siteId !== null && guideScope) {
    function showSite() {
      const items = QuestSave.loadSave().sites?.items;
      const site = Array.isArray(items) && items.find(s => s.id === siteId);
      guideScope.hidden = false;
      guideScope.textContent = site ? '当前项目：' + site.name : '本机找不到这个项目，仍可阅读教程。';
      const action = document.querySelector('article .actions a');
      const actionName = action.dataset.label || action.textContent.trim();
      action.dataset.label = actionName;
      action.textContent = site ? site.name + ' · ' + actionName : '返回工作台选择项目';
      if (!site) document.querySelector('article .actions a').href = document.body.dataset.root + 'app.html#work';
      else action.href = projectLink(guideScope.dataset.action);
    }
    window.addEventListener('pageshow', showSite);
    window.addEventListener('storage', showSite);
    showSite();
  }
  if (document.querySelector('#tasks')) {
    const fields = [...document.querySelectorAll('.task input')];
    const archive = document.querySelector('#archive-checks');
    const picker = document.querySelector('#archive-site');
    const confirmArchive = document.querySelector('#archive-do');
    function showArchive(state) {
      const applied = state.kit?.checkArchive;
      const sites = Array.isArray(state.sites?.items) ? state.sites.items : [];
      const hasChecks = fields.some(f => state.kit?.checks?.[f.value]);
      archive.hidden = siteId !== null || !(applied || (sites.length && hasChecks));
      if (archive.hidden) return;
      document.querySelector('#archive-controls').hidden = !!applied;
      const target = applied && sites.find(s => s.id === applied.siteId);
      document.querySelector('#archive-note').textContent = applied
        ? '已归档到「' + (target?.name || applied.name) + '」。之后两份清单各自保存。'
        : '选择这些检查实际对应的站点。仅合并已勾选项，保留原记录；归档后不会继续同步。';
      if (applied) return;
      const selected = picker.value;
      picker.replaceChildren(new Option('请选择站点', ''), ...sites.map(s => new Option(s.name, s.id)));
      picker.value = sites.some(s => s.id === selected) ? selected : '';
      confirmArchive.disabled = !picker.value;
    }
    picker.addEventListener('change', () => { confirmArchive.disabled = !picker.value; });
    confirmArchive.addEventListener('click', () => {
      if (siteId !== null || !picker.value) return;
      const state = QuestSave.loadSave();
      const next = QuestBoard.archiveLaunchChecks(state, picker.value);
      if (next !== state) QuestSave.saveSave(next);
      render();
    });
    function render() {
      const state = QuestSave.loadSave();
      showArchive(state);
      const scoped = siteId !== null;
      const site = scoped && Array.isArray(state.sites?.items) && state.sites.items.find(s => s.id === siteId);
      const missing = scoped && !site;
      const checked = (scoped ? site?.launchChecks : state.kit?.checks) || {};
      document.querySelector('#check-scope').textContent = missing ? '本机找不到这个项目。请回工作台选择站点；这里不会写入其他项目。'
        : scoped ? '当前项目：' + site.name + '。勾选只记入这个站点。' : state.kit?.checkArchive ? '原始检查 · 与站一实操助手同步。归档后的项目清单独立保存。' : '未归档检查 · 与站一实操助手同步，不计入任何项目。';
      const back = document.querySelector('#check-back');
      back.textContent = site ? '返回项目 · ' + site.name : missing ? '返回工作台' : '返回站一实操助手';
      back.href = site ? projectLink('app.html#work') : document.body.dataset.root + (missing ? 'app.html#work' : 'app.html#war-kit');
      if (scoped) document.querySelector('#check-guide').href = projectLink('guides/check-launch/index.html');
      for (const field of fields) {
        field.checked = !!checked[field.value];
        field.disabled = missing;
      }
      const done = fields.filter(field => field.checked).length;
      document.querySelector('#progress').value = done;
      document.querySelector('#count').textContent = '已完成 ' + done + ' / ' + fields.length + ' 项';
      if (missing) {
        document.querySelector('#count').textContent = '项目进度不可用';
        document.querySelector('#next').textContent = '';
        return;
      }
      const next = fields.find(field => !field.checked);
      document.querySelector('#next').textContent = next ? '下一项 · ' + next.closest('label').querySelector('strong').textContent : '六项检查均已完成。';
    }
    record('checklist_start');
    document.querySelector('#tasks').addEventListener('change', function (event) {
      const field = event.target;
      const item = QuestLaunchChecks.find(check => check.id === field.value);
      if (!item) return;
      const result = QuestBoard.setLaunchCheck(QuestSave.loadSave(), item, field.checked, siteId);
      if (result.missing) { render(); return; }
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
