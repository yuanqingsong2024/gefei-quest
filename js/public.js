// 公开页面只读取当前推广来源、清单进度和本机预览事件。
(function () {
  const page = document.body.dataset.page;
  if (location.protocol === 'file:') {
    for (const link of document.querySelectorAll('a[data-directory][href$="/"]')) link.href += 'index.html';
  }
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
  const {source, record} = window.QuestPilot || {source:{page, channel:'direct'}, record:() => {}};
  // 项目身份来自链接，不用“最近打开的站”猜测归属；普通书签保持旧行为。
  const siteId = new URLSearchParams(location.search).get('site');
  function projectLink(path) {
    const url = new URL(document.body.dataset.root + path, location.href);
    url.searchParams.set('site', siteId);
    return url.href;
  }
  if (siteId !== null) {
    for (const link of document.querySelectorAll('.lesson-nav a, .reading a.row, body[data-page="overview.html"] main a, [data-section="learn"], [data-scope], footer a[href*="toolbox/"], footer a[href*="cases/"], footer a[href*="services/"]')) {
      const url = new URL(link.href);
      url.searchParams.set('site', siteId);
      link.href = url.href;
    }
    for (const a of document.querySelectorAll('[data-section="home"]')) a.href = projectLink('app.html#home');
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
    const newSite = document.querySelector('#new-site');
    const error = document.querySelector('#archive-error');
    function showArchive(state) {
      const applied = state.kit?.checkArchive;
      const sites = Array.isArray(state.sites?.items) ? state.sites.items : [];
      const hasChecks = fields.some(f => state.kit?.checks?.[f.value] || state.kit?.checkExceptions?.[f.value]);
      archive.hidden = siteId !== null || !(applied || hasChecks);
      if (archive.hidden) return;
      document.querySelector('#archive-controls').hidden = !!applied || !sites.length;
      newSite.hidden = !!applied;
      const note = document.querySelector('#archive-note');
      if (applied) {
        const target = sites.find(s => s.id === applied.siteId);
        note.textContent = '已归档到「' + (target?.name || applied.name) + '」。这里是原始记录，后续修改不会同步。';
        if (target) {
          const link = document.createElement('a');
          link.href = '?site=' + encodeURIComponent(target.id);
          link.textContent = '继续项目检查 →';
          note.append(link);
        }
        return;
      }
      note.textContent = '归档只补充未核验项，已有结果不变。原记录保留，之后请在项目里继续。';
      const selected = picker.value;
      picker.replaceChildren(new Option('请选择站点', ''), ...sites.map(s => new Option(s.name, s.id)));
      picker.value = sites.some(s => s.id === selected) ? selected : '';
      confirmArchive.disabled = !picker.value;
    }
    function archiveTo(state, id) {
      const next = QuestBoard.archiveLaunchChecks(state, id);
      if (next === state) { render(); return; }
      try { QuestSave.saveSave(next); }
      catch { error.textContent = '当前浏览器无法保存，未归档。可先打印备份。'; return; }
      location.assign('?site=' + encodeURIComponent(id));
    }
    picker.addEventListener('change', () => { confirmArchive.disabled = !picker.value; });
    confirmArchive.addEventListener('click', () => {
      if (siteId === null && picker.value) archiveTo(QuestSave.loadSave(), picker.value);
    });
    document.querySelector('#archive-create').onsubmit = event => {
      event.preventDefault();
      if (siteId !== null) return;
      const form = event.currentTarget.elements;
      const name = form.name.value.trim();
      if (!name) {
        error.textContent = '请填写站点名称。';
        form.name.focus();
        return;
      }
      const url = QuestSiteUrl.publishedPage(form.url.value);
      if (!url) {
        error.textContent = QuestSiteUrl.message;
        form.url.focus();
        return;
      }
      const state = QuestSave.loadSave();
      if (state.sites.items.some(s => s.publicUrl === url.href)) {
        error.textContent = '已有相同网址，请从上方选择对应项目。';
        return;
      }
      const id = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
      state.sites.items.push({id, name, domain:url.host, publicUrl:url.href, status:'已上线', station:'站一', logs:[]});
      archiveTo(state, id);
    };
    function render() {
      const state = QuestSave.loadSave();
      showArchive(state);
      const scoped = siteId !== null;
      const site = scoped && Array.isArray(state.sites?.items) && state.sites.items.find(s => s.id === siteId);
      const missing = scoped && !site;
      const checked = (scoped ? site?.launchChecks : state.kit?.checks) || {};
      const exceptions = (scoped ? site?.checkExceptions : state.kit?.checkExceptions) || {};
      const summary = QuestBoard.launchSummary(checked, exceptions);
      document.querySelector('#check-scope').textContent = missing ? '本机找不到这个项目。请回工作台选择站点；这里不会写入其他项目。'
        : scoped ? '当前项目：' + site.name + '。勾选只记入这个站点。' : state.kit?.checkArchive ? '原始检查 · 与站一实操助手同步。归档后的项目清单独立保存。' : '进度保存在本机 · 未归档，不计入任何项目。';
      const back = document.querySelector('#check-back');
      back.textContent = site ? '返回项目 · ' + site.name : '返回工作台';
      back.href = site ? projectLink('app.html#work') : document.body.dataset.root + 'app.html#work';
      if (scoped) document.querySelector('#check-guide').href = projectLink('guides/check-launch/index.html');
      for (const field of fields) {
        field.checked = checked[field.value] === true;
        field.disabled = missing;
        const row = field.closest('.check-item');
        const marks = row.querySelector('.check-marks');
        marks.hidden = missing;
        const status = field.checked ? 'pass' : exceptions[field.value] || 'pending';
        row.dataset.result = status;
        marks.querySelector('span').textContent = {pass:'已通过', issue:'待修复', skip:'已跳过', pending:'待检查'}[status];
        for (const button of marks.querySelectorAll('button')) {
          button.setAttribute('aria-pressed', String(button.dataset.mark === status));
        }
      }
      document.querySelector('#progress').value = summary.passed + summary.skipped;
      document.querySelector('#count').textContent = '已通过 ' + summary.passed + ' / ' + summary.total + ' 项' +
        (summary.skipped ? ' · ' + summary.skipped + ' 项不适用' : '') +
        (summary.issues ? ' · ' + summary.issues + ' 项待修复' : '');
      if (missing) {
        document.querySelector('#count').textContent = '项目进度不可用';
        document.querySelector('#next').textContent = '';
        return;
      }
      document.querySelector('#next').textContent = summary.complete
        ? '验收完成，可以开始分发。' : (summary.issues ? '优先复查 · ' : '下一项 · ') + summary.next.t;
    }
    record('checklist_start');
    function updateCheck(field, mark = '') {
      const item = QuestLaunchChecks.find(check => check.id === field.value);
      if (!item) return;
      const result = QuestBoard.setLaunchCheck(QuestSave.loadSave(), item, !mark && field.checked, siteId, mark);
      if (result.missing) { render(); return; }
      try { QuestSave.saveSave(result.state); }
      catch {
        render();
        document.querySelector('#count').textContent = '保存失败，请检查浏览器存储权限。';
        return;
      }
      if (result.first) record('first_item_done');
      render();
    }
    for (const field of fields) {
      field.onchange = () => updateCheck(field);
      const row = field.closest('.check-item');
      for (const button of row.querySelectorAll('[data-mark]')) {
        button.onclick = () => {
          const mark = button.getAttribute('aria-pressed') === 'true' ? '' : button.dataset.mark;
          updateCheck(field, mark);
          if (mark === 'issue') row.querySelector('details').open = true;
        };
      }
    }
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
  form.closest('.local-only').hidden = false;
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
        record('test_lead_saved');
        pending = null;
        try { sessionStorage.removeItem(pendingKey); } catch { /* 当前页已完成 */ }
      }
      form.reset();
    } catch { receipt.textContent = '提交未完成，输入已保留。请检查本地服务后重试。'; }
    finally { button.disabled = false; }
  });
})();
