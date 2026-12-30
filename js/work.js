/** Phase 18 · 工作台 #work（每个站点的下一步）+ 每周复盘 #work-review（存档追加字段 reviews） */
(function (global) {
  var I = function (n) { return global.QuestIcons.svg(n); };
  function navI(hash) { return (global.QuestNav && QuestNav.iconFor) ? QuestNav.iconFor(hash) : I('compass'); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function hostOf(u) { return String(u || '').replace(/^https?:\/\//i, '').replace(/[\/?#].*$/, '').toLowerCase(); }
  var DAY = 86400000;
  function ymd(d) { var z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); }
  function weekStart(d) { d = new Date(d || Date.now()); d.setHours(0, 0, 0, 0); var w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return d; }
  function ensure(state) { global.QuestWorkbench.ensure(state); if (!Array.isArray(state.reviews)) state.reviews = []; if (!Array.isArray(state.shares)) state.shares = []; if (!state.sites) state.sites = { items: [] }; if (!Array.isArray(state.sites.items)) state.sites.items = []; return state; }
  function fmt(n) { if (n == null) return "未提供"; return (Math.round(n * 100) / 100).toLocaleString('zh-CN'); }

  const {metric, sumLogs, incomeText} = global.QuestTools;

  /** 某站 GSC 按日期数据：最近 28 天 vs 前 28 天 */
  function stats28(state, s) {
    var ds = state.imports.filter(function (x) { return x.kind === 'gsc-dates' && x.siteId === s.id; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; })[0];
    if (ds && ds.rows.length) {
      var L = ds.rows.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; }), end = Date.parse(L[L.length - 1].d), cur = { clicks: 0, imp: 0 }, prev = { clicks: 0, imp: 0 };
      L.forEach(function (r) { var t = Date.parse(r.d), age = (end - t) / DAY; var b = age < 28 ? cur : age < 56 ? prev : null; if (b) ['clicks','imp'].forEach(k => { b[k] = b[k] !== null && Number.isFinite(r.v[k]) ? b[k] + r.v[k] : null; }); });
      var pct = prev.clicks && cur.clicks !== null ? Math.round((cur.clicks - prev.clicks) / prev.clicks * 100) : null;
      return { src: (ds.via === 'api' ? 'Google API' : 'CSV 导入') + ' · 截至 ' + L[L.length - 1].d, clicks: cur.clicks, imp: cur.imp, pct: pct, label: '近 28 天' };
    }
    var lg = (s.logs || []).slice().sort(function (a, b) { return a.month < b.month ? 1 : -1; })[0];
    if (lg) return { src: '台账 ' + lg.month, clicks: metric(lg.clicks), imp: metric(lg.imp), usd: metric(lg.usd), cny: metric(lg.cny), pct: null, label: '最近月' };
    return null;
  }
  function weekOf(state) { var ws = ymd(weekStart()); return state.reviews.filter(function (r) { return r.week === ws; })[0]; }

  function checkHref(s) { return 'toolbox/launch-checklist/index.html?site=' + encodeURIComponent(s.id); }
  function checkProgress(s) {
    const summary = global.QuestBoard.launchSummary(s.launchChecks, s.checkExceptions);
    return summary.passed + ' / ' + summary.total + ' 项通过' +
      (summary.skipped ? ' · ' + summary.skipped + ' 项不适用' : '') +
      (summary.issues ? ' · ' + summary.issues + ' 项待修复' : '');
  }

  function siteSteps(state, s) {
    var h = hostOf(s.domain);
    var uniqueHost = h && state.sites.items.filter(x => hostOf(x.domain) === h).length === 1;
    var pub = state.publish.filter(p => p.ok && !p.dry && (p.siteId ? p.siteId === s.id : uniqueHost && hostOf(p.url) === h));
    var sh = s.distributions || [];
    var data = state.imports.some(function (x) { return x.siteId === s.id; }) || (s.logs || []).length > 0;
    var live = pub.length > 0 || ['已上线', '已收录', '有点击', '有收入'].indexOf(s.status) >= 0;
    const checks = global.QuestBoard.launchSummary(s.launchChecks, s.checkExceptions);
    var rv = (s.weeklyNotes || []).find(r => r.week === ymd(weekStart()));
    return [
      { id: 'keywords', action: '比较候选词', label: '选词', done: live || !!s.kw, href: QuestProjectTools.href(s.id, 'keywords'), todo: '给这个站定一个主词：对比候选词，将最适合的设为本站主词。' },
      { id: 'kit', action: '打开页面生成器', label: '建页', done: live || !!(s.kw && (global.QuestTools.toolFor(s.pageDraft) || s.pageDraft?.intro?.trim())), href: QuestProjectTools.href(s.id, 'kit'), todo: '选择可用工具或原版模板，预览并下载页面。' },
      { id: 'publish', action: '记录上线地址', label: '发布', done: live, href: QuestProjectTools.href(s.id, 'publish'), todo: '部署页面，确认可以访问后，把实际网址记入项目。' },
      { id: 'check', action: '核对上线清单', label: '上线验收', done: live && checks.complete, href: checkHref(s),
        todo: checks.issues ? '优先修复 · ' + checks.next.t : '逐项核对公开页面、统计和收录设置。' },
      { id: 'share', action: '记一次实际分发', label: '分发', done: sh.length > 0, href: QuestProjectTools.href(s.id, 'share'), todo: '发布后记录渠道和帖子地址。只写文案或复制链接不算已分发。', n: sh.length },
      { id: 'analytics', action: '查看数据工具', label: '数据', done: data, href: QuestProjectTools.href(s.id, 'analytics'), todo: '查看本站已有数据，或把一个月的点击与曝光记录到台账。' },
      { id: 'review', action: '写本周复盘', label: '复盘', done: !!rv, href: QuestProjectTools.href(s.id, 'review'), todo: '记录这个站本周的变化，并定下周要验证的一件事。' },
    ];
  }

  const measures = [
    ['imp', '搜索曝光', ''], ['clicks', '搜索点击', ''],
    ['usd', '收入 · USD', '$'], ['cny', '收入 · CNY', '¥']
  ];

  // 台账按自然月汇总。不同币种分列，绝不把缺报或 28 天导入当作月度数据。
  function monthPanel(sites, month) {
    const rows = sites.map(s => (s.logs || []).find(row => row.month === month));
    const {counts, totals} = sumLogs(rows);
    return measures.map(([key, label, unit]) => {
      const display = !counts[key] ? '未记录' : unit
        ? unit + totals[key].toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2})
        : fmt(totals[key]);
      return '<div data-metric="' + key + '"><dt>' + label + '</dt><dd>' + display + '</dd>' +
        '<dd class="wk-coverage">' + counts[key] + ' / ' + sites.length + ' 站已填</dd></div>';
    }).join('');
  }

  function overview(sites) {
    const current = ymd(new Date()).slice(0, 7);
    const months = Array.from(new Set(sites.flatMap(s => (s.logs || []).map(r => r.month))
      .filter(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)))).sort().reverse();
    const initial = months[0] || current;
    if (!months.includes(current)) months.unshift(current);
    const link = sites.length === 1 ? QuestProjectTools.href(sites[0].id, 'analytics') : '#me-sites';
    return '<section class="wk-report" aria-label="月度台账"><header><h3>月度台账</h3>' +
      '<select id="wk-month" aria-label="统计月份">' + months.map(m => '<option' +
        (m === initial ? ' selected' : '') + '>' + m + '</option>').join('') + '</select>' +
      '<a href="' + link + '">记录数据 ↗</a></header>' +
      '<dl class="wk-measures" aria-live="polite">' + monthPanel(sites, initial) + '</dl>' +
      '<small>只统计当月已填数据，不含未入账的导入记录。美元和人民币分开计算。</small></section>';
  }

  function toolShelf(selected) {
    const scope = selected ? '?site=' + encodeURIComponent(selected.id) : '';
    return '<nav class="wk-tools" aria-label="建站工具">' +
      '<a href="toolbox/index.html' + scope + '">工具中心 ↗</a>' +
      '<a href="toolbox/keyword-score/index.html' + scope + '">关键词对比</a>' +
      '<a href="toolbox/seo-preview/index.html' + scope + '">搜索预览</a>' +
      '<a href="toolbox/launch-checklist/index.html' + scope + '">上线清单</a></nav>';
  }


  function renderWork(state, root, ctx) {
    ensure(state);
    var sites = state.sites.items, G = global.QuestGoogle;
    var rv = weekOf(state), wk = ymd(weekStart());
    var weekShares = projectDistributions(state).filter(x => Date.parse(x.at) >= weekStart().getTime()).length;
    var connected = G && G.token();
    var selected = new URLSearchParams(location.search).get('site');
    var activeSite = sites.find(s => s.id === selected);
    var reviewHref = activeSite ? global.QuestProjectTools.href(activeSite.id,'review') : 'app.html#work-review';
    var projectWeek = activeSite && (activeSite.weeklyNotes || []).find(n => n.week === wk);
    var shownShares = activeSite ? (activeSite.distributions || []).filter(x => Date.parse(x.at) >= weekStart().getTime()).length : weekShares;
    var missing = selected !== null && !activeSite;
    var picker = sites.length ? '<label class="fld"><span>当前项目</span><select id="wk-project">' + (missing ? '<option disabled selected>请选择项目</option>' : '') + '<option value="">全部项目</option>' +
      sites.map(s => '<option value="' + esc(s.id) + '"' + (s.id === selected ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select></label>' : '';
    // 选择项目只限定概览和今日任务。保留其他站点卡片，方便直接跨站切换。
    const scope = activeSite ? [activeSite] : missing ? [] : sites;
    const steps = new Map(sites.map(site => [site, siteSteps(state, site)]));
    const todo = scope.filter(site => site.status !== '暂停' && steps.get(site).some(step => !step.done));
    const focus = todo[0];
    const next = focus && steps.get(focus).find(step => !step.done);
    const focusHTML = '<section class="wk-focus"><span class="wk-eyebrow">今日待办 · ' + todo.length + ' 个站点</span>' +
      (focus ? '<h3>' + esc(focus.name) + ' · ' + esc(next.label) + '</h3><p>' + esc(next.todo) +
        '</p><a class="btn btn-primary" href="' + next.href + '">' + esc(next.action) + ' →</a>'
        : '<h3>今天没有待推进的站点</h3><p>本周步骤已完成或项目已暂停。可查看台账，安排下周的验证任务。</p>') +
      '</section>';
    const ordered = activeSite ? [activeSite, ...sites.filter(site => site !== activeSite)] : sites;
    var cards = ordered.map(function (s) {
      var st = steps.get(s), nx = st.find(function (x) { return !x.done; }), k = stats28(state, s);
      var paused = s.status === '暂停';
      return '<article class="wk-card glass" data-site="' + esc(s.id) + '">' + (selected === s.id ? '<strong class="wk-current">当前项目</strong>' : '') + '<header><h3>' + esc(s.name) + '</h3>' + (s.domain ? '<small>' + esc(s.domain) + '</small>' : '') + '<span class="pill">' + esc(s.status || '筹备') + '</span></header>' +
        (paused ? '<p class="hint">已暂停，不安排下一步。</p>' : nx ? '<div class="wk-next"><b>下一步 · ' + esc(nx.label) + '</b><p>' + esc(nx.todo) + '</p><a class="btn btn-sm btn-primary" href="' + nx.href + '">' + esc(nx.action) + '</a></div>' : '<p class="wk-next ok"><b>本周 7 步都完成了</b>下周可继续验证复盘中记录的计划。</p>') +
        '<div class="wk-track" aria-hidden="true">' + st.map(x => '<i class="' + (x.done ? 'done' : '') + '"></i>').join('') + '</div>' +
        '<details class="wk-progress"><summary>查看进度 · 已完成 ' + st.filter(function (x) { return x.done; }).length + ' / 7 步</summary><ol class="wk-steps">' + st.map(function (x) { return '<li class="' + (x.done ? 'done' : !paused && x === nx ? 'next' : '') + '" data-step="' + x.id + '"><a href="' + x.href + '">' + (x.done ? '✓ ' : '') + esc(x.label) + '</a></li>'; }).join('') + '</ol></details>' +
        (nx && nx.href === checkHref(s) && !paused ? '<small>' + checkProgress(s) + '</small>' : '<a class="wk-check-link" href="' + checkHref(s) + '">上线清单 · ' + checkProgress(s) + '</a>') +
        (k ? '<div class="wk-kpi"><span><b>' + fmt(k.clicks) + '</b>点击</span><span><b>' + fmt(k.imp) + '</b>曝光</span>' + (k.usd != null || k.cny != null ? '<span><b>' + incomeText(k) + '</b>收入</span>' : '') + (k.pct != null ? '<span class="' + (k.pct > 0 ? 'up' : k.pct < 0 ? 'down' : '') + '"><b>' + (k.pct > 0 ? '+' : '') + k.pct + '%</b>点击环比</span>' : '') + '<small>' + esc(k.label) + ' · ' + esc(k.src) + '</small></div>' : '') +
        '<div class="wk-card-links"><a href="' + QuestProjectTools.href(s.id,'analytics') + '">记录流量与收入</a>' +
        (s === activeSite ? '' : '<a href="app.html?site=' + encodeURIComponent(s.id) + '#work">查看本站概览 →</a>') + '</div></article>';
    }).join('');
    root.innerHTML = '<div class="tool-wrap wb wk"><div class="wk-heading">' +
      (sites.length ? picker + '<a href="#me-sites">管理站点台账 ↗</a>' : '') +
      (missing ? '<p role="status">本机没有这个项目，请重新选择。未更改任何项目记录。</p>' : '') + '</div>' +
      (scope.length ? '<div class="wk-overview">' + focusHTML + overview(scope) + '</div>' : '') +
      (!sites.length ? '<section class="wk-empty"><div><span class="wk-eyebrow">我的第一个项目</span>' +
        '<h2>从一个站点开始</h2><p>先取个名字，域名和主词可以稍后再填。工作台会根据进度告诉你下一步，并按月记录流量和收入。</p>' +
        '<a class="btn btn-primary" href="#me-sites">登记第一个站点</a>' +
        '<p class="wk-local">进度保存在当前浏览器。换设备前请先导出存档。</p></div>' +
        '<img src="' + QuestTheme.art('home-mid') + '" data-art="home-mid" alt="" width="480" height="480"></section>' : '') +
      toolShelf(activeSite) +
      (sites.length ? '<h2 class="wk-list-title">我的站点 <small>共 ' + sites.length + ' 个</small></h2><div class="wk-grid">' + cards + '</div>' : '') +
      (!missing && (sites.length || rv || weekShares) ? '<div class="wk-week"><span>' + (activeSite ? esc(activeSite.name) : '全部项目') + ' · 本周（' + wk + ' 起）</span>' + (shownShares ? '<span>已分发 <b>' + shownShares + '</b> 次</span>' : '') + '<a href="' + reviewHref + '">' + ((activeSite ? projectWeek : rv) ? '查看已写的复盘' : '写本周复盘') + '</a></div>' : '') +
      (connected ? G.bar() : '') + '</div>';
    root.querySelector('#wk-month')?.addEventListener('change', event => {
      root.querySelector('.wk-measures').innerHTML = monthPanel(scope, event.target.value);
    });
    root.querySelector('#wk-project')?.addEventListener('change', event => {
      const url = new URL(location.href), id = event.target.value;
      if (id) url.searchParams.set('site', id); else url.searchParams.delete('site');
      url.hash = 'work';
      location.assign(url.href);
    });
    if (connected) {
      var again = function () { if (root.isConnected) renderWork(state, root, ctx); };
      G.bindBar(state, root, ctx, again);
      if (!renderWork._auto && G.autoRefresh(state, ctx, function () { renderWork._auto = 0; again(); })) { renderWork._auto = 1; var bm = root.querySelector('#g-bar-msg'); if (bm) bm.textContent = '自动刷新中…'; }
    }
  }

  /* ---------- 每周复盘 ---------- */
  function projectDistributions(state) { return state.sites.items.flatMap(s => s.distributions || []); }
  function facts(state) {
    var t0 = weekStart().getTime(), inWk = function (x) { return Date.parse(x.at) >= t0; };
    var f = [];
    var sh = projectDistributions(state).filter(inWk); f.push('项目分发 ' + sh.length + ' 次' + (sh.length ? '（' + Array.from(new Set(sh.map(x => x.channel))).join('、') + '）' : ''));
    if (state.shares.some(inWk)) f.push('通用分发工具操作 ' + state.shares.filter(inWk).length + ' 次（复制／打开，不代表已发出）');
    var pb = state.publish.filter(function (p) { return inWk(p) && p.ok && !p.dry; }); f.push('发布 ' + pb.length + ' 次');
    var im = state.imports.filter(inWk); f.push('新数据 ' + im.length + ' 份' + (im.some(function (x) { return x.via === 'api'; }) ? '（含 Google API）' : ''));
    state.sites.items.forEach(function (s) { var k = stats28(state, s); if (k) f.push(s.name + '：' + k.label + ' 点击 ' + fmt(k.clicks) + ' · 曝光 ' + fmt(k.imp) + (k.pct != null ? '（环比 ' + (k.pct > 0 ? '+' : '') + k.pct + '%）' : '') + ' · ' + k.src); });
    return f;
  }
  var FIELDS = [['did', '本周做了什么', '例：站一上线；发了 3 个平台；补了 2 篇内页'], ['data', '数据变化', '看上面的自动事实，写你自己的判断：哪里涨、哪里没动'], ['learned', '学到什么', '一个踩过的坑或有效的做法'], ['risk', '风险 / 卡点', '例：还没收录；某平台规则不清楚（以官方后台为准）']];
  function md(r) {
    return '# 每周复盘 · ' + r.week + ' 起\n\n## 自动事实\n' + (r.facts || []).map(function (x) { return '- ' + x; }).join('\n') + '\n\n' +
      FIELDS.map(function (f) { return '## ' + f[1] + '\n' + (r[f[0]] || '（未填）'); }).join('\n\n').replace('## 风险', '## 下周 3 件事\n' + [0, 1, 2].map(function (i) { return (i + 1) + '. ' + ((r.next || [])[i] || ''); }).join('\n') + '\n\n## 风险') + '\n';
  }
  function renderReview(state, root, ctx, opts) {
    ensure(state); opts = opts || {};
    var ws = opts.week || ymd(weekStart()), r = state.reviews.filter(function (x) { return x.week === ws; })[0] || { week: ws, next: ['', '', ''] };
    var isCur = ws === ymd(weekStart()), F = isCur ? facts(state) : (r.facts || []);
    var past = state.reviews.slice().sort(function (a, b) { return a.week < b.week ? 1 : -1; });
    root.innerHTML = '<div class="tool-wrap wb rv">' + global.QuestWorkbench.pipeline(state, 'review') +
      '<section class="block glass tool-card" id="rv-form-wrap"><h2 class="block-title">' + navI('#work-review') + '每周复盘 <span class="pill">' + ws + ' 起</span>' + (r.at ? '<span class="wb-st ok">已保存</span>' : '') + '</h2>' +
      '<p class="hint">每周花 10 分钟：先看自动事实，再写判断和下周 3 件事。只记真实发生的事，收入与规则以官方后台为准。</p>' +
      '<h3 class="wb-h">自动事实（本周一起）</h3><ul class="rv-facts" id="rv-facts">' + F.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      ((!state.sites.items.length && !state.shares.length && !state.publish.some(function (p) { return p.ok && !p.dry; }) && !state.imports.length && !state.reviews.length)
        ? '<div class="tool-empty" id="rv-empty"><p>还没有可复盘的记录。下一步：先登记一个站点，做完一两件事后再来写本周复盘。</p><a class="btn btn-primary btn-sm" href="#me-sites">去登记站点</a></div>' : '') +
      '<form id="rv-form" class="form-grid">' + FIELDS.slice(0, 3).map(function (f) { return '<label class="fld fld-wide"><span>' + f[1] + '</span><textarea id="rv-' + f[0] + '" rows="2" placeholder="' + esc(f[2]) + '">' + esc(r[f[0]] || '') + '</textarea></label>'; }).join('') +
      '<fieldset class="fld fld-wide"><legend>下周 3 件事</legend>' + [0, 1, 2].map(function (i) { return '<input id="rv-next-' + i + '" placeholder="' + (i + 1) + '. 可执行、能打勾的一件事" value="' + esc((r.next || [])[i] || '') + '" />'; }).join('') + '</fieldset>' +
      '<label class="fld fld-wide"><span>' + FIELDS[3][1] + '</span><textarea id="rv-risk" rows="2" placeholder="' + esc(FIELDS[3][2]) + '">' + esc(r.risk || '') + '</textarea></label>' +
      '<div class="tool-actions fld-wide"><button type="submit" class="btn btn-primary btn-sm" id="rv-save">' + I('check') + '保存复盘</button><button type="button" class="btn btn-sm" id="rv-copy">' + I('file') + '复制为 Markdown</button><button type="button" class="btn btn-sm ai-btn" id="rv-ai">' + I('sparkle') + 'AI 复盘建议</button></div></form><p id="rv-msg" class="hint" role="status"></p><div id="rv-ai-out"></div></section>' +
      (past.length ? '<section class="block glass tool-card cx-fold"><h2 class="block-title">' + I('list') + '历史复盘（' + past.length + '）</h2><ul class="rv-hist">' + past.map(function (x) { return '<li><button type="button" class="chip' + (x.week === ws ? ' on' : '') + '" data-week="' + x.week + '">' + x.week + ' 起</button> ' + esc((x.next || []).filter(Boolean).join(' / ') || (x.did || '').slice(0, 40)) + '</li>'; }).join('') + '</ul></section>' : '') + '</div>';
    function read() { var o = { week: ws, at: new Date().toISOString(), facts: F, next: [0, 1, 2].map(function (i) { return root.querySelector('#rv-next-' + i).value.trim(); }) }; FIELDS.forEach(function (f) { o[f[0]] = root.querySelector('#rv-' + f[0]).value.trim(); }); return o; }
    var msg = root.querySelector('#rv-msg');
    root.querySelector('#rv-form').addEventListener('submit', function (e) {
      e.preventDefault(); var o = read(), i = state.reviews.findIndex(function (x) { return x.week === ws; });
      if (i >= 0) state.reviews[i] = Object.assign(state.reviews[i], o); else state.reviews.push(o);
      if (state.reviews.length > 104) state.reviews.shift();
      ctx.save();
      renderReview(state, root, ctx, { week: ws }); root.querySelector('#rv-msg').textContent = '已保存本周复盘。';
    });
    root.querySelector('#rv-copy').addEventListener('click', function () {
      var t = md(read()); var done = function () { msg.textContent = '已复制 Markdown。'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { msg.textContent = t; }); else msg.textContent = t;
      root.__md = t;
    });
    root.querySelector('#rv-ai').addEventListener('click', function () {
      global.QuestAI.run(root.querySelector('#rv-ai-out'), '你是出海小站的复盘教练。根据下面这份每周复盘（事实部分为真实记录），用中文给出：1) 一句话总结；2) 数据里最值得注意的 1–2 点（不要编造任何数字，没有数据就说没有）；3) 对「下周 3 件事」的修改建议，要具体可执行；4) 一个风险提醒。只建议合法渠道，不承诺收入。\n\n' + md(read()), 'AI 复盘建议');
    });
    root.querySelectorAll('[data-week]').forEach(function (b) { b.addEventListener('click', function () { renderReview(state, root, ctx, { week: b.getAttribute('data-week') }); }); });
  }
  global.QuestWork = { renderWork: renderWork, renderReview: renderReview, siteSteps: siteSteps, stats28: stats28, facts: facts, md: md, weekStart: weekStart, currentWeek: () => ymd(weekStart()) };
})(typeof window !== 'undefined' ? window : globalThis);
