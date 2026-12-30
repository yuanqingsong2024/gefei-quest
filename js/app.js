/**
 * 出海小站练站营 · 应用入口（Phase 8：统一壳 + 路由，名称见 js/nav.js SITE_NAV）
 */
(function () {
  let state = null;
  let route = { section: 'home', view: 'home', hash: 'home' };
  let currentChapter = 'ch-prologue';
  const N = window.QuestNav;
  const I = N.icon;
  const $ = (sel) => document.querySelector(sel);
  const PANELS = ['home', 'path', 'war', 'lib', 'guides', 'geo-seo', 'weekly', 'me', 'start', 'sitemap'];

  // 旧资料继续随离线包缓存，进入相应页面或搜索时再解析。
  const resources = {guides:'QUEST_GUIDES_MD', rank:'QUEST_RANK', collection:'QUEST_COLLECTIONS'};
  const loading = new Map();
  function loadResource(name) {
    if (window[resources[name]]) return Promise.resolve();
    if (!loading.has(name)) {
      const script = document.createElement('script');
      script.src = 'js/' + name + '-data.js';
      const ready = new Promise((resolve, reject) => {
        script.onload = () => window[resources[name]] ? resolve() : reject();
        script.onerror = reject;
      }).finally(() => loading.delete(name));
      loading.set(name, ready);
      document.head.append(script);
    }
    return loading.get(name);
  }
  window.QuestArchive = {
    forSearch: () => Promise.allSettled(Object.keys(resources).map(loadResource))
  };

  function persist() {
    state = QuestSave.saveSave(state);
  }

  function exportSave() {
    state = { ...state, lastBackupAt: new Date().toISOString() };
    persist();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gefei-quest-save-v1.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    window.__lastDownload = { name: 'gefei-quest-save-v1.json', blob };
    document.querySelectorAll('#backup-reminder').forEach((el) => el.remove());
    if (window.QuestModal) QuestModal.showToast('存档已导出');
  }

  const recoveryKey = QuestSave.SAVE_KEY + ':before-import';
  function importSave(obj, restore = false) {
    const sites = obj?.sites?.items;
    const records = value => Array.isArray(value) && value.every(row => row && typeof row === 'object' && !Array.isArray(row));
    const validSites = obj?.sites === undefined || (records(sites) && sites.every(site =>
      typeof site.id === 'string' && /^[a-z0-9_-]+$/i.test(site.id) && typeof site.name === 'string' &&
      (!site.pageDraft || ['domain','intro','template','email','keyword'].every(k => site.pageDraft[k] == null || typeof site.pageDraft[k] === 'string')) &&
      ['logs','weeklyNotes','distributions','candidates'].every(k => site[k] === undefined || records(site[k]))));
    const uniqueIds = !sites || (validSites && new Set(sites.map(s => s.id)).size === sites.length);
    const validRows = key => obj?.[key] === undefined || records(obj[key]);
    const collectionsOk = ['imports','publish','reviews','shares'].every(validRows);
    if (!QuestSave.isValidSave(obj) || !validSites || !uniqueIds || !collectionsOk) {
      QuestModal.showToast('存档格式无效，当前进度未修改'); return;
    }
    const previous = QuestSave.loadSave();
    const summary = '项目：' + previous.sites.items.length + ' → ' + (sites?.length || 0) +
      '；已完成任务：' + previous.done.length + ' → ' + obj.done.length;
    if (!window.confirm((restore ? '恢复导入前的进度？' : '替换当前进度？不会合并。') + '\n' + summary +
        '\n仅替换进度，不更改外部账号。取消将不写入任何数据。')) return;
    try {
      const def = QuestSave.getDefaultSave();
      const candidate = QuestProgress.recomputeUnlocks(QuestRank.ensure(QuestTools.ensure({
        ...def, ...obj, settings:{...def.settings,...obj.settings}, energy:{...def.energy,...obj.energy},
        onboarding:QuestSave.mergeOnboarding(obj.onboarding), hints:QuestSave.mergeHints(obj.hints)
      })));
      if (!restore) localStorage.setItem(recoveryKey, localStorage.getItem(QuestSave.SAVE_KEY) || JSON.stringify(previous));
      state = QuestSave.saveSave(candidate);
    } catch (_) {
      QuestModal.showToast('导入未完成：请检查备份格式或本机空间，原进度未替换'); return;
    }
    currentChapter = QuestProgress.getActiveChapterId(state);
    renderAll({remember:false});
    QuestModal.showToast(restore ? '已恢复导入前的进度' : '已导入，可在备份设置中恢复上次导入前的进度');
  }
  function restoreImport() {
    try { const raw = localStorage.getItem(recoveryKey);
      if (raw) importSave(JSON.parse(raw), true);
      else QuestModal.showToast('本机还没有导入前的副本');
    } catch (_) { QuestModal.showToast('无法读取恢复副本'); }
  }

  function openImport() {
    const existing = document.getElementById('set-import-file');
    if (existing) { existing.click(); return; }
    let input = document.getElementById('quest-backup-import-file');
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.id = 'quest-backup-import-file';
      input.accept = 'application/json,.json';
      input.hidden = true;
      document.body.appendChild(input);
      input.addEventListener('change', () => {
        const f = input.files && input.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          try { importSave(JSON.parse(String(reader.result || ''))); }
          catch (e) { if (window.QuestModal) QuestModal.showToast('导入失败：不是合法 JSON'); }
          input.value = '';
        };
        reader.readAsText(f);
      });
    }
    input.click();
  }

  function snoozeBackup() {
    state = { ...state, backupSnoozeUntil: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString() };
    persist();
    document.querySelectorAll('#backup-reminder').forEach((el) => el.remove());
  }

  function backupBar() {
    // #work 和 #me 各自渲染时会留下同 id 的条。先清掉隐藏面板里的旧条，保证全页只有一个。
    document.querySelectorAll('#backup-reminder').forEach((el) => el.remove());
    return window.QuestPWA ? QuestPWA.backupHtml(state) : '';
  }
  function go(hash) {
    if (location.hash === hash) { onHash(); renderAll(); return; }
    location.hash = hash;
  }

  function applyMotionClass() {
    document.documentElement.classList.toggle('reduce-motion', !!(state.settings && state.settings.reduceMotion));
  }

  function statsHtml() {
    const prog = QuestProgress.xpProgress(state.xp || 0);
    const activeCh = QuestData.getChapter(QuestProgress.getActiveChapterId(state));
    const achTotal = QuestData.ACHIEVEMENTS.length;
    const achHave = (state.achievements || []).length;
    let energy = '';
    if (state.settings && state.settings.energyEnabled) {
      state = QuestProgress.ensureEnergy(state);
      energy = `<div class="stat"><span class="card-ico">${I('fire')}</span><b>${state.energy.left}/5</b><small>今日体力</small></div>`;
    }
    return `
      <div class="me-level glass">
        <div class="me-lv"><span class="card-ico card-ico-lg">${I('compass')}</span><div><b>Lv.${prog.level} · ${prog.title}</b>
        <small>XP ${state.xp || 0}${prog.maxed ? ' · 已满级' : ` · 距下一级 ${prog.need - prog.into}`}</small></div></div>
        <div class="bar bar-xp" role="progressbar" aria-valuenow="${prog.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${prog.pct}%"></i></div>
      </div>
      <div class="stat-grid">
        <div class="stat"><span class="card-ico">${I('map')}</span><b>${activeCh ? activeCh.name : '—'}</b><small>当前章节</small></div>
        <div class="stat"><span class="card-ico">${I('list')}</span><b>${(state.done || []).length}</b><small>已完成任务</small></div>
        <div class="stat" title="一旦获得不随取消勾选消失"><span class="card-ico">${I('fire')}</span><b>${state.streak || 0} 天</b><small>连击</small></div>
        <div class="stat" title="一旦获得不随取消勾选消失"><span class="card-ico">${I('trophy')}</span><b>${achHave}/${achTotal}</b><small>成就</small></div>
        ${energy}
      </div>`;
  }

  function showNewlyAchievements(newly) {
    if (!newly || !newly.length) return;
    newly.forEach((id) => {
      const a = QuestData.ACHIEVEMENTS.find((x) => x.id === id);
      if (a) {
        QuestModal.showToast(`成就解锁：${a.name}`);
        QuestSfx.play('ach', state.settings.muted);
      }
    });
  }

  function subTabs(items, activeId) {
    return `<nav class="sub-tabs" aria-label="子页面">${items
      .map((t) => `<a href="${t.hash}" class="sub-tab${t.id === activeId ? ' active' : ''}"${t.id === activeId ? ' aria-current="page"' : ''}>${I(t.icon)}<span>${t.label}</span></a>`)
      .join('')}</nav>`;
  }
  function groupTabs(forRoute) {
    if (!N.locate) return '';
    const loc = N.locate((forRoute || route).hash);
    if (!loc.group || !loc.group.children || !loc.page) return '';
    const contextual = ['me-accounts','me-ai'];
    const items = loc.group.children.filter(c => !contextual.includes(c.id) || c.id === loc.page.id).map((c) => ({ id: c.id, label: c.label, icon: c.icon, hash: c.hash }));
    return subTabs(items, loc.page.id);
  }
  function ensureGroupTabs(root) {
    if (!root || root.querySelector(':scope > nav.sub-tabs')) return;
    const html = groupTabs(route);
    if (html) root.insertAdjacentHTML('afterbegin', html);
  }

  function chapterChips() {
    return `<div class="chip-row" role="tablist" aria-label="章节">${QuestData.CHAPTERS.map((ch) => {
      const st = QuestProgress.chapterStatus(ch.id, state);
      return `<button type="button" class="chip${ch.id === currentChapter ? ' active' : ''}${st === 'locked' ? ' is-locked' : ''}" data-ch="${ch.id}" role="tab" aria-selected="${ch.id === currentChapter}">${I(st === 'locked' ? 'lock' : ch.icon)}<span>${ch.name}</span></button>`;
    }).join('')}</div>`;
  }

  function renderShell(extraCrumb) {
    N.renderTopNav(route.section === 'dev' ? '' : route.section);
    N.renderSectionHead(route, extraCrumb);
    N.renderFooter();
    N.titleFor(route, extraCrumb);
    document.body.classList.toggle('is-home', route.section === 'home');
    if (window.QuestWorkspaceUI) QuestWorkspaceUI.render(route, state);
    const panel = route.section === 'dev' ? 'guides' : route.section;
    PANELS.forEach((id) => {
      const el = document.getElementById('panel-' + id);
      if (el) el.hidden = id !== panel;
    });
    if (window.QuestShell) {
      if (renderShell._last !== route.hash) QuestShell.fade('panel-' + panel);
      renderShell._last = route.hash;
    }
    if (window.QuestPWA) QuestPWA.sync();
  }

  function renderAll({ remember = true } = {}) {
    applyMotionClass();
    let crumb = '';
    const sec = route.section;
    const siteId = new URLSearchParams(location.search).get('site');
    const scopedTool = siteId !== null && QuestProjectTools.isRoute(route.hash);
    const needed = route.view === 'rank' ? [route.param ? 'collection' : 'rank']
      : route.view === 'share' && !scopedTool ? ['rank']
      : ['war', 'doc'].includes(route.view) ? ['guides'] : [];
    if (needed.some(name => !window[resources[name]])) {
      const pending = route;
      const panel = $('#panel-' + (sec === 'dev' ? 'guides' : sec));
      panel.innerHTML = '<p role="status">正在读取资料…</p>';
      renderShell();
      Promise.all(needed.map(loadResource)).then(() => {
        if (pending === route) renderAll({remember});
      }, () => {
        if (pending !== route) return;
        panel.innerHTML = '<p role="alert">资料暂时无法加载，请检查网络或离线缓存。</p><button class="btn" type="button">重试</button>';
        panel.querySelector('button').onclick = () => renderAll({remember});
      });
      return;
    }
    const group = N.locate(route.hash).group?.id;
    const current = scopedTool || ['work-review', 'me-analytics'].includes(route.hash) ? 'work' : route.hash === 'sitemap' ? 'discover' :
      ({ home: 'home', learn: 'learn', do: 'work', earn: 'discover' }[group] || '');
    const homeStep = sec === 'home' ? QuestHome.nextStep(state, siteId) : null;
    const project = homeStep ? homeStep.site?.id ?? siteId : (scopedTool || route.hash === 'work' ? siteId : null);
    document.querySelectorAll('.camp-sections [data-section], .camp-mobile [data-section]').forEach(link => {
      if (link.dataset.section === 'learn') link.href = 'overview.html' + (project !== null ? '?site=' + encodeURIComponent(project) : '');
      if (link.dataset.section === 'check') {
        link.href = 'toolbox/launch-checklist/index.html' + (project !== null ? '?site=' + encodeURIComponent(project) : '');
      }
      if (link.dataset.section === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    if (sec === 'home') {
      QuestHome.renderHome($('#panel-home'), state, homeStep);
    } else if (sec === 'start') {
      const start = $('#panel-start');
      QuestStart.render(start, state);
      const practice = document.createElement('div');
      start.append(practice);
      QuestHome.renderPractice(practice, state);
      start.querySelectorAll('[data-today-ch]').forEach((a) => a.addEventListener('click', () => { currentChapter = a.getAttribute('data-today-ch'); }));
    } else if (scopedTool) {
      const root = $('#panel-' + sec);
      const site = state.sites.items.find(s => s.id === siteId);
      crumb = QuestProjectTools.title(route.view);
      QuestProjectTools.render(root, route.view, site, function updateSite(change) {
        const fresh = QuestSave.loadSave();
        const target = fresh.sites.items.find(s => s.id === siteId);
        if (target && change(target) === false) return null;
        state = QuestRank.ensure(QuestTools.ensure(fresh));
        if (target) persist();
        else if (!(route.hash === 'work-review' && root.querySelector('form')?.keepDraft?.(state))) renderAll({ remember: false });
        return target;
      });
    } else if (sec === 'path') {
      const root = $('#panel-path');
      const quests = route.view === 'quests';
      const task = route.task && QuestData.getQuest(route.task);
      if (quests && task && QuestProgress.chapterStatus(task.chapterId, state) !== 'locked') currentChapter = task.chapterId;
      if (QuestProgress.chapterStatus(currentChapter, state) === 'locked') currentChapter = QuestProgress.getActiveChapterId(state);
      crumb = quests ? '任务清单' : '';
      root.innerHTML = groupTabs(route) +
        (quests ? chapterChips() : '') + `<p class="hint path-tools">动手工具：<a href="#war-keywords">${N.iconFor('#war-keywords')}选词练习板</a> · <a href="#war-kit">${N.iconFor('#war-kit')}站一实操助手</a> · <a href="#me-sites">${N.iconFor('#me-sites')}我的站点台账</a></p>` + '<div id="path-body"></div>';
      if (quests) {
        root.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => {
          const id = b.getAttribute('data-ch');
          if (QuestProgress.chapterStatus(id, state) === 'locked') { QuestModal.showToast('该章节尚未解锁：先完成上一章'); return; }
          currentChapter = id;
          if (route.task) go('#path-quests'); else renderAll();
        }));
        QuestBoard.renderBoard(state, currentChapter, $('#path-body'), (msg) => {
          if (msg.type === 'toggle') handleToggle(msg.questId, msg.checked, msg.el);
        });
        if (task && task.chapterId === currentChapter && route.focusTask) {
          route.focusTask = false;
          const box = root.querySelector('[data-quest="' + task.id + '"]');
          if (box) requestAnimationFrame(() => {
            if (!box.isConnected || root.hidden) return;
            const card = box.closest('.quest-card');
            QuestCompact.apply(root);
            QuestCompact.reveal(card);
            const details = card.querySelector('details');
            details.open = true;
            details.querySelector('summary').focus({ preventScroll: true });
            QuestShell.scrollToEl(card, 'auto');
          });
        }
      } else {
        QuestMap.renderMap(state, $('#path-body'), (chapterId) => { currentChapter = chapterId; go('#path-quests'); });
      }
    } else if (sec === 'war' && route.view === 'rank-agent') {
      crumb = 'Agent 赚钱';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      if (window.QuestAgentMoney) QuestAgentMoney.render(state, $('#tool-body'), toolCtx());
      else $('#tool-body').innerHTML = '<div class="empty-illo"><p><b>Agent 赚钱模块未加载</b></p></div>';
    } else if (sec === 'war' && route.view === 'rank-ai-wool') {
      crumb = 'AI 羊毛';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      if (window.QuestAiWool) QuestAiWool.render(state, $('#tool-body'), toolCtx());
      else $('#tool-body').innerHTML = '<div class="empty-illo"><p><b>AI 羊毛模块未加载</b></p></div>';
    } else if (sec === 'war' && route.view === 'rank-opc') {
      crumb = 'OPC 一人公司';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      if (window.QuestOpc) QuestOpc.render(state, $('#tool-body'), toolCtx());
      else $('#tool-body').innerHTML = '<div class="empty-illo"><p><b>OPC 一人公司模块未加载</b></p></div>';
    } else if (sec === 'war' && route.view === 'tools') {
      crumb = '工具发掘';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      if (window.QuestGithubFinds) QuestGithubFinds.render(state, $('#tool-body'), toolCtx());
      else $('#tool-body').innerHTML = '<div class="empty-illo"><p><b>工具发掘模块未加载</b></p></div>';
    } else if (sec === 'war' && route.view === 'rank') {
      crumb = '每日赚钱榜';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      QuestRank.renderRank(state, $('#tool-body'), toolCtx());
    } else if (sec === 'war' && (route.view === 'work' || route.view === 'review')) {
      const wk = route.view === 'work';
      crumb = wk ? '工作台' : '每周复盘';
      const tools = groupTabs(route);
      $('#panel-war').innerHTML = wk
        ? backupBar() + '<div id="tool-body"></div><details class="wk-help"><summary>工作台说明与相关工具</summary>' + tools + '</details>'
        : tools + '<div id="tool-body"></div>';
      QuestWork[wk ? 'renderWork' : 'renderReview'](state, $('#tool-body'), toolCtx());
    } else if (sec === 'war' && route.view === 'share') {
      crumb = '内容分发';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      QuestShare.render(state, $('#tool-body'), toolCtx());
    } else if (sec === 'war' && route.view === 'publish') {
      crumb = '发布上线';
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="tool-body"></div>';
      QuestWorkbench.renderPublish(state, $('#tool-body'), toolCtx());
    } else if (sec === 'war' && (route.view === 'kit' || route.view === 'keywords')) {
      const root = $('#panel-war');
      const kit = route.view === 'kit';
      crumb = kit ? '站一实操助手' : '选词练习板';
      root.innerHTML = groupTabs(route) + '<div id="tool-body"></div>' + (kit ? '<div id="kit-plan"></div>' : '');
      QuestTools[kit ? 'renderKit' : 'renderKeywords'](state, $('#tool-body'), toolCtx());
      const body = $('#tool-body');
      const pipeline = QuestWorkbench.pipeline(state, route.view);
      body.insertAdjacentHTML('afterbegin', kit ? '<details class="kit-help"><summary>填写说明与建站步骤</summary>' + pipeline + '</details>' : pipeline);
      let refresh;
      body.addEventListener('input', () => {
        clearTimeout(refresh);
        refresh = setTimeout(() => {
          if (!body.isConnected) return;
          body.querySelector('.wb-pipe').outerHTML = QuestWorkbench.pipeline(state, route.view);
          if (kit && window.QuestHints) QuestHints.mount(route);
        }, 100);
      });
      if (kit) { const kp = $('#kit-plan'); kp.innerHTML = QuestRank.planHtml(state); QuestRank.bindPlan(state, kp, toolCtx()); }
    } else if (sec === 'war') {
      $('#panel-war').innerHTML = groupTabs(route) + '<div id="war-body"></div>';
      QuestWarRoom.setActiveStation(route.param || 1);
      const st = N.STATIONS.find((x) => x.n === (route.param || 1));
      crumb = st ? st.label : '';
      QuestWarRoom.renderWarRoom(state, $('#war-body'), {
        onToggle(questId, checked, el) { handleToggle(questId, checked, el); },
        onGotoQuest(station) {
          const map = { 1: 'ch-stage1', 2: 'ch-stage2', 3: 'ch-stage3', 4: 'ch-monetize', 5: 'ch-scale' };
          const prefer = map[station] || 'ch-stage1';
          currentChapter = (state.unlocked || []).indexOf(prefer) < 0 ? QuestProgress.getActiveChapterId(state) : prefer;
          go('#path-quests');
        },
        onStationChange(n) { go(QuestWarRoom.hashForStation(n)); },
      });
    } else if (sec === 'lib' && route.view === 'pm') {
      crumb = QuestPlatforms.titleOf(route.param);
      QuestPlatforms.render($('#panel-lib'), route.param);
      ensureGroupTabs($('#panel-lib'));
    } else if (sec === 'lib') {
      const c = N.LIB_CATS.find((x) => x.id === route.param);
      crumb = c ? c.label : '';
      QuestResources.renderLibrary($('#panel-lib'), {
        task: readingTask(),
        filter: route.param,
        onFilter(f) {
          const cc = N.LIB_CATS.find((x) => x.id === f);
          onHash();
          N.renderSectionHead(route, cc ? cc.label : '');
          N.titleFor(route, cc ? cc.label : '');
        },
      });
      if (window.QUEST_PLATFORMS && !$('#pm-banner')) $('#panel-lib').insertAdjacentHTML('afterbegin', '<a id="pm-banner" class="pm-banner" href="#pm">' + QuestIcons.svg('coin') + '<span><b>平台变现 · 国内 + 海外</b><small>' + window.QUEST_PLATFORMS.PLATFORMS.length + ' 个平台的变现方式、门槛、分成规则与来源 · 新手怎么选</small></span>' + QuestIcons.svg('arrowRight') + '</a>');
      ensureGroupTabs($('#panel-lib'));
    } else if (sec === 'guides' || sec === 'dev') {
      const root = $('#panel-guides');
      if (route.view === 'doc') {
        crumb = QuestGuides.docTitle(route.param, sec === 'dev');
        const want = route.hash, isDev = sec === 'dev', param = route.param;
        root.innerHTML = '<div class="skeleton-doc" aria-busy="true" aria-label="加载中">' + '<i class="sk sk-title"></i>' + '<i class="sk"></i><i class="sk"></i><i class="sk sk-short"></i>'.repeat(3) + '</div>';
        setTimeout(() => { if (route.hash !== want) return; QuestGuides.renderDoc(root, param, isDev); N.fixLinks(root); if (!isDev) { ensureGroupTabs(root); QuestGuides.attachTask(root, readingTask()); } }, 16);
      } else if (sec === 'dev') {
        QuestGuides.renderDev(root);
      } else {
        QuestGuides.renderGuides(root);
        QuestGuides.attachTask(root, readingTask());
        ensureGroupTabs(root);
      }
    } else if (sec === 'weekly') {
      QuestWeekly.renderShip(state, $('#panel-weekly'), (id) => {
        const res = QuestWeekly.claimWeekly(state, id);
        if (!res.ok) {
          if (res.reason === 'already') QuestModal.showToast('这张补给卡已经领取过了');
          return;
        }
        state = res.state;
        persist();
        QuestSfx.play('claim', state.settings.muted);
        QuestModal.showToast(`+${res.xp} XP · 已领取`);
        showNewlyAchievements(res.newly);
        renderAll();
      });
      ensureGroupTabs($('#panel-weekly'));
    } else if (sec === 'geo-seo') {
      const root = $('#panel-geo-seo');
      root.innerHTML = groupTabs(route) + '<div id="geo-seo-body"></div>';
      if (window.QuestGeoSeo) QuestGeoSeo.render(state, document.getElementById('geo-seo-body'));
      else document.getElementById('geo-seo-body').innerHTML = '<div class="empty-illo"><p><b>AEO / GEO / SEO 模块未加载</b><br>请确认 js/geo-seo.js 已在 app.js 之前加载。</p></div>';
    } else if (sec === 'me') {
      const root = $('#panel-me');
      if (route.view === 'accounts' || route.view === 'analytics') {
        const acc = route.view === 'accounts';
        crumb = acc ? '账号中心' : '数据分析';
        root.innerHTML = groupTabs(route) + '<div id="wb-body"></div>';
        QuestWorkbench[acc ? 'renderAccounts' : 'renderAnalytics'](state, $('#wb-body'), toolCtx());
        renderShell(crumb); N.fixLinks(document.getElementById('app')); scrollTopIfChanged(); afterRoute(remember); return;
      }
      if (route.view === 'ai') {
        crumb = 'AI 设置';
        root.innerHTML = groupTabs(route) + '<div id="ai-body"></div>';
        QuestAI.renderSettings($('#ai-body'));
        renderShell(crumb); N.fixLinks(document.getElementById('app')); scrollTopIfChanged(); afterRoute(remember); return;
      }
      if (route.view === 'stats' || route.view === 'changelog') {
        const cl = route.view === 'changelog';
        crumb = cl ? '更新日志' : '学习统计';
        root.innerHTML = groupTabs(route) + '<div id="stats-body"></div>';
        if (cl) {
          QuestStats.renderChangelog(state, $('#stats-body'));
          if ((state.lastSeenChangelog || 0) < QuestStats.latestId()) { state.lastSeenChangelog = QuestStats.latestId(); persist(); }
        } else QuestStats.renderStats(state, $('#stats-body'));
        renderShell(crumb); N.fixLinks(document.getElementById('app')); scrollTopIfChanged(); afterRoute(remember); return;
      }
      if (route.view === 'sites') {
        crumb = '我的站点台账';
        root.innerHTML = groupTabs(route) + '<div id="sites-body"></div>';
        QuestTools.renderSites(state, $('#sites-body'), toolCtx());
        $('#sites-body').insertAdjacentHTML('afterbegin', QuestWorkbench.pipeline(state, 'sites'));
        renderShell(crumb); N.fixLinks(document.getElementById('app')); scrollTopIfChanged(); afterRoute(remember); return;
      }
      root.innerHTML = backupBar() + groupTabs(route) + `<section class="block"><h2 class="block-title">${N.iconFor('#me')}概览</h2>${statsHtml()}</section>
        <section class="block" id="me-ach-wrap"><div id="me-ach"></div></section>
        <section class="block" id="me-settings-wrap"><div id="me-settings"></div></section>`;
      QuestAchievements.renderWall(state, $('#me-ach'));
      QuestSettings.renderSettings(state, $('#me-settings'), {
        onToggle(key, value) {
          state = {
            ...state,
            settings: { ...state.settings, [key]: value },
          };
          if (key === 'energyEnabled' && value) {
            state = QuestProgress.ensureEnergy(state);
          }
          persist();
          applyMotionClass();
          renderAll();
        },
        onGotoResources() {
          go('#lib');
        },
        onGotoWar(station) { go(QuestWarRoom.hashForStation(QuestWarRoom.normalizeStation(station))); },
        onExportSave() { exportSave(); },
        onImportSave(obj) { importSave(obj); },
        onRestoreImport: restoreImport,
        onReset() {
          QuestModal.confirmReset(() => {
            QuestSave.resetSave();
            state = QuestTools.ensure(QuestSave.getDefaultSave());
            // 尊重系统减少动态建议
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              state.settings.reduceMotion = true;
            }
            persist();
            currentChapter = 'ch-prologue';
            
            QuestModal.showToast('存档已重置');
            renderAll();
          });
        },
      });
    } else if (sec === 'sitemap') {
      N.renderSitemap($('#panel-sitemap'), readingTask());
    }
    renderShell(crumb);
    N.fixLinks(document.getElementById('app'));
    const sourceTask = readingTask();
    if (sourceTask && ['lib', 'geo-seo', 'sitemap'].includes(sec)) {
      const actions = document.querySelector('#workspace-route .workspace-route-actions');
      if (actions) {
        const link = document.createElement('a');
        link.className = 'workspace-action learn-return';
        link.href = N.taskHref('#path-quests', sourceTask);
        link.textContent = '返回任务：' + sourceTask.title;
        actions.prepend(link);
      }
    }
    const at = document.querySelector('.tab-panel:not([hidden]) .sub-tab.active');
    if (at && at.parentNode.scrollWidth > at.parentNode.clientWidth) at.parentNode.scrollLeft = at.getBoundingClientRect().left - at.parentNode.getBoundingClientRect().left + at.parentNode.scrollLeft - 16;
    const changed = renderAll._last !== route.hash;
    renderAll._last = route.hash;
    if (changed) {
      if (route.section !== 'home' || !route.param) {
        window.scrollTo(0, 0);
      } else {
        setTimeout(() => {
          const el = document.getElementById(route.param);
          const behavior = document.documentElement.classList.contains('reduce-motion') ? 'auto' : 'smooth';
          if (el && window.QuestShell && QuestShell.scrollToEl) QuestShell.scrollToEl(el, behavior);
          else if (el) el.scrollIntoView({ behavior: behavior, block: 'start' });
        }, 30);
      }
    }
    afterRoute(remember);
  }

  function rememberRoute() {
    var h = route && route.hash;
    if (!h || h === 'home' || h.indexOf('home-') === 0) return;
    if (state.lastRoute === h) return;
    state.lastRoute = h;
    try {
      var raw = localStorage.getItem(QuestSave.SAVE_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (!obj || obj.version !== 1 || obj.lastRoute === h) return;
      obj.lastRoute = h;
      localStorage.setItem(QuestSave.SAVE_KEY, JSON.stringify(obj));
    } catch (_) {}
  }

  function afterRoute(remember) {
    if (remember) rememberRoute();
    if (window.QuestHints) QuestHints.mount(route);
    if (window.QuestTour) QuestTour.afterRender(route);
    if (window.QuestShell && QuestShell.mountReveal) {
      requestAnimationFrame(function () {
        QuestShell.mountReveal(document.getElementById('app') || document);
      });
    }
  }

  function scrollTopIfChanged() {
    if (renderAll._last !== route.hash) { renderAll._last = route.hash; window.scrollTo(0, 0); }
  }
  function toolCtx() {
    return {
      save() { QuestSave.saveSave(state); },
      rerender() { renderAll(); },
      setLaunchCheck(item, checked) {
        const res = QuestBoard.setLaunchCheck(QuestSave.loadSave(), item, checked);
        state = res.state;
        persist();
        if (res.quest?.ok) showQuestResult(res.quest, null);
        else {
          if (res.quest) showQuestError(res.quest.reason);
          renderAll();
        }
      },
    };
  }

  function handleToggle(questId, checked, el) {
    const res = QuestBoard.toggleQuest(state, questId, checked);
    if (!res.ok) {
      // 回滚 checkbox
      if (el) el.checked = !checked;
      showQuestError(res.reason);
      return;
    }
    state = res.state;
    persist();
    showQuestResult(res, el);
  }

  function showQuestError(reason) {
    if (reason === 'no-energy') {
      QuestModal.showToast('体力不足：明日再来，或在「我的进度」关闭体力系统');
    } else if (reason === 'locked') {
      QuestModal.showToast('该章节尚未解锁');
    }
  }

  function showQuestResult(res, el) {
    if (res.xpDelta > 0) {
      QuestSfx.play('check', state.settings.muted);
      QuestBoard.floatXp(el, res.xpDelta, state.settings.reduceMotion);
    } else if (res.xpDelta < 0) {
      QuestModal.showToast(`撤回 ${Math.abs(res.xpDelta)} XP`);
    }

    showNewlyAchievements(res.newly);

    if (res.chapterCleared && res.chapter) {
      QuestSfx.play('boss', state.settings.muted);
      QuestModal.showBossVictory(res.chapter, state.settings.reduceMotion, () => {
        renderAll();
      });
      return;
    }

    renderAll();
  }

  function readingTask() {
    const task = QuestData.getQuest(route.task);
    return task && QuestProgress.chapterStatus(task.chapterId, state) !== 'locked' ? task : null;
  }

  function onHash() {
    let raw = (location.hash || '').replace(/^#/, '');
    let q = '';
    const iq = raw.indexOf('?');
    if (iq >= 0) { q = raw.slice(iq + 1); raw = raw.slice(0, iq); }
    const canon = N.canonical(raw);
    route = N.parse(canon);
    const id = new URLSearchParams(q).get('task');
    if (N.isReadingHref('#' + route.hash)) {
      const task = QuestData.getQuest(id);
      if (task && QuestProgress.chapterStatus(task.chapterId, state) !== 'locked') route.task = task.id;
    }
    route.focusTask = !!route.task && route.hash === 'path-quests';
    const hash = '#' + canon + (route.task ? '?task=' + encodeURIComponent(route.task) : '');
    if (canon !== raw || (q && hash !== location.hash)) {
      try { history.replaceState(null, '', hash); } catch (_) {}
    }
    route.tour = /(^|&)tour(=|&|$)/.test(q);
  }

  function init() {
    let hadSave = false;
    try { hadSave = !!localStorage.getItem(QuestSave.SAVE_KEY); } catch (_) {}
    state = QuestRank.ensure(QuestTools.ensure(QuestSave.loadSave()));
    if (!hadSave && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      state.settings.reduceMotion = true;
    }
    state = QuestProgress.recomputeUnlocks(state);
    currentChapter = QuestProgress.getActiveChapterId(state);
    window.QuestApp = {
      update(fn) {
        const next = fn(state);
        if (next && typeof next === 'object') state = next;
        persist();
        return state;
      },
      get() { return state; },
    };
    // 在公开清单或另一个工作台切换后同步本标签的存档。
    window.addEventListener('storage', event => {
      if (event.storageArea !== localStorage || (event.key !== QuestSave.SAVE_KEY && event.key !== null)) return;
      state = QuestProgress.recomputeUnlocks(QuestRank.ensure(QuestTools.ensure(QuestSave.loadSave())));
      const review = document.querySelector('.tab-panel:not([hidden]) #project-step form');
      if (route.hash === 'work-review' && review?.keepDraft?.(state)) return;
      // 被动同步不回写 lastRoute，否则不同路由的两个标签会不断触发彼此。
      renderAll({ remember: false });
    });
    onHash();
    window.addEventListener('hashchange', () => {
      if ($('#modal-root .pm-detail-card')) QuestPlatforms.closeDetail();
      onHash();
      renderAll();
    });
    QuestModal.ensureRoots();
    if (window.QuestPWA) QuestPWA.bind({ exportSave: exportSave, openImport: openImport, snooze: snoozeBackup });
    renderAll();
    const fallback = $('#app-fallback');
    if (fallback) fallback.remove();
    const url = new URL(location.href);
    if (url.searchParams.get('search') === 'open') {
      url.searchParams.delete('search');
      history.replaceState(history.state, '', url.href);
      QuestShell.openSearch();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
