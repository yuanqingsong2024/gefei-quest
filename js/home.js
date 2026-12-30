/** 首页 · 访客自查、项目续做与练站路线 */
(function (global) {
  function pageSvg(hash, fallback) {
    var Nv = global.QuestNav;
    if (hash && Nv && Nv.iconName && Nv.iconName(hash)) return Nv.icon(Nv.iconName(hash));
    return global.QuestIcons ? QuestIcons.svg(fallback || 'compass') : '';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var HOME_FAQ = [
    ['怎么开始？', '已有网址就从免费清单开始。还没有页面，可以先看练站教程，或在工作台登记第一个站。'],
    ['数据存在哪？', '进度只存在你自己的浏览器里，不上传。换电脑或换浏览器之前，到「我的进度」导出 JSON，再到新浏览器导入。'],
    ['要不要付费？', '教程、清单和工作台免费。人工上线诊断单独计费，开放情况以诊断页为准。'],
    ['能保证赚钱吗？', '不承诺收益。赚钱榜和平台页只整理公开、合法的渠道，规则和额度会变，以各平台官网为准。'],
    ['和哥飞是什么关系？', '非官方。这里按公开分享的方法做学习整理，方便新手按步骤做英文出海小站。'],
  ];
  var ROUTE_LABEL = {
    work: '工作台', 'work-review': '每周复盘', war: '7 天作战日程', 'war-s2': '7 天作战日程', 'war-s3': '7 天作战日程', 'war-m': '7 天作战日程', 'war-x': '7 天作战日程',
    'war-kit': '站一实操助手', 'war-keywords': '选词练习板', 'war-rank': '每日赚钱榜', 'war-publish': '发布上线', 'war-share': '内容分发',
    path: '学习路线', 'path-quests': '任务清单', lib: '资源库', pm: '平台变现', me: '我的进度', 'me-accounts': '账号中心', 'me-analytics': '数据分析',
    'me-ai': 'AI 设置', 'me-sites': '站点台账', 'me-stats': '学习统计', start: '新手引导', guides: '手册与模板', weekly: '历史补给', changelog: '更新日志',
  };
  function routeLabel(h) {
    try {
      if (global.QuestNav && QuestNav.locate) {
        var loc = QuestNav.locate(h);
        if (loc.page && loc.page.label) return loc.page.label;
      }
    } catch (_) {}
    if (ROUTE_LABEL[h]) return ROUTE_LABEL[h];
    if (h.indexOf('lib-') === 0) return '资源库';
    if (h.indexOf('pm-') === 0) return '平台变现';
    if (h.indexOf('guide-') === 0) return '手册与模板';
    return '上次打开的页面';
  }
  function continueNext(state) {
    state = state || {};
    var done = Array.isArray(state.done) ? state.done : [];
    var sites = state.sites && Array.isArray(state.sites.items) ? state.sites.items : [];
    var plan = Array.isArray(state.rankPlan) ? state.rankPlan : [];
    if (!done.length && !sites.length && !plan.length) return null;
    var undone = plan.filter(function (p) { return p && !p.done; })[0];
    if (undone) return { text: '实操计划 · ' + (undone.name || '下一条'), href: '#war-rank', btn: '继续' };
    if (plan.length) return { text: '实操计划里的条目都勾过了', href: '#war-rank', btn: '继续' };
    var last = typeof state.lastRoute === 'string' ? state.lastRoute : '';
    if (last && last !== 'home' && last.indexOf('home-') !== 0) return { text: routeLabel(last), href: '#' + last, btn: '继续' };
    var q = global.QuestStats && QuestStats.nextQuests ? QuestStats.nextQuests(state, 1)[0] : null;
    if (q) return { text: q.title, href: '#path-quests', btn: '继续' };
    return { text: '任务清单', href: '#path-quests', btn: '继续' };
  }

  function asArr(v) { return Array.isArray(v) ? v : []; }
  function sitesOf(save) {
    return save && save.sites && Array.isArray(save.sites.items) ? save.sites.items : [];
  }
  function hostOf(u) {
    return String(u || '').replace(/^https?:\/\//i, '').replace(/[\/?#].*$/, '').toLowerCase();
  }
  function kwReady(save) {
    if (sitesOf(save).some(s => s.kw || isLiveStatus(s.status))) return true;
    var items = save && save.keywords && Array.isArray(save.keywords.items) ? save.keywords.items : [];
    var i;
    for (i = 0; i < items.length; i++) {
      if (items[i] && String(items[i].kw || '').trim()) return true;
    }
    return !!(save && save.kit && String(save.kit.keyword || '').trim());
  }
  function isLiveStatus(status) {
    return status === '已上线' || status === '已收录' || status === '有点击' || status === '有收入';
  }
  function isPublished(save) {
    var sites = sitesOf(save);
    var pub = asArr(save && save.publish);
    var i, s, h;
    for (i = 0; i < sites.length; i++) {
      s = sites[i];
      if (!s) continue;
      if (isLiveStatus(s.status)) return true;
      h = hostOf(s.domain);
      if (h && pub.some(function (p) { return p && p.ok && !p.dry && hostOf(p.url) === h; })) return true;
    }
    return false;
  }
  function hasData(save) {
    if (asArr(save && save.imports).length) return true;
    return sitesOf(save).some(function (s) { return s && Array.isArray(s.logs) && s.logs.length > 0; });
  }
  function hasReview(save) {
    return asArr(save && save.reviews).length > 0;
  }
  function visitorStarted(save) {
    if (!save || typeof save !== 'object') return false;
    if (asArr(save.done).length || kwReady(save) || sitesOf(save).length) return true;
    if (save.xp > 0) return true;
    if (asArr(save.rankPlan).length || asArr(save.rankFav).length) return true;
    if (asArr(save.publish).length || asArr(save.imports).length || asArr(save.reviews).length || asArr(save.shares).length) return true;
    if (asArr(save.weeklyClaimed).length || asArr(save.cleared).length) return true;
    if (save.kit && String(save.kit.intro || '').trim()) return true;
    var ob = save.onboarding || {};
    if (ob.tourDone === true) return true;
    if (typeof ob.tourSeenAt === 'string' && ob.tourSeenAt) return true;
    var days = ob.days || {}, k;
    for (k in days) { if (Object.prototype.hasOwnProperty.call(days, k) && days[k] === true) return true; }
    if (typeof save.lastRoute === 'string' && save.lastRoute && save.lastRoute !== 'home' && save.lastRoute.indexOf('home-') !== 0) return true;
    return false;
  }
  function oneStep(stage, title, why, href, btn) {
    return { stage: stage, title: title, why: why, href: href, btn: btn };
  }
  function nextStep(save, preferredSite) {
    save = save || {};
    const sites = sitesOf(save);
    if ((sites.length || preferredSite != null) && global.QuestWork) {
      const model = { ...save, publish: asArr(save.publish), imports: asArr(save.imports),
        shares: asArr(save.shares), reviews: asArr(save.reviews) };
      const selected = sites.find(site => site.id === preferredSite);
      if (preferredSite != null && !selected) {
        return oneStep('我的项目', '本机找不到这个项目', '请从工作台重新选择，不会改动其他站点。', 'app.html#work', '选择项目');
      }
      const ordered = selected ? [selected] : sites;
      for (const site of ordered) {
        if (site.status === '暂停') continue;
        const steps = QuestWork.siteSteps(model, site);
        const next = steps.find(step => !step.done);
        if (next) return {...oneStep('我的项目', site.name + ' · ' + next.label, next.todo, next.href, next.action), site, steps};
      }
      return {...oneStep('我的项目', '查看项目记录', '当前没有待办步骤，可在工作台查看站点与复盘。', '#work', '打开工作台'), site:selected};
    }
    return oneStep('上线自查', '检查网站是否可以发布', '用自己的网址逐项检查。', 'toolbox/launch-checklist/index.html', '免费开始自查');
  }

  var PATH_DEFS = [
    { id: 'start', label: '新手引导', hash: '#start', icon: 'flag' },
    { id: 'path', label: '学习路线', hash: '#path', icon: 'map' },
    { id: 'war', label: '建站日程', hash: '#war', icon: 'calendar-check' },
    { id: 'war-publish', label: '发布上线', hash: '#war-publish', icon: 'rocket' },
    { id: 'war-rank', label: '试渠道', hash: '#war-rank', icon: 'trophy' },
  ];
  function nodeComplete(save, id) {
    if (id === 'start') return visitorStarted(save);
    if (id === 'path') return asArr(save && save.done).length > 0 || kwReady(save) || sitesOf(save).length > 0;
    if (id === 'war') return kwReady(save);
    if (id === 'war-publish') return isPublished(save);
    if (id === 'war-rank') return hasData(save) || hasReview(save) || asArr(save && save.rankPlan).length > 0;
    return false;
  }
  function pathNodes(save) {
    var nodes = PATH_DEFS.map(function (d) {
      return { id: d.id, label: d.label, hash: d.hash, icon: d.icon, done: nodeComplete(save, d.id) };
    });
    var current = nodes.length - 1;
    var i;
    for (i = 0; i < nodes.length; i++) {
      if (!nodes[i].done) { current = i; break; }
    }
    return nodes.map(function (n, i) {
      var status = i < current ? 'done' : (i === current ? 'current' : 'locked');
      return { id: n.id, label: n.label, hash: n.hash, icon: n.icon, done: n.done, status: status, current: i === current };
    });
  }
  
  function homeMidHtml(state, step, nodes) {
    var T = global.QuestTheme;
    var doneN = nodes.filter(function (n) { return n.done; }).length;
    var total = nodes.length || 5;
    var pct = Math.round((doneN / total) * 100);
    var current = nodes.filter(function (n) { return n.current; })[0];
    var doneLabels = nodes.filter(function (n) { return n.done; }).map(function (n) { return n.label; });
    var shortcuts = [
      { href: '#work', label: '我的工作台', icon: 'compass' },
      { href: '#me-sites', label: '站点台账', icon: 'list' }
    ];
    var doneLine = doneLabels.length
      ? '最近完成：' + doneLabels.map(esc).join('、')
      : '完成第一个节点后，进度会显示在这里。';
    return '<aside class="home-path-mid" aria-label="学习进度与快捷入口">' +
      '<img class="home-mid-illo" data-art="home-mid" src="' + T.art('home-mid') + '" alt="' + T.artAlt('home-mid') + '" width="480" height="480" loading="lazy" decoding="async" />' +
      '<div class="home-mid-card home-mid-progress">' +
      '<div class="home-mid-head"><h2>学习进度</h2><span class="home-mid-frac">' + doneN + ' / ' + total + '</span></div>' +
      '<p class="home-mid-cur">当前：<b>' + esc((current && current.label) || (step && step.stage) || '主线') + '</b>' +
      '</p>' +
      '<div class="bar bar-xp home-mid-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div>' +
      '<p class="home-mid-done">' + doneLine + '</p>' +
      '</div>' +
      '<div class="home-mid-card home-mid-shortcuts">' +
      '<h2>快捷入口</h2><div class="home-mid-links">' +
      shortcuts.map(function (x) {
        return '<a class="home-mid-link" href="' + x.href + '">' + pageSvg(x.href, x.icon) + '<span>' + esc(x.label) + '</span></a>';
      }).join('') +
      '</div></div>' +
      '</aside>';
  }

  // 与无脚本入口共用同一份首屏；app 初始化完成后会移除原始节点。
  const landing = document.getElementById('app-fallback');

  function renderPractice(root, state) {
    if (!root) return;
    var T = global.QuestTheme;
    var resume = continueNext(state);
    const project = new URLSearchParams(location.search).get('site');
    const step = nextStep(state, project);
    var nodes = pathNodes(state);
    var nodesHtml = nodes.map(function (n) {
      var cls = 'home-path-node is-' + n.status + (n.done && n.status !== 'done' ? ' is-done' : '');
      var id = n.current ? ' id="home-path-today"' : '';
      var mark = n.status === 'done' || (n.done && n.current) ? '✓' : '';
      return '<li class="' + cls + '"' + id + (n.current ? ' aria-current="step"' : '') + '>' +
        '<a href="' + n.hash + '">' +
        '<span class="home-path-dot" aria-hidden="true">' + mark + '</span>' +
        '<span class="home-path-label">' + pageSvg(n.hash, n.icon) + esc(n.label) + '</span>' +
        '</a></li>';
    }).join('');
    root.innerHTML =
      '<section class="home-band band-a home-path-band" id="home-path" data-tour="path" data-reveal>' +
      '<div class="home-inner home-path-layout">' +
      '<section class="home-map"><h2>练站路线</h2><ol class="home-path">' + nodesHtml + '</ol></section>' +
      homeMidHtml(state, step, nodes) +
      '<div class="home-path-rail" id="home-rank">' +
      '<aside class="home-path-side" aria-label="练站手册">' +
      '<img class="home-path-illo" data-art="today-quest" src="' + T.art('today-quest') + '" alt="' + T.artAlt('today-quest') + '" width="640" height="640" loading="lazy" decoding="async" />' +
      '<h2>练站手册</h2><p class="home-path-title">从找词到建站，再到收款。</p>' +
      '<a class="home-text-link" href="#guide-full-method-playbook">打开完整手册 →</a>' +
      (resume && resume.href !== step.href ? '<p class="home-resume"><a href="' + esc(resume.href) + '">上次记录：' + esc(resume.text) + '</a></p>' : '') +
      '</aside>' +
      '</div></div></section>' +
      '<details class="launch-practice launch-width"><summary>今日练习与选题工具</summary>' +
      '<div class="home-inner">' +
      (global.QuestStats && typeof QuestStats.todayCard === 'function' ? QuestStats.todayCard(state) : '') +
      '<div class="kw-card-slot home-kw-slot"></div>' +
      '<div class="dig15-card-slot home-dig15-slot"></div>' +
      '<div class="gap-card-slot home-gap-slot"></div>' +
      '<div class="intent-card-slot home-intent-slot"></div>' +
      '<div class="xy-offer-card-slot home-xy-offer-slot"></div>' +
      '</div></details>';
    var slot = root.querySelector('.home-kw-slot');
    if (slot && global.QuestKeywordCard && typeof QuestKeywordCard.mount === 'function') {
      QuestKeywordCard.mount(slot);
    }
    var dig15 = root.querySelector('.home-dig15-slot');
    if (dig15 && global.QuestDig15Card && typeof QuestDig15Card.mount === 'function') {
      QuestDig15Card.mount(dig15);
    }
    var gap = root.querySelector('.home-gap-slot');
    if (gap && global.QuestGapCard && typeof QuestGapCard.mount === 'function') {
      QuestGapCard.mount(gap);
    }
    var intent = root.querySelector('.home-intent-slot');
    if (intent && global.QuestIntentCard && typeof QuestIntentCard.mount === 'function') {
      QuestIntentCard.mount(intent);
    }
    var xyo = root.querySelector('.home-xy-offer-slot');
    if (xyo && global.QuestXianyuOfferCard && typeof QuestXianyuOfferCard.mount === 'function') {
      QuestXianyuOfferCard.mount(xyo);
    }
    if (global.QuestShell && QuestShell.mountReveal) QuestShell.mountReveal(root);
  }


  function renderHome(root, state, step) {
    const T = global.QuestTheme;
    const project = new URLSearchParams(location.search).get('site');
    step ||= nextStep(state, project);
    const id = step.site?.id ?? project;
    const scope = id == null ? '' : '?site=' + encodeURIComponent(id);
    const front = landing.cloneNode(true);
    front.removeAttribute('id');
    T.refreshArt(front);
    const cta = front.querySelector('.btn-primary');
    cta.id = 'home-cta';
    if (scope) for (const link of front.querySelectorAll('a')) link.href += scope;
    if (sitesOf(state).length || project !== null) {
      const copy = front.querySelector('.launch-copy');
      copy.id = 'home-continue';
      copy.querySelector('.launch-mark').textContent = step.steps ? '我的项目 · 下一步' : '我的工作台';
      copy.querySelector('h1').textContent = step.title;
      copy.querySelector('.launch-sub').textContent = step.why;
      cta.setAttribute('href', step.href);
      cta.textContent = step.btn;
      const secondary = copy.querySelector('.launch-secondary');
      secondary.href = step.href.endsWith('#work') ? 'overview.html' : 'app.html#work';
      secondary.textContent = step.href.endsWith('#work') ? '浏览练站教程' : '查看所有站点';
    }
    if (step.steps) {
      const steps = step.steps;
      const active = steps.find(item => !item.done);
      const bar = document.createElement('nav');
      bar.className = 'launch-steps launch-width';
      bar.setAttribute('aria-label', step.site.name + ' 的项目进度');
      bar.innerHTML = steps.map((item, i) => '<a href="' + esc(item.href) + '"' +
        (item === active ? ' aria-current="step"' : '') + '><small>' +
        (item.done ? '已完成' : '0' + (i+1)) + '</small>' + esc(item.label) + '</a>').join('');
      front.querySelector('.launch-hero').after(bar);
    }
    root.replaceChildren(front);
    const kit = id == null ? '#war-kit' : QuestProjectTools.href(id, 'kit');
    root.insertAdjacentHTML('beforeend',
      '<div id="home-tools" class="launch-width launch-tools-heading"><h2>建站工具</h2><div><a data-cases href="cases/index.html' + scope + '">自查案例集</a>　<a data-tools href="toolbox/index.html' + scope + '">全部工具 →</a></div></div>' +
      '<section class="launch-links launch-width" aria-label="实用工具">' +
      '<a href="toolbox/keyword-score/index.html' + scope + '"><small>01 / 选词</small>对比候选关键词 ↗</a>' +
      '<a href="' + kit + '"><small>02 / 建页</small>生成可用工具站 ↗</a>' +
      '<a href="toolbox/seo-preview/index.html' + scope + '"><small>03 / 搜索</small>预览标题与描述 ↗</a></section>' +
      '<div class="launch-width launch-more"><a data-review href="services/site-launch-review/index.html' + scope + '">查看诊断样例 →</a>' +
      '<a href="#start">练站路线与选题练习 →</a><a href="#sitemap">资料与旧版工具 →</a></div>' +
      '<section class="home-band band-b" id="home-split" data-reveal><div class="home-inner">' +
      '<details class="home-more">' +
      '<summary>为什么做 · 常见问题</summary>' +
      '<div class="home-pair">' +
      '<section id="home-why"><div class="sec-head"><h2>' + QuestNav.icon('bulb') + '为什么做这个网站</h2></div><div class="home-why">' +
      '<p>这里把做站拆成可验证的步骤。历史资料和练习工具可在<a href="#sitemap">资源目录</a>找到。</p>' +
      '<ul><li>不承诺收益。</li><li>公开资料请以官方最新信息为准。</li><li>进度只存在你自己的浏览器。</li></ul></div></section>' +
      '<section id="home-faq"><div class="sec-head"><h2>' + QuestNav.icon('list') + '常见问题</h2></div><div class="faq">' +
      HOME_FAQ.map(function (qa) {
        return '<details><summary>' + esc(qa[0]) + '</summary><p>' + esc(qa[1]) + '</p></details>';
      }).join('') + '</div></section></div></details></div></section>');
    if (global.QuestShell) QuestShell.mountReveal(root);
  }
  global.QuestHome = { renderHome, renderPractice, FAQ: HOME_FAQ, nextStep, pathNodes, homeMidHtml };
})(typeof window !== 'undefined' ? window : globalThis);
