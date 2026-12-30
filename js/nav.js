/** 唯一名称表 + 路由 + 统一壳（顶栏 / 区块头带 / 页脚）+ 旧链接兼容 */
(function (global) {
  var I = function (n, c) { return global.QuestIcons ? global.QuestIcons.svg(n, c) : ''; };
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var SITE_NAME = '出海小站练站营';
  /** 顶栏、下拉、底部栏、页脚、网站地图、标题和 FLOW 都从这里生成。路由 hash 不改。 */
  var START_PAGE = { id: 'start', label: '新手引导', short: '新手', icon: 'flag', hash: '#start', owns: ['start', 'start-*'],
    desc: '学习、实施、赚钱三条路线，前 7 天清单，以及可以重播的新手导览。' };
  var WEEKLY_PAGE = { id: 'weekly', label: '历史补给', icon: 'calendar', hash: '#weekly', owns: ['weekly'],
    desc: '每周几张短卡片，已暂停更新。' };
  var SITE_NAV = [
    { id: 'home', label: '首页', short: '首页', icon: 'home', hash: '#home', owns: ['home', 'home-*'],
      desc: '从挖词到多站的完整练习路线。' },
    { id: 'learn', label: '学习', short: '学习', icon: 'book-open', hash: '#path', tint: 'learn',
      desc: '学习路线、任务清单、手册与模板、AEO / GEO / SEO、资源库。',
      children: [
        { id: 'path', label: '学习路线', icon: 'map', hash: '#path', owns: ['path'],
          desc: '按章节看关卡地图，知道自己在哪一章。' },
        { id: 'path-quests', label: '任务清单', icon: 'checklist', hash: '#path-quests', owns: ['path-quests'],
          desc: '勾选当前章节里已经做完的任务。' },
        { id: 'guides', label: '手册与模板', icon: 'file-text', hash: '#guides', owns: ['guides', 'guide-*'],
          desc: '作战手册、单页模板和渠道笔记。' },
        { id: 'geo-seo', label: 'AEO / GEO / SEO', icon: 'search', hash: '#geo-seo', owns: ['geo-seo'],
          desc: 'AEO / GEO / SEO 原则要点与历史公开资讯；每条附来源，不承诺流量或收益。' },
        { id: 'lib', label: '资源库', icon: 'archive', hash: '#lib', owns: ['lib', 'lib-*'],
          desc: '免费工具、托管、渠道和同路人方法。' },
      ] },
    { id: 'do', label: '实施', short: '实施', icon: 'tools', hash: '#war', tint: 'do',
      desc: '从 7 天日程做到发布、分发和工作台。',
      children: [
        { id: 'war', label: '7 天作战日程', icon: 'calendar-check', hash: '#war', owns: ['war', 'war-s2', 'war-s3', 'war-m', 'war-x'],
          desc: '五个阶段各一张 7 天清单，勾选和任务清单同一份进度。' },
        { id: 'war-keywords', label: '选词练习板', icon: 'tag', hash: '#war-keywords', owns: ['war-keywords'],
          desc: '给候选词打分，决定适不适合练手。' },
        { id: 'war-kit', label: '站一实操助手', icon: 'wand', hash: '#war-kit', owns: ['war-kit'],
          desc: '选工具、试用并下载静态网站。' },
        { id: 'me-sites', label: '我的站点台账', icon: 'ledger', hash: '#me-sites', owns: ['me-sites'],
          desc: '记下站名、域名和主词，按月记数据。' },
        { id: 'war-publish', label: '发布上线', icon: 'rocket', hash: '#war-publish', owns: ['war-publish'],
          desc: '用细粒度 Token 把页面写进你的仓库。' },
        { id: 'war-share', label: '内容分发', icon: 'send', hash: '#war-share', owns: ['war-share'],
          desc: '生成各平台文案，由你自己去发布。' },
        { id: 'work', label: '工作台', icon: 'dashboard', hash: '#work', owns: ['work'],
          desc: '看每个站点现在该做的下一步。' },
      ] },
    { id: 'earn', label: '赚钱', short: '赚钱', icon: 'coin', hash: '#war-rank', tint: 'earn',
      desc: '看数据、写复盘、选今天的一条。',
      children: [
        { id: 'me-analytics', label: '数据分析', icon: 'chart-line', hash: '#me-analytics', owns: ['me-analytics'],
          desc: '只显示你导入或拉取的数字。' },
        { id: 'work-review', label: '每周复盘', icon: 'clipboard-check', hash: '#work-review', owns: ['work-review'],
          desc: '写下本周事实和下周 3 件事。' },
        { id: 'war-rank', label: '每日赚钱榜', icon: 'trophy', hash: '#war-rank', owns: ['war-rank', 'war-rank-xianyu', 'war-rank-ai-life'],
          desc: '按日期归档的公开渠道资料，不保证收益。' },
        { id: 'war-rank-agent', label: 'Agent 赚钱', icon: 'sparkle', hash: '#war-rank-agent', owns: ['war-rank-agent'],
          desc: '历史 Agent 应用案例，按原日期保留。' },
        { id: 'war-rank-ai-wool', label: 'AI 羊毛', icon: 'tag', hash: '#war-rank-ai-wool', owns: ['war-rank-ai-wool'],
          desc: 'AI 订阅折扣、免费额度与 Token 福利，以官方为准。' },
        { id: 'war-rank-opc', label: 'OPC 一人公司', short: 'OPC', icon: 'build', hash: '#war-rank-opc', owns: ['war-rank-opc'],
          desc: '一人公司政策摘要、可做业务与接活渠道；历史情报，不承诺收益。' },
        { id: 'war-tools', label: '工具发掘', icon: 'wrench', hash: '#war-tools', owns: ['war-tools'],
          desc: '按日期整理的 GitHub 项目与生活工具。' },
        { id: 'pm', label: '平台变现', icon: 'wallet', hash: '#pm', owns: ['pm', 'pm-*'],
          desc: '各平台的门槛和分成，以官网为准。' },
      ] },
    { id: 'mine', label: '我的', short: '我的', icon: 'user', hash: '#me', dataNav: 'me', tint: 'neutral', slot: 'end',
      desc: '进度、统计、账号和 AI 设置。',
      children: [
        { id: 'me', label: '我的进度', icon: 'gauge', hash: '#me', owns: ['me'],
          desc: '等级、成就，以及本机备份。' },
        { id: 'me-stats', label: '学习统计', icon: 'bar-chart', hash: '#me-stats', owns: ['me-stats'],
          desc: '打卡热力图、连续天数和各章进度。' },
        { id: 'me-accounts', label: '账号中心', icon: 'key', hash: '#me-accounts', owns: ['me-accounts'],
          desc: '只保存你自己的官方 Token。' },
        { id: 'me-ai', label: 'AI 设置', icon: 'sparkle', hash: '#me-ai', owns: ['me-ai'],
          desc: '选择 AI 服务商；不填也能用内置模板。' },
        { id: 'changelog', label: '更新日志', icon: 'history', hash: '#changelog', owns: ['changelog'],
          desc: '这个网站最近改了什么。' },
      ] },
  ];
  var SITEMAP = { id: 'sitemap', label: '资源目录', icon: 'sitemap', hash: '#sitemap', desc: '常用工具和旧版资料。' };
  var DEV_SECTION = { id: 'dev', label: '开发者文档', icon: 'code', hash: '#dev', desc: '项目开发过程文档，供维护者查阅。' };
  /** 主线顺序。必须是 START_PAGE + SITE_NAV 从上到下的子序列。 */
  var FLOW_IDS = ['start', 'path', 'path-quests', 'war', 'war-keywords', 'war-kit', 'me-sites', 'war-publish', 'war-share', 'work', 'me-analytics', 'work-review', 'war-rank', 'pm'];
  function tabsFrom(groupId) {
    var g = null, i;
    for (i = 0; i < SITE_NAV.length; i++) if (SITE_NAV[i].id === groupId) g = SITE_NAV[i];
    return ((g && g.children) || []).map(function (c) { return { id: c.id, label: c.label, icon: c.icon, hash: c.hash }; });
  }
  var PATH_TABS = tabsFrom('learn');
  var WAR_TABS = tabsFrom('do');
  var EARN_TABS = tabsFrom('earn');
  var ME_TABS = tabsFrom('mine');

  var STATIONS = [
    { n: 1, label: '站一', name: '站一 · 上线第一站', icon: 'island1', hash: '#war', guide: 'station-one-playbook' },
    { n: 2, label: '站二', name: '站二 · 一词一站', icon: 'island2', hash: '#war-s2', guide: 'station-two-playbook' },
    { n: 3, label: '站三', name: '站三 · 扩内页', icon: 'island3', hash: '#war-s3', guide: 'station-three-playbook' },
    { n: 4, label: '变现', name: '变现 · 广告与联盟', icon: 'chart', hash: '#war-m', guide: 'monetize-playbook' },
    { n: 5, label: '放大', name: '放大 · 复制到多站', icon: 'rocket', hash: '#war-x', guide: 'scale-playbook' },
  ];

  var LIB_CATS = [
    { id: 'tools', label: '免费工具', icon: 'wrench' },
    { id: 'hosting', label: '托管与域名', icon: 'globe' },
    { id: 'monetize', label: '变现渠道', icon: 'coin' },
    { id: 'paths', label: '可试路径', icon: 'route' },
    { id: 'xianyu', label: '闲鱼·非实物', icon: 'fish' },
    { id: 'tips', label: '技巧速记', icon: 'bulb' },
    { id: 'peers', label: '同路人方法', icon: 'users' },
  ];

  var GUIDES = [
    { id: 'full-method-playbook', group: 'playbook', title: '完整主线说明', icon: 'map', desc: '找词→建站→SEO→变现→收款全流程。' },
    { id: 'station-one-playbook', group: 'playbook', title: '站一手册', icon: 'island1', desc: '定词、上线一页、挂统计与 GSC。' },
    { id: 'station-two-playbook', group: 'playbook', title: '站二手册', icon: 'island2', desc: '一个真实需求词做一站，看曝光。' },
    { id: 'station-three-playbook', group: 'playbook', title: '站三手册', icon: 'island3', desc: '扩内页、内链与收录。' },
    { id: 'monetize-playbook', group: 'playbook', title: '变现手册', icon: 'chart', desc: 'AdSense / 联盟门槛与路径文档。' },
    { id: 'scale-playbook', group: 'playbook', title: '放大手册', icon: 'rocket', desc: '复用流程到多站，避免空壳。' },
    { id: 'tpl-station-one', group: 'template', title: '站一单页模板', icon: 'template', href: 'starters/station-one/', desc: '英文单页 Starter，替换 YOURBRAND 即可部署。' },
    { id: 'tpl-station-two', group: 'template', title: '站二单页模板', icon: 'template', href: 'starters/station-two/', desc: '关键词单页 Starter，替换 TARGET_KEYWORD。' },
    { id: 'channels-and-tips', group: 'note', title: '渠道与羊毛笔记', icon: 'coin', desc: '免费工具、托管、变现、可试路径与闲鱼完整笔记。' },
    { id: 'peer-methods', group: 'note', title: '同路人方法笔记', icon: 'users', desc: '公开的同类出海建站方法摘要。' },
    { id: 'resource-expansion', group: 'note', title: '资源库扩容配方', icon: 'toolbox', desc: '新增资源条目的收录标准。' },
    { id: 'weekly-template', group: 'note', title: '每周补给模板', icon: 'calendar', desc: '每周知识卡的写法模板。' },
  ];
  var GUIDE_GROUPS = [
    { id: 'playbook', label: '作战手册' },
    { id: 'template', label: '开站模板' },
    { id: 'note', label: '笔记' },
  ];
  var DEV_DOCS = [
    { id: 'PHASE20-HOME-ONBOARDING', title: 'Phase 20 · 新手引导 + 首页重做' },
    { id: 'MASTER-STATUS', title: '总进度 MASTER-STATUS' },
    { id: 'PHASE17-SHARE', title: 'Phase 17 · 内容分发（免费）' },
    { id: 'PHASE18-DESIGN', title: 'Phase 18 · 紧凑页面 + Google 连接 + 工作台' },
    { id: 'PHASE19-ROADMAP', title: 'Phase 19 · 路线图（免费优先）' },
    { id: 'PHASE16-WORKBENCH', title: 'Phase 16 · 实操工作台' },
    { id: 'PHASE15-PLATFORMS', title: 'Phase 15 · 平台变现（国内 + 海外）' },
    { id: 'PHASE14-AI-PROVIDERS', title: 'Phase 14 · AI 服务商列表' },
    { id: 'PHASE13-AI', title: 'Phase 13 · AI 设置与助手' },
    { id: 'PHASE12-RANK', title: 'Phase 12 · 每日赚钱榜' },
    { id: 'PHASE11-POLISH', title: 'Phase 11 · 网站质感打磨' },
    { id: 'PHASE10-STATS', title: 'Phase 10 · 学习统计与更新日志' },
    { id: 'PHASE9-TOOLS', title: 'Phase 9 · 实操工具' },
    { id: 'PHASE8-IA', title: 'Phase 8 · 信息架构' },
    { id: 'PHASE7-DESIGN', title: 'Phase 7 · 设计方案' },
    { id: 'PHASE5-ROADMAP', title: 'Phase 5 · 路线图' },
    { id: 'PHASE5-DESIGN', title: 'Phase 5 · 设计' },
    { id: 'PHASE4-ROADMAP', title: 'Phase 4 · 路线图' },
    { id: 'PHASE4-DESIGN', title: 'Phase 4 · 设计' },
    { id: 'PHASE3-ROADMAP', title: 'Phase 3 · 路线图' },
    { id: 'PHASE3-DESIGN', title: 'Phase 3 · 设计' },
    { id: 'PHASE2-ROADMAP', title: 'Phase 2 · 路线图' },
    { id: 'PHASE2-DESIGN', title: 'Phase 2 · 设计' },
    { id: 'TASKS', title: '任务表 TASKS' },
    { id: 'TESTLOG', title: '测试记录 TESTLOG' },
  ];

  /** 旧 hash → 新 hash（永久兼容） */
  var ALIASES = {
    '': 'home', map: 'path', quest: 'path-quests', quests: 'path-quests', ship: 'weekly',
    ach: 'me', settings: 'me', resources: 'lib', 'war-s1': 'war', guide: 'guides', docs: 'guides',
    tools: 'lib-tools', hosting: 'lib-hosting', monetize: 'lib-monetize', paths: 'lib-paths',
    xianyu: 'lib-xianyu', tips: 'lib-tips', peers: 'lib-peers', 'lib-docs': 'guides', 'lib-all': 'lib', rank: 'war-rank', ai: 'me-ai', 'ai-settings': 'me-ai', stats: 'me-stats', 'me-changelog': 'changelog', updates: 'changelog', platforms: 'pm', accounts: 'me-accounts', 'account-center': 'me-accounts', publish: 'war-publish', share: 'war-share', dashboard: 'work', 'war-work': 'work', review: 'work-review', 'weekly-review': 'work-review', 'me-review': 'work-review', fupan: 'work-review', distribute: 'war-share', 'war-distribute': 'war-share', deploy: 'war-publish', analytics: 'me-analytics', import: 'me-analytics', 'data-import': 'me-analytics', workbench: 'me-accounts', monetize: 'pm', 'pm-all': 'pm', cn: 'pm-cn', intl: 'pm-global', overseas: 'pm-global', 'cn-short-drama': 'pm-cn-drama', 'guide-start': 'start', onboarding: 'start', newbie: 'start',
    'home-today': 'start', 'home-rank': 'war-rank', 'home-path': 'start', 'home-path-today': 'start', 'home-progress': 'me', 'home-sections': 'start', 'home-tools': 'war', 'home-steps': 'start', 'home-res': 'pm', 'home-guides': 'guides',
    learn: 'path', do: 'war', practice: 'war', earn: 'war-rank', money: 'war-rank', 'agent-money': 'war-rank-agent', 'war-agent': 'war-rank-agent', 'ai-wool': 'war-rank-ai-wool', 'war-ai-wool': 'war-rank-ai-wool', 'wool': 'war-rank-ai-wool', opc: 'war-rank-opc', 'github-finds': 'war-tools', 'tool-find': 'war-tools', 'tools-find': 'war-tools', 'war-rank-tools': 'war-tools', res: 'lib',
    aeo: 'geo-seo', seo: 'geo-seo', geo: 'geo-seo', 'aeo-geo': 'geo-seo', 'geo-aeo': 'geo-seo', 'aeo-geo-seo': 'geo-seo',
  };
  function isDevId(id) { return DEV_DOCS.some(function (d) { return d.id === id; }); }
  function guideById(id) { return GUIDES.filter(function (g) { return g.id === id; })[0]; }
  function navById(id) {
    if (id === 'dev') return DEV_SECTION;
    if (id === 'sitemap') return SITEMAP;
    if (id === START_PAGE.id || (id && id.indexOf('start-') === 0)) return START_PAGE;
    if (id === WEEKLY_PAGE.id) return WEEKLY_PAGE;
    var i, n, c;
    for (i = 0; i < SITE_NAV.length; i++) if (SITE_NAV[i].id === id) return SITE_NAV[i];
    for (i = 0; i < SITE_NAV.length; i++) {
      n = SITE_NAV[i];
      if (!n.children) continue;
      for (c = 0; c < n.children.length; c++) if (n.children[c].id === id) return n.children[c];
    }
    return null;
  }
  function matchPat(pat, id) {
    if (!pat) return false;
    if (pat.charAt(pat.length - 1) === '*') {
      var pre = pat.slice(0, -1);
      return id.indexOf(pre) === 0 && id.length >= pre.length;
    }
    return pat === id;
  }
  function pageOwns(page, id) {
    return !!page && (page.owns || []).some(function (p) { return matchPat(p, id); });
  }
  function hashId(raw) {
    return canonical(String(raw || '').replace(/^#/, '').split('?')[0]);
  }
  function locate(raw) {
    var id = hashId(raw);
    var i, g, c;
    for (i = 0; i < SITE_NAV.length; i++) {
      g = SITE_NAV[i];
      if (g.children) {
        for (c = 0; c < g.children.length; c++) {
          if (pageOwns(g.children[c], id)) return { group: g, page: g.children[c], id: id };
        }
      } else if (pageOwns(g, id)) return { group: g, page: g, id: id };
    }
    if (pageOwns(START_PAGE, id)) return { group: null, page: START_PAGE, id: id };
    if (pageOwns(WEEKLY_PAGE, id)) return { group: null, page: WEEKLY_PAGE, id: id };
    if (id === 'sitemap') return { group: null, page: SITEMAP, id: id };
    if (id === 'dev' || id.indexOf('dev-') === 0) return { group: null, page: DEV_SECTION, id: id };
    return { group: null, page: null, id: id };
  }
  function pagesOwning(raw) {
    var id = hashId(raw);
    var out = [];
    SITE_NAV.forEach(function (g) {
      if (g.children) g.children.forEach(function (c) { if (pageOwns(c, id)) out.push(c); });
      else if (pageOwns(g, id)) out.push(g);
    });
    if (pageOwns(START_PAGE, id)) out.push(START_PAGE);
    if (pageOwns(WEEKLY_PAGE, id)) out.push(WEEKLY_PAGE);
    return out;
  }
  function mainFlow() {
    var want = {};
    FLOW_IDS.forEach(function (id) { want[id] = true; });
    var out = [];
    function walk(n) {
      if (want[n.id]) out.push({ id: n.id, hash: n.hash, title: n.label });
      (n.children || []).forEach(walk);
    }
    walk(START_PAGE);
    SITE_NAV.forEach(walk);
    return out;
  }
  function nextInGroup(raw) {
    var loc = locate(raw);
    if (!loc.group || !loc.group.children || !loc.page) return null;
    var kids = loc.group.children, i;
    for (i = 0; i < kids.length; i++) if (kids[i].id === loc.page.id) return kids[i + 1] || null;
    return null;
  }

  function canonical(raw) {
    raw = String(raw || '').replace(/^#/, '');
    if (raw.indexOf('cat-') === 0) raw = raw.slice(4);
    return Object.prototype.hasOwnProperty.call(ALIASES, raw) ? ALIASES[raw] : raw;
  }

  /** 解析 hash → { section, view, param, hash } */
  function parse(raw) {
    var h = canonical(raw);
    if (/^home(-|$)/.test(h)) return { section: 'home', view: 'home', param: h === 'home' ? '' : h, hash: h };
    var startTrack = /^start(?:-(learn|do|earn))?$/.exec(h);
    if (startTrack) return { section: 'start', view: 'start', param: startTrack[1] || '', hash: h };
    if (h === 'path') return { section: 'path', view: 'map', hash: h };
    if (h === 'path-quests') return { section: 'path', view: 'quests', hash: h };
    var st = { war: 1, 'war-s2': 2, 'war-s3': 3, 'war-m': 4, 'war-x': 5 };
    if (h === 'war-kit') return { section: 'war', view: 'kit', hash: h };
    if (h === 'war-keywords') return { section: 'war', view: 'keywords', hash: h };
    if (h === 'work') return { section: 'war', view: 'work', hash: h };
    if (h === 'work-review') return { section: 'war', view: 'review', hash: h };
    if (h === 'war-share') return { section: 'war', view: 'share', hash: h };
    if (h === 'war-publish') return { section: 'war', view: 'publish', hash: h };
    if (h === 'me-accounts') return { section: 'me', view: 'accounts', hash: h };
    if (h === 'me-analytics') return { section: 'me', view: 'analytics', hash: h };
    if (h === 'war-rank-agent') return { section: 'war', view: 'rank-agent', hash: h };
    if (h === 'war-rank-ai-wool') return { section: 'war', view: 'rank-ai-wool', hash: h };
    if (h === 'war-rank-opc') return { section: 'war', view: 'rank-opc', hash: h };
    if (h === 'war-tools') return { section: 'war', view: 'tools', hash: h };
    if (h === 'war-rank' || h === 'war-rank-xianyu' || h === 'war-rank-ai-life') return { section: 'war', view: 'rank', param: h === 'war-rank-xianyu' ? 'xianyu' : (h === 'war-rank-ai-life' ? 'ai-life' : ''), hash: h };
    if (h === 'me-sites') return { section: 'me', view: 'sites', hash: h };
    if (h === 'me-ai') return { section: 'me', view: 'ai', hash: h };
    if (h === 'me-stats') return { section: 'me', view: 'stats', hash: h };
    if (h === 'changelog') return { section: 'me', view: 'changelog', hash: h };
    if (st[h]) return { section: 'war', view: 'war', param: st[h], hash: h };
    if (h === 'pm' || h.indexOf('pm-') === 0) return { section: 'lib', view: 'pm', param: h === 'pm' ? '' : h.slice(3), hash: h };
    if (/^(cn|gl)-[a-z]/.test(h)) return { section: 'lib', view: 'pm', param: h, hash: 'pm-' + h };
    if (h === 'lib') return { section: 'lib', view: 'lib', param: 'all', hash: h };
    if (h.indexOf('lib-') === 0) return { section: 'lib', view: 'lib', param: h.slice(4), hash: h };
    if (h === 'guides') return { section: 'guides', view: 'guides', hash: h };
    if (h === 'geo-seo') return { section: 'geo-seo', view: 'geo-seo', hash: h };
    if (h.indexOf('guide-') === 0) return { section: 'guides', view: 'doc', param: h.slice(6), hash: h };
    if (h === 'dev') return { section: 'dev', view: 'dev', hash: h };
    if (h.indexOf('dev-') === 0) return { section: 'dev', view: 'doc', param: h.slice(4), hash: h };
    if (h === 'weekly') return { section: 'weekly', view: 'weekly', hash: h };
    if (h === 'me') return { section: 'me', view: 'me', hash: h };
    if (h === 'sitemap') return { section: 'sitemap', view: 'sitemap', hash: h };
    return { section: 'home', view: 'home', param: '', hash: 'home' };
  }

  /** 任意旧 href → 站内路由（.md → #guide-/#dev-，resources.html#x → #lib-x，旧 hash → 新 hash） */
  function fixHref(href) {
    if (!href || /^(https?:|mailto:|javascript:)/i.test(href)) return href;
    var m = href.match(/(?:^|\/)([A-Za-z0-9_-]+)\.md(?:#.*)?$/);
    if (m) return isDevId(m[1]) || m[1] === 'DESIGN-SPEC' ? (m[1] === 'DESIGN-SPEC' ? 'DESIGN-SPEC.html' : '#dev-' + m[1]) : '#guide-' + m[1];
    m = href.match(/^(?:\.\.?\/)*resources\.html(?:#(.*))?$/);
    if (m) return '#' + (m[1] ? canonical(m[1]).replace(/^(?!lib)/, 'lib-') : 'lib');
    m = href.match(/^index\.html#(.+)$/);
    if (m && !/^(main|tutorials)$/.test(m[1])) return '#' + canonical(m[1]);
    if (href.charAt(0) === '#') return '#' + canonical(href);
    return href;
  }
  function fixLinks(root) {
    (root || document).querySelectorAll('a[href]').forEach(function (a) {
      var o = a.getAttribute('href'), n = fixHref(o);
      if (n !== o) a.setAttribute('href', n);
      if (n && n.charAt(0) === '#') { a.removeAttribute('target'); a.removeAttribute('rel'); }
    });
  }

  function unseenCount() {
    try { var raw = JSON.parse(localStorage.getItem('gefei-quest-save-v1') || 'null'); return global.QuestStats ? global.QuestStats.unseen(raw || {}) : 0; } catch (_) { return 0; }
  }
  function currentHash() {
    try { return String(location.hash || '').replace(/^#/, '').split('?')[0]; } catch (_) { return ''; }
  }
  function hereLoc() { return locate(currentHash()); }
  function canHover() {
    try { return global.matchMedia('(hover: hover) and (min-width: 641px)').matches; } catch (_) { return false; }
  }
  function dropOf(node, root) {
    var drop = node && node.closest ? node.closest('.nav-drop') : null;
    return drop && root.contains(drop) ? drop : null;
  }
  function openDrop(drop) {
    var root = drop.parentNode;
    if (root) [].forEach.call(root.querySelectorAll('.nav-drop.is-open'), function (d) { if (d !== drop) closeDrop(d); });
    drop.classList.add('is-open');
    var btn = drop.querySelector('.nav-caret');
    var menu = drop.querySelector('.nav-menu');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (menu) menu.removeAttribute('hidden');
  }
  function closeDrop(drop) {
    if (!drop) return;
    drop.classList.remove('is-open');
    var btn = drop.querySelector('.nav-caret');
    var menu = drop.querySelector('.nav-menu');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (menu) menu.setAttribute('hidden', '');
  }
  function closeDrops(root) {
    (root || document).querySelectorAll('.nav-drop.is-open').forEach(closeDrop);
  }
  function menuItems(drop) {
    return [].slice.call(drop.querySelectorAll('.nav-menu a, .nav-menu [data-theme-set]')).filter(function (node) {
      return node.getClientRects().length > 0;
    });
  }
  function bindNav(el) {
    if (el.getAttribute('data-nav-bound') === '1') return;
    el.setAttribute('data-nav-bound', '1');
    el.addEventListener('mouseover', function (e) {
      if (!canHover()) return;
      var drop = dropOf(e.target, el);
      if (!drop || drop.classList.contains('is-open')) return;
      openDrop(drop);
      drop.setAttribute('data-via', 'hover');
    });
    el.addEventListener('mouseout', function (e) {
      if (!canHover()) return;
      var drop = dropOf(e.target, el);
      if (!drop) return;
      var rel = e.relatedTarget;
      if (rel && drop.contains(rel)) return;
      if (drop.contains(document.activeElement)) return;
      closeDrop(drop);
    });
    el.addEventListener('click', function (e) {
      var caret = e.target.closest && e.target.closest('.nav-caret');
      if (caret && el.contains(caret)) {
        e.preventDefault();
        var drop = caret.closest('.nav-drop');
        if (drop.getAttribute('data-via') === 'hover' && drop.classList.contains('is-open')) {
          drop.setAttribute('data-via', 'click');
          return;
        }
        if (drop.classList.contains('is-open')) closeDrop(drop);
        else openDrop(drop);
        drop.setAttribute('data-via', 'click');
        return;
      }
      if (e.target.closest && (e.target.closest('.nav-menu a') || e.target.closest('.nav-menu [data-theme-set]'))) closeDrops(el);
    });
    el.addEventListener('keydown', function (e) {
      var drop = dropOf(e.target, el);
      if (!drop) return;
      var items = menuItems(drop);
      var btn = drop.querySelector('.nav-caret');
      var open = drop.classList.contains('is-open');
      var idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!open) openDrop(drop);
        items = menuItems(drop);
        var n = idx < 0 ? 0 : Math.min(items.length - 1, idx + 1);
        if (items[n]) items[n].focus();
        drop.setAttribute('data-via', 'key');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) { openDrop(drop); items = menuItems(drop); if (items.length) items[items.length - 1].focus(); return; }
        if (idx <= 0) { if (btn) btn.focus(); }
        else if (items[idx - 1]) items[idx - 1].focus();
      } else if (e.key === 'Home') {
        if (!open) return;
        e.preventDefault();
        if (items[0]) items[0].focus();
      } else if (e.key === 'End') {
        if (!open) return;
        e.preventDefault();
        if (items.length) items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        if (!open) return;
        e.preventDefault();
        e.stopPropagation();
        closeDrop(drop);
        if (btn) btn.focus();
      } else if ((e.key === 'Enter' || e.key === ' ') && btn && e.target === btn) {
        /* 按钮的点击由浏览器触发，避免这里再切一次 */
      }
    });
    if (!bindNav.doc) {
      bindNav.doc = true;
      document.addEventListener('click', function (ev) {
        if (ev.target.closest && ev.target.closest('.nav-drop')) return;
        closeDrops(document);
      });
    }
  }
  function mineDropHtml(n, loc, dot) {
    var on = loc.group && loc.group.id === n.id;
    var menuId = 'nav-menu-' + n.id;
    var tint = n.tint ? ' tint-' + n.tint : '';
    return '<div class="nav-drop nav-mine' + (on ? ' is-active' : '') + '" data-group="' + n.id + '">' +
      '<button type="button" class="nav-caret nav-mine-btn" aria-expanded="false" aria-haspopup="true" aria-controls="' + menuId + '" aria-label="' + esc(n.label) + '"' + (on ? ' aria-current="page"' : '') + '>' +
        I(n.icon) + (dot ? '<span class="red-dot nav-dot" aria-label="有新更新"></span>' : '') +
      '</button>' +
      '<div class="nav-menu" id="' + menuId + '" role="menu" hidden>' + (n.children || []).map(function (c) {
        var cur = loc.page && loc.page.id === c.id;
        return '<a role="menuitem" href="' + c.hash + '"' + (cur ? ' class="active" aria-current="page"' : '') + '><span class="nav-ico' + tint + '">' + I(c.icon) + '</span><span class="nav-item-text"><b>' + esc(c.label) + '</b><small>' + esc(c.desc || '') + '</small></span></a>';
      }).join('') + '</div></div>';
  }
  function renderTopNav() {
    var el = document.getElementById('site-nav');
    if (!el) return;
    el.setAttribute('data-tour', 'nav');
    var publicPage = !!document.body.dataset.page;
    var prefix = publicPage ? document.body.dataset.root : '';
    var loc = publicPage ? {} : hereLoc();
    var dot = unseenCount();
    var mine = SITE_NAV.filter(function (n) { return n.slot === 'end'; })[0];
    var sections = el.querySelector('.camp-sections');
    el.innerHTML = '<div class="site-nav-inner">' +
      '<a class="brand" href="#home" aria-label="' + SITE_NAME + ' 首页"><img src="' + prefix + 'assets/icon-192.png" alt="" width="34" height="34" /><span>' + SITE_NAME + '</span></a>' +
      '<button type="button" class="nav-search" data-open-search aria-label="全站搜索（快捷键 / 或 Ctrl+K）" title="搜索（/ 或 Ctrl+K）">' + I('search') + '<span>搜索</span><kbd>/</kbd></button>' +
      themeSwitcherHtml() +
      (mine ? mineDropHtml(mine, loc, dot) : '') +
      '<span id="offline-pill" class="offline-pill" role="status">离线模式：AI / 发布 / 数据拉取暂不可用</span></div>';
    // Enhance the same primary links that are available before JavaScript loads.
    if (sections) {
      sections.querySelectorAll('a[data-section]').forEach(function (link) {
        link.classList.add('nav-top');
        link.classList.toggle('active', link.hasAttribute('aria-current'));
        link.dataset.nav = link.dataset.section;
      });
      el.querySelector('.brand').after(sections);
    }
    if (publicPage) {
      const app = new URL(prefix + 'app.html', location.href);
      const site = new URLSearchParams(location.search).get('site');
      if (site !== null) app.searchParams.set('site', site);
      for (const a of el.querySelectorAll('a[href^="#"]')) a.href = app.href + a.getAttribute('href');
      const search = el.querySelector('[data-open-search]');
      app.searchParams.set('search', 'open');
      search.onclick = () => location.assign(app.href + '#home');
      document.addEventListener('keydown', e => {
        if (e.defaultPrevented || e.target.closest?.('input,textarea,select,[contenteditable=true]')) return;
        if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); search.click(); }
      }, { once: false });
    }
    bindNav(el);
    if (global.QuestTheme && QuestTheme.bind) QuestTheme.bind(el);
    if (global.QuestShell && QuestShell.syncNavH) QuestShell.syncNavH();
  }
  var THEME_CHOICES = [
    { id: 'ink', name: '水墨纸', short: '水墨' },
    { id: 'ocean', name: '海岸青', short: '海岸' },
    { id: 'pixel', name: '像素暖沙', short: '像素' }
  ];
  function themeChipHtml(t, menu) {
    var role = menu ? ' role="menuitemradio" aria-checked="false"' : ' aria-pressed="false"';
    return '<button type="button" class="theme-chip" data-theme-set="' + t.id + '"' + role +
      ' aria-label="' + esc(t.name) + '" title="' + esc(t.name) + '">' +
      '<span class="theme-swatch theme-swatch-' + t.id + '" aria-hidden="true"></span>' +
      '<span class="theme-name">' + esc(t.name) + '</span></button>';
  }
  function themeSwitcherHtml() {
    return '<div id="theme-switcher" class="nav-drop nav-theme" data-group="theme">' +
      '<button type="button" class="nav-caret nav-theme-btn" aria-expanded="false" aria-haspopup="true" aria-controls="nav-menu-theme" aria-label="换风格" title="换风格">主题</button>' +
      '<div class="nav-menu theme-popover" id="nav-menu-theme" role="menu" hidden>' +
      THEME_CHOICES.map(function (t) { return themeChipHtml(t, true); }).join('') +
      '</div></div>';
  }
  /** 区块头带：页面名（不是分组名）+ 面包屑 首页 / 分组 / 页面 */
  function renderSectionHead(route, extraCrumb) {
    var el = document.getElementById('section-head');
    if (!el) return;
    if (!route || route.section === 'home') { el.hidden = true; el.innerHTML = ''; return; }
    var loc = locate(route.hash);
    var page = loc.page;
    if (!page) { el.hidden = true; el.innerHTML = ''; return; }
    if (global.QuestProjectTools?.active(route.hash)) {
      page = { ...page, label: QuestProjectTools.title(route.view), desc: '项目内的记录只保存在当前浏览器。' };
    }
    el.hidden = false;
    var group = loc.group;
    var docExtra = route.view === 'doc' ? extraCrumb : '';
    var bits = ['<a href="#home">首页</a>'];
    function sep() { return '<span aria-hidden="true">/</span>'; }
    function cur(text) { return '<span aria-current="page">' + esc(text) + '</span>'; }
    function link(href, text) { return '<a href="' + href + '">' + esc(text) + '</a>'; }
    if (route.section === 'dev') {
      if (docExtra) bits.push(sep(), link('#dev', DEV_SECTION.label), sep(), cur(docExtra));
      else bits.push(sep(), cur(DEV_SECTION.label));
    } else if (group && group.children) {
      var parent = document.querySelector('#site-nav [data-section][aria-current]');
      if (parent && parent.getAttribute('href') !== page.hash) {
        bits.push(sep(), link(parent.getAttribute('href'), parent.textContent));
      } else if (!parent && group.id === 'mine' && page.hash !== '#me') {
        bits.push(sep(), link('#me', '我的'));
      }
      if (docExtra) bits.push(sep(), link(page.hash, page.label), sep(), cur(docExtra));
      else bits.push(sep(), cur(page.label));
    } else if (docExtra) {
      bits.push(sep(), link(page.hash, page.label), sep(), cur(docExtra));
    } else {
      bits.push(sep(), cur(page.label));
    }
    var tint = (group && group.tint) || 'neutral';
    el.innerHTML = '<div class="sh-inner"><nav class="crumbs" aria-label="面包屑">' + bits.join('') + '</nav>' +
      '<div class="sh-row"><span class="sh-ico tint-' + tint + '">' + I(page.icon) + '</span><div><h1 class="sh-title">' + esc(page.label) + '</h1>' +
      '<p class="sh-desc">' + esc(page.desc || '') + '</p></div></div></div>';
  }

  function version() {
    var log = global.QUEST_CHANGELOG || [], top = log[0];
    return top ? { v: 'v1.' + top.id, date: top.date } : { v: 'v1', date: '' };
  }
  function extAttr(href) { return /^https?:/.test(href) ? ' target="_blank" rel="noopener"' : ''; }
  function footA(href, label, extra) {
    return '<a href="' + href + '"' + (extra || '') + extAttr(href) + '>' + esc(label) + '</a>';
  }
  function subsOf(page) {
    if (page.id === 'war-rank') return [{ href: '#war-rank-xianyu', label: '闲鱼零成本方案' }, { href: '#war-rank-ai-life', label: 'AI生活起号选题' }];
    if (page.id === 'war-rank-agent' || page.id === 'war-rank-ai-wool' || page.id === 'war-rank-opc' || page.id === 'war-tools') return [];
    if (page.id === 'war') return STATIONS.filter(function (s) { return s.hash !== page.hash; }).map(function (s) { return { href: s.hash, label: s.name }; });
    if (page.id === 'lib') return LIB_CATS.map(function (c) { return { href: '#lib-' + c.id, label: c.label }; });
    if (page.id === 'pm') return [{ href: '#pm-cn', label: '国内' }, { href: '#pm-global', label: '海外' }];
    if (page.id === 'guides') return GUIDES.map(function (g) { return { href: g.href || ('#guide-' + g.id), label: g.title }; });
    return [];
  }
  function sitemapGroups() {
    var seen = {};
    function fresh(links) {
      var out = [];
      links.forEach(function (l) {
        if (!l || !l.href || seen[l.href]) return;
        seen[l.href] = 1;
        var kids = (l.children || []).filter(function (c) {
          if (!c || !c.href || seen[c.href]) return false;
          seen[c.href] = 1;
          return true;
        });
        out.push({ href: l.href, label: l.label, children: kids });
      });
      return out;
    }
    var groups = [];
    groups.push({ title: '入门指引', links: fresh([
      { href: '#home', label: '首页' },
      { href: START_PAGE.hash, label: '新手引导 · 练站路线与选题练习' },
      { href: 'overview.html', label: '练站教程' },
      { href: 'toolbox/index.html', label: '建站工具中心', children: [
        { href: 'toolbox/keyword-score/index.html', label: '关键词研究与对比' },
        { href: 'toolbox/seo-preview/index.html', label: 'SEO 标题与描述预览' }
      ] },
      { href: 'toolbox/launch-checklist/index.html', label: '上线清单' },
      { href: 'cases/index.html', label: '自查案例集', children: [
        { href: 'cases/discount-seo/index.html', label: 'SEO 标题与描述改写案例' },
        { href: 'cases/stacked-discount-launch/index.html', label: '折扣计算器自查案例' }
      ] },
      { href: 'services/site-launch-review/index.html', label: '人工上线诊断与报告样例' },
    ]) });
    SITE_NAV.forEach(function (g) {
      if (!g.children) return;
      var pages = g.children;
      var projectRecords = ['me-analytics', 'work-review'];
      if (g.id === 'do') pages = pages.concat(navById('earn').children.filter(function (p) { return projectRecords.includes(p.id); }));
      if (g.id === 'earn') pages = pages.filter(function (p) { return !projectRecords.includes(p.id); });
      const nested = {
        path: [{href:'#path-quests',label:'章节任务'},{href:'#war',label:'按天练习',children:subsOf(navById('war'))}],
        work: [{href:'#me-sites',label:'编辑站点台账'}]
      };
      pages = pages.filter(p => !['path-quests','war','me-sites','me-accounts','me-ai'].includes(p.id));
      groups.push({ archive:g.id === 'earn', title: ({ learn: '教程与参考', do: '项目与旧版工具', earn: '历史选题与渠道', mine: '个人设置' })[g.id], links: fresh(pages.map(function (c) {
        return { href: c.hash, label: c.label, children: nested[c.id] || subsOf(c) };
      })) });
    });
    groups.push({ title: '历史与维护', archive:true, links: fresh([
      { href: '#dev', label: '开发者文档与测试记录' },
      { href: 'daily.json', label: '历史数据 daily.json' },
      { href: WEEKLY_PAGE.hash, label: WEEKLY_PAGE.label },
      { href: 'https://github.com/yuanqingsong2024/gefei-quest', label: 'GitHub 仓库' },
    ]) });
    return groups;
  }
  function renderFooter() {
    var el = document.getElementById('site-footer');
    if (!el) return;
    var V = version();
    el.innerHTML = '<div class="foot-inner">' +
      '<div class="foot-about"><div class="foot-brand"><img src="assets/icon-192.png" alt="" width="44" height="44" /><div><b>' + SITE_NAME + '</b><span>出海建站 · SEO · 练习营</span></div></div>' +
      '<p class="foot-desc"><b>关于本站</b>：用免费清单、建站教程和实测案例，发布你的第一个英文工具站。非官方学习项目。不承诺收益。进度只保存在你的浏览器里。</p></div>' +
      '<div class="foot-cols">' +
      '<div><h4>使用帮助</h4>' + footA('#start', '新手引导与练习') +
      '<button type="button" id="foot-tour" data-tour="replay">重播新手导览</button></div>' +
      '<div><h4>关于项目</h4>' + footA('#sitemap', '资料与旧版工具') + footA('#changelog', '更新日志') + '</div>' +
      '</div><p class="foot-note">© 2026 ' + SITE_NAME + ' · 不承诺收益 · 数据以官方为准 · <span class="foot-ver"><span class="pill">' + V.v + '</span></span> <button type="button" class="btn btn-sm" data-pwa-install hidden>安装到桌面</button><span class="pwa-ios-hint" hidden>Safari 分享 → 添加到主屏幕</span></p></div>';
  }
  function isReadingHref(href) {
    return /^#(?:geo-seo|sitemap|lib(?:-[\w-]+)?|guides|guide-[\w-]+|path-quests)$/.test(href);
  }
  function taskHref(href, task) {
    return task && isReadingHref(href) ? href + '?task=' + encodeURIComponent(task.id) : href;
  }
  function renderSitemap(root, task) {
    if (!root) return;
    var groups = sitemapGroups();
    function li(l) {
      return '<li><a href="' + esc(taskHref(l.href, task)) + '"' + extAttr(l.href) + '>' + esc(l.label) + '</a>' +
        (l.children && l.children.length ? '<details><summary>' + esc(l.label) + '子目录（' + l.children.length + '）</summary><ul>' + l.children.map(li).join('') + '</ul></details>' : '') + '</li>';
    }
    var F = global.QuestListFinder;
    var all = [];
    function index(links, path) {
      links.forEach(function (l) {
        all.push({ link: l, path: path });
        if (l.children) index(l.children, path.concat(l.label));
      });
    }
    groups.forEach(function (g) { index(g.links, [g.title]); });
    function draw() {
      var hits = all.filter(function (row) { return F.matches({ title: row.link.label }, 'directory', row.path); });
      var html = F.html('directory', '目录入口', hits.length, all.length, false, 'directory-count');
      if (F.active('directory')) {
        html += hits.length ? '<ul class="directory-matches">' + hits.map(function (row) {
          return '<li><a href="' + esc(taskHref(row.link.href, task)) + '"' + extAttr(row.link.href) + '>' + esc(row.link.label) +
            '</a> <small>' + esc(row.path.join(' / ')) + '</small></li>';
        }).join('') + '</ul>' : '<p>未找到入口。试试“选词”“手册”或“复盘”。</p>';
      } else {
        html += '<div class="sitemap-grid">' + groups.map(function (g) {
          const links = '<ul>' + g.links.map(li).join('') + '</ul>';
          return g.archive ? '<section><details><summary>' + esc(g.title) + '</summary>' + links + '</details></section>'
            : '<section><h2>' + esc(g.title) + '</h2>' + links + '</section>';
        }).join('') + '</div>';
      }
      root.innerHTML = '<div class="sitemap-page"><p class="sitemap-lead">按名称查找，也能搜到折叠的历史资料。</p>' + html + '</div>';
      F.bind(root, 'directory', draw);
    }
    draw();
  }

  function titleFor(route, extra) {
    if (!route || route.section === 'home') { document.title = SITE_NAME; return; }
    var loc = locate(route.hash);
    var page = loc.page;
    if (!page) { document.title = SITE_NAME; return; }
    document.title = (route.view === 'doc' && extra ? page.label + ' · ' + extra : page.label) + ' · ' + SITE_NAME;
  }

  /** 按 hash 取 SITE_NAV 页面图标名（子页面优先于分组）。找不到返回空串。 */
  function iconName(raw) {
    var loc = locate(raw);
    return (loc.page && loc.page.icon) || '';
  }
  function iconFor(raw) { return I(iconName(raw) || 'compass'); }

  global.QuestNav = {
    SITE_NAME: SITE_NAME, SITE_NAV: SITE_NAV, START_PAGE: START_PAGE, SITEMAP: SITEMAP, DEV_SECTION: DEV_SECTION, PATH_TABS: PATH_TABS, WAR_TABS: WAR_TABS, EARN_TABS: EARN_TABS, ME_TABS: ME_TABS, STATIONS: STATIONS,
    LIB_CATS: LIB_CATS, GUIDES: GUIDES, GUIDE_GROUPS: GUIDE_GROUPS, DEV_DOCS: DEV_DOCS, ALIASES: ALIASES,
    parse: parse, canonical: canonical, fixHref: fixHref, fixLinks: fixLinks, navById: navById, guideById: guideById,
    locate: locate, pagesOwning: pagesOwning, pageOwns: pageOwns, mainFlow: mainFlow, nextInGroup: nextInGroup,
    isDevId: isDevId, renderTopNav: renderTopNav, renderSectionHead: renderSectionHead, renderFooter: renderFooter,
    isReadingHref: isReadingHref, taskHref: taskHref, renderSitemap: renderSitemap, titleFor: titleFor, icon: I, iconName: iconName, iconFor: iconFor, esc: esc, version: version,
  };
})(typeof window !== 'undefined' ? window : globalThis);
