/** 资源库 · 分类筛选 + 关键词搜索 */
(function (global) {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function channelLink(c) {
    if (!c.url) return '';
    if (/^https?:/i.test(c.url) && global.QuestSources) {
      var s = QuestSources.fromLegacy(c.url, '');
      s.title = '查看详情';
      return QuestSources.render([s], { compact: true });
    }
    var ext = /^https?:/i.test(c.url) || /^\.\//.test(c.url);
    return `<a class="card-link" href="${esc(c.url)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>查看详情 →</a>`;
  }
  function peerLink(p) {
    if (!p.url) return '';
    if (/^https?:/i.test(p.url) && global.QuestSources) {
      var s = QuestSources.fromLegacy(p.url, '');
      s.title = p.name || '原文';
      return QuestSources.render([s], { compact: true });
    }
    return `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">打开原文 ↗</a>`;
  }
  function renderChannelCard(c) {
    const hay = [c.name, c.blurb, c.how, c.caveat, c.id, c.url].join(' ').toLowerCase();
    return `
      <article class="peer-card channel-card" data-cat="${esc(c.cat)}" data-hay="${esc(hay)}">
        <h4>${esc(c.name)}</h4>
        <p class="peer-line">${esc(c.blurb)}</p>
        <p class="peer-steal"><span class="tag">怎么试</span> ${esc(c.how)}</p>
        <p class="peer-caveat">注意：${esc(c.caveat)}</p>
        ${channelLink(c)}
      </article>`;
  }

  function renderPeerCard(p) {
    const hay = [p.name, p.oneLiner, p.steal, p.caveat, p.url].join(' ').toLowerCase();
    return `
      <article class="peer-card" data-hay="${esc(hay)}">
        <h4>${esc(p.name)}</h4>
        <p class="peer-line">${esc(p.oneLiner)}</p>
        <p class="peer-steal"><span class="tag">可偷</span> ${esc(p.steal)}</p>
        <p class="peer-caveat">注意：${esc(p.caveat)}</p>
        ${peerLink(p)}
      </article>`;
  }

  /**
   * @param {HTMLElement} root
   * @param {{ embedded?: boolean }} opts
   */
  function renderLibrary(root, opts) {
    if (!root) return;
    const cats = global.QuestData.TRY_CHANNEL_CATEGORIES || [];
    const channels = global.QuestData.TRY_CHANNELS || [];
    const peers = global.QuestData.PEER_METHODS || [];

    const NV = global.QuestNav;
    const ico = (id) => {
      const c = NV ? NV.LIB_CATS.find((x) => x.id === id) : null;
      return NV ? NV.icon(c ? c.icon : 'toolbox') : '';
    };
    const filterChips = [
      { id: 'all', label: '全部' },
      ...cats.map((c) => ({ id: c.id, label: c.name })),
      { id: 'peers', label: '同路人方法' },
    ];

    root.innerHTML = `
      <div class="res-search-row">
        <label class="res-search-label" for="res-search">搜索</label>
        <input type="search" id="res-search" class="res-search" placeholder="关键词：如 闲鱼、GSC、AdSense…" autocomplete="off" />
      </div>

      <div class="res-filters" role="tablist" aria-label="资源分类">
        ${filterChips
          .map(
            (f, i) => `
          <button type="button" class="res-filter-btn${i === 0 ? ' active' : ''}" role="tab"
            data-filter="${esc(f.id)}" aria-selected="${i === 0 ? 'true' : 'false'}">
            ${ico(f.id)}<span>${esc(f.label)}</span>
          </button>`
          )
          .join('')}
      </div>

      <p class="res-count" id="res-count" aria-live="polite"></p>

      <button id="res-clear" type="button" class="btn btn-sm" hidden>清除筛选</button>
      <div id="lib-empty" role="status" hidden>没有匹配的资源。换一个词，或清除筛选查看所有分类。</div>
      <div id="res-results"></div>
      <p class="hint res-foot">公开摘要，额度与规则以官网为准；收入≠保证。完整笔记见「手册与模板 › <a href="#guide-channels-and-tips">渠道与羊毛笔记</a>」。</p>`;

    // 筛选基础数据后再分页，避免找到的资源仍在旧分页或折叠的分类里。
    const results = root.querySelector('#res-results');
    const countEl = root.querySelector('#res-count');
    const buttons = root.querySelectorAll('.res-filter-btn');
    const searchInput = root.querySelector('#res-search');
    let currentFilter = 'all';
    let currentQ = '';

    function apply() {
      buttons.forEach((btn) => {
        const on = btn.getAttribute('data-filter') === currentFilter;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      const q = currentQ.trim().toLowerCase();
      const match = fields => !q || fields.join(' ').toLowerCase().includes(q);
      const shownChannels = channels.filter(c => (currentFilter === 'all' || c.cat === currentFilter) &&
        match([c.name, c.blurb, c.how, c.caveat, c.id, c.url]));
      const shownPeers = currentFilter === 'all' || currentFilter === 'peers' ?
        peers.filter(p => match([p.name, p.oneLiner, p.steal, p.caveat, p.url])) : [];
      const visible = shownChannels.length + shownPeers.length;
      results.innerHTML = `<div class="res-sections" id="res-sections">
        ${cats
          .map((cat) => {
            const items = shownChannels.filter((c) => c.cat === cat.id);
            if (!items.length) return '';
            return `
            <section class="res-section channel-cat" data-section="${esc(cat.id)}">
              <h3 class="channel-cat-title"><span class="card-ico">${ico(cat.id)}</span>${esc(cat.name)} <span class="res-sec-n">(${items.length})</span></h3>
              <div class="peer-grid">${items.map(renderChannelCard).join('')}</div>
            </section>`;
          })
          .join('')}

        ${shownPeers.length ? `<section class="res-section channel-cat" data-section="peers">
          <h3 class="channel-cat-title"><span class="card-ico">${ico('peers')}</span>同路人方法 <span class="res-sec-n">(${shownPeers.length})</span></h3>
          <p class="panel-sub peers-intro">公开博主 / 官方框架摘要（非付费社群课）。</p>
          <div class="peer-grid">${shownPeers.map(renderPeerCard).join('')}</div>
        </section>` : ''}
      </div>`;
      if (NV) {
        NV.fixLinks(results);
        root.querySelectorAll('.res-foot a, #res-results a').forEach(a => {
          const href = NV.taskHref(a.getAttribute('href'), opts?.task);
          if (a.getAttribute('href') !== href) a.setAttribute('href', href);
        });
      }
      root.querySelector('#res-clear').hidden = !q && currentFilter === 'all';
      root.querySelector('#lib-empty').hidden = !!visible;
      const label =
        currentFilter === 'all'
          ? '全部'
          : (filterChips.find((f) => f.id === currentFilter) || {}).label || currentFilter;
      countEl.textContent = q
        ? `当前：${label} · 搜索「${currentQ.trim()}」· ${visible} 条`
        : `当前：${label} · ${visible} 条`;
    }

    function selectFilter(id) {
      currentFilter = id;
      history.replaceState(null, '', NV.taskHref(id === 'all' ? '#lib' : '#lib-' + id, opts?.task));
      if (opts && opts.onFilter) opts.onFilter(id);
      apply();
    }
    buttons.forEach(btn => btn.addEventListener('click', () => selectFilter(btn.dataset.filter)));
    root.querySelector('#res-clear').addEventListener('click', () => {
      currentQ = searchInput.value = '';
      selectFilter('all');
      searchInput.focus();
    });
    searchInput.addEventListener('input', () => {
      currentQ = searchInput.value || '';
      apply();
    });
    if (opts && opts.filter && filterChips.some((f) => f.id === opts.filter)) currentFilter = opts.filter;
    apply();
  }

  global.QuestResources = { renderLibrary };
})(typeof window !== 'undefined' ? window : globalThis);
