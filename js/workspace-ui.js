/** 工作台页面框架：按当前任务提供相邻入口，不改路由或存档。 */
(function (global) {
  const tracks = {
    prepare: { label: '确定方向', href: '#path', icon: 'map' },
    build: { label: '从词到上线', href: '#war', icon: 'tools' },
    observe: { label: '验证与迭代', href: '#me-analytics', icon: 'chart-line' },
    reference: { label: '手册与资源', href: '#guides', icon: 'book-open' },
    manage: { label: '我的练习记录', href: '#me', icon: 'user' },
  };
  // 每个页面族使用真实的前后动作。表中没有的正文页沿用其目录的上下文。
  const pages = {
    home: ['prepare', '从这里决定今天做哪一步。', '#work', '#start'],
    start: ['prepare', '先选一条路线，再做第一项真实任务。', '#path', '#war'],
    path: ['prepare', '从当前可解锁的章节开始。', '#path-quests', '#start'],
    'path-quests': ['prepare', '只勾选在线下已经完成的事项。', '#war', '#path'],
    war: ['build', '按天完成任务，遇到阻塞再翻当前站的手册。', '#war-kit', '#guides'],
    'war-keywords': ['build', '先留一个能用页面满足的词，再去生成首屏。', '#war-kit', '#guide-station-one-playbook'],
    'war-kit': ['build', '让页面先跑起来，再逐项检查上线条件。', 'toolbox/launch-checklist/index.html', 'guides/publish-static/index.html'],
    'me-sites': ['build', '把真实站点写进台账，后续数据才有归属。', '#me-analytics', '#work'],
    'war-publish': ['build', '上线后，用另一个设备检查公开网址。', 'toolbox/launch-checklist/index.html', '#war-share'],
    'war-share': ['build', '先挑一个渠道，发布后留下可追踪的记录。', '#me-analytics', '#work-review'],
    work: ['build', '先解决当前站点的阻塞，再看下一个站。', '#me-sites', '#work-review'],
    'me-analytics': ['observe', '先确认数据属于哪个站点，再据此复盘。', '#work-review', '#me-accounts'],
    'work-review': ['observe', '写下本周可核对的事实，再定下周三件事。', '#work', '#me-analytics'],
    'war-rank': ['observe', '挑一项能验证的机会，核对来源和参与门槛。', '#work-review', '#pm'],
    'war-rank-agent': ['observe', '先核对需求和交付边界，再决定是否试做。', '#war-tools', '#work-review'],
    'war-rank-ai-wool': ['observe', '折扣和免费额度以工具官方说明为准。', '#war-tools', '#me-ai'],
    'war-rank-opc': ['observe', '先看适用地区和条件，再决定是否接入你的业务。', '#pm', '#work-review'],
    'war-tools': ['observe', '先确认工具解决的一个具体问题，再看是否值得试用。', '#lib-tools', '#work-review'],
    pm: ['observe', '先筛地区和门槛，再保留一个适合当前站点的平台。', '#war-rank', '#work-review'],
    guides: ['reference', '读完一段就回到实操，用项目结果验收。', '#war', 'guides/index.html'],
    'geo-seo': ['reference', '按公开来源核对建议，回到自己的站点验证。', 'toolbox/launch-checklist/index.html', '#guides'],
    lib: ['reference', '根据当前阻塞筛工具，避免同时引入多套方案。', '#work', '#guides'],
    weekly: ['reference', '把一条新方法带回本周实践。', '#path-quests', '#work-review'],
    me: ['manage', '进度保存在当前浏览器，换设备前请导出。', '#me-stats', '#work'],
    'me-stats': ['manage', '用做过的任务回看节奏，再开始一项新任务。', '#path-quests', '#work-review'],
    'me-accounts': ['manage', '只有需要自动拉取数据时才连接账号。', '#me-analytics', '#me'],
    'me-ai': ['manage', '仅按需要配置服务商；不要分享本机密钥。', '#war-keywords', '#me'],
    changelog: ['manage', '回看最近新增功能，不影响你已有的进度。', '#work', '#weekly'],
    sitemap: ['reference', '按任务找入口；已有书签无需更换。', '#work', 'index.html'],
    dev: ['reference', '这里是项目开发文档，练站请回到工作台。', '#sitemap', '#work'],
  };
  const publicLabels = {
    'toolbox/launch-checklist/index.html': '打开上线清单',
    'guides/index.html': '阅读公开教程',
    'guides/publish-static/index.html': '查看部署教程',
    'index.html': '返回练站营首页',
  };
  function linkLabel(href, N) {
    if (publicLabels[href]) return publicLabels[href];
    const id = href.slice(1);
    const guide = id.startsWith('guide-') && N.guideById(id.slice(6));
    return guide?.title || N.navById(id)?.label || N.locate(id).page?.label || href;
  }
  function render(route, state) {
    const root = document.getElementById('workspace-route');
    if (!root) return;
    // 工作台卡片已有针对当前站点的行动，不再显示通用的「下一步」。
    if (route.hash === 'work' || QuestProjectTools.active(route.hash)) {
      root.dataset.route = route.hash;
      root.hidden = true;
      root.replaceChildren();
      return;
    }
    const N = global.QuestNav;
    const loc = N.locate(route.hash);
    const [key, advice, ...hrefs] = pages[loc.page?.id] || pages.home;
    const track = tracks[key];
    const esc = N.esc;
    const done = state.done?.length || 0;
    const action = hrefs.filter(href => href !== '#' + route.hash).map((href, i) =>
      '<a class="workspace-action' + (i === 0 ? ' workspace-action--primary' : '') + '" href="' +
      esc(href) + '">' + esc(linkLabel(href, N)) + '<span aria-hidden="true">↗</span></a>').join('');
    const html = '<div class="workspace-route-copy">' +
      '<span class="workspace-route-label">' + N.icon(track.icon) + esc(track.label) +
      '</span><span class="workspace-route-text">' + esc(advice) + '</span></div>' +
      '<div class="workspace-route-actions">' + action + '</div>' +
      (route.section === 'home' ? '<span class="workspace-route-count">已完成 <b>' + done + '</b> 项</span>' : '');
    root.dataset.family = key;
    root.dataset.route = route.hash;
    if (root.innerHTML !== html) root.innerHTML = html;
    root.hidden = false;
  }

  global.QuestWorkspaceUI = { render };
})(window);
