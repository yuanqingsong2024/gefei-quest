/** 工具发掘 · #war-tools
 *  数据：js/github-finds-data.js 内嵌兜底 → fetch data/github-finds/latest.json
 *  往期：data/github-finds/index.json 的 dates；历史日只 fetch YYYY-MM-DD.json
 *  类别：项目 | 生活。短卡摘要 + QuestModal 大弹窗。不承诺收益。 */
(function (global) {
  var I = function (n) { return global.QuestIcons ? global.QuestIcons.svg(n) : ''; };
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var CATS = ['项目', '生活'];
  var view = { cat: 'all', date: null, wantLatest: true };
  var dayCache = {};
  var latestDay = null;
  var fetchedLatest = false;
  var fetchingLatest = false;
  var latestWaiters = [];
  var dayWaiters = {};
  var indexDates = [];
  var indexOk = false;
  var indexTried = false;
  var indexFetching = false;
  var indexWaiters = [];

  function embedded() {
    return global.QUEST_GITHUB_FINDS || null;
  }
  function catClass(c) {
    return 'gf-cat-' + (c === '生活' ? 'life' : 'proj');
  }
  function disclaimer() {
    return '<div class="rank-disclaimer" role="note"><b>说明</b>：本频道整理公开的 GitHub / 开源工具，' +
      '分「项目」与「生活」两类，仅供学习与自用参考。<b>不构成收益承诺，也不保证任何变现结果</b>。' +
      '请以各项目官方仓库与许可证为准。</div>';
  }
  function introHtml() {
    return '<p class="rank-intro">每天从 GitHub 等公开仓库里挑「项目向」与「生活向」工具，方便自学与自用。不承诺收益。</p>';
  }
  function normalize(day) {
    if (!day || !Array.isArray(day.items)) return null;
    return {
      date: day.date || '',
      updated: day.updated || day.date || '',
      weekday: day.weekday || '',
      sample: !!day.sample,
      items: day.items.slice(),
    };
  }
  function isDateStr(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  }
  function newestDate() {
    return indexOk && indexDates.length ? indexDates[0] : '';
  }
  function isLatestPick(date) {
    if (view.wantLatest || !date) return true;
    var newest = newestDate();
    return !!(newest && date === newest);
  }

  function getIndex(cb) {
    if (indexTried) return cb(indexOk ? indexDates : null);
    indexWaiters.push(cb);
    if (indexFetching) return;
    if (!global.fetch) {
      indexTried = true;
      indexOk = false;
      indexWaiters.splice(0).forEach(function (fn) { fn(null); });
      return;
    }
    indexFetching = true;
    fetch('data/github-finds/index.json', { cache: 'no-cache' }).then(function (res) {
      return res && res.ok ? res.json() : null;
    }).then(function (d) {
      indexFetching = false;
      indexTried = true;
      var dates = d && Array.isArray(d.dates) ? d.dates.filter(isDateStr) : [];
      indexDates = dates;
      indexOk = dates.length > 0;
      indexWaiters.splice(0).forEach(function (fn) { fn(indexOk ? indexDates : null); });
    }).catch(function () {
      indexFetching = false;
      indexTried = true;
      indexOk = false;
      indexWaiters.splice(0).forEach(function (fn) { fn(null); });
    });
  }

  function getLatest(cb) {
    var emb = normalize(embedded());
    if (latestDay) cb(latestDay);
    else if (emb) {
      latestDay = emb;
      cb(emb);
    } else {
      cb(null);
    }
    if (fetchedLatest) return;
    latestWaiters.push(cb);
    if (!global.fetch) {
      fetchedLatest = true;
      latestWaiters = [];
      return;
    }
    if (fetchingLatest) return;
    fetchingLatest = true;
    fetch('data/github-finds/latest.json', { cache: 'no-cache' }).then(function (res) {
      return res && res.ok ? res.json() : null;
    }).then(function (d) {
      fetchingLatest = false;
      fetchedLatest = true;
      var n = normalize(d);
      var fns = latestWaiters;
      latestWaiters = [];
      if (!n || !n.items.length) return;
      var same = false;
      try { same = latestDay && JSON.stringify(latestDay) === JSON.stringify(n); } catch (e) { same = false; }
      latestDay = n;
      if (n.date) dayCache[n.date] = n;
      global.QUEST_GITHUB_FINDS = n;
      if (!same) fns.forEach(function (fn) { fn(n); });
    }).catch(function () {
      fetchingLatest = false;
      latestWaiters = [];
    });
  }

  function getHistory(date, cb) {
    if (!isDateStr(date)) return cb(null);
    if (dayCache[date]) return cb(dayCache[date]);
    if (indexOk && indexDates.indexOf(date) < 0) return cb(null);
    if (!global.fetch) return cb(null);
    if (!dayWaiters[date]) dayWaiters[date] = [];
    dayWaiters[date].push(cb);
    if (dayWaiters[date].length > 1) return;
    fetch('data/github-finds/' + date + '.json', { cache: 'no-cache' }).then(function (res) {
      return res && res.ok ? res.json() : null;
    }).then(function (d) {
      var n = normalize(d);
      if (n && n.items.length) dayCache[date] = n;
      var fns = dayWaiters[date] || [];
      dayWaiters[date] = null;
      fns.forEach(function (fn) { fn(n && n.items.length ? n : null); });
    }).catch(function () {
      var fns = dayWaiters[date] || [];
      dayWaiters[date] = null;
      fns.forEach(function (fn) { fn(null); });
    });
  }

  function loadCurrentDay(cb) {
    if (isLatestPick(view.date)) {
      getLatest(function (day) {
        if (day && day.date && view.wantLatest) view.date = day.date;
        cb(day);
      });
    } else {
      getHistory(view.date, cb);
    }
  }

  function cachedCurrentDay() {
    if (isLatestPick(view.date)) return latestDay;
    return (view.date && dayCache[view.date]) || null;
  }

  function dateNavHtml() {
    if (!indexOk || !indexDates.length) return '';
    var newest = indexDates[0];
    var current = view.date && indexDates.indexOf(view.date) >= 0 ? view.date : newest;
    var idx = indexDates.indexOf(current);
    var isOldest = idx === indexDates.length - 1;
    var isNewest = idx <= 0;
    var opts = indexDates.map(function (d) {
      return '<option value="' + d + '"' + (d === current ? ' selected' : '') + '>' +
        d + (d === newest ? '（最新）' : '') + '</option>';
    }).join('');
    return '<div class="rank-date gf-date-nav">' +
      '<label class="fld"><span>' + I('calendar') + '发掘日期</span>' +
      '<select id="gf-date" aria-label="发掘日期">' + opts + '</select></label>' +
      '<button type="button" class="btn btn-sm" id="gf-prev"' +
        (isOldest ? ' disabled' : '') +
        ' aria-label="上一日"' + (isOldest ? ' aria-disabled="true"' : '') + '>上一日</button>' +
      '<button type="button" class="btn btn-sm" id="gf-next"' +
        (isNewest ? ' disabled' : '') +
        ' aria-label="下一日"' + (isNewest ? ' aria-disabled="true"' : '') + '>下一日</button>' +
      '</div>';
  }

  function failHtml() {
    var onLatest = isLatestPick(view.date);
    var msg = onLatest
      ? '这一天的发掘加载失败，请稍后再试。'
      : '这一天的发掘加载失败。可以换一天，或回到最新一天。';
    var back = (!onLatest && newestDate())
      ? '<p><button type="button" class="btn btn-sm" id="gf-goto-latest">回到最新一天</button></p>'
      : '';
    return '<div class="empty-illo">' + (global.QuestIcons ? global.QuestIcons.illo('list') : '') +
      '<p><b>' + msg + '</b></p>' + back + '</div>';
  }

  function selectDate(date, state, root, ctx) {
    if (date && indexOk && indexDates.indexOf(date) < 0) return;
    view.date = date || null;
    view.wantLatest = !date || date === newestDate();
    render(state, root, ctx);
  }

  function bindDateNav(state, root, ctx) {
    var sel = root.querySelector('#gf-date');
    if (sel) sel.addEventListener('change', function (e) {
      selectDate(e.target.value, state, root, ctx);
    });
    var prev = root.querySelector('#gf-prev');
    if (prev) prev.addEventListener('click', function () {
      if (prev.disabled) return;
      var current = view.date && indexDates.indexOf(view.date) >= 0 ? view.date : newestDate();
      var i = indexDates.indexOf(current);
      if (i >= 0 && i < indexDates.length - 1) selectDate(indexDates[i + 1], state, root, ctx);
    });
    var next = root.querySelector('#gf-next');
    if (next) next.addEventListener('click', function () {
      if (next.disabled) return;
      var current = view.date && indexDates.indexOf(view.date) >= 0 ? view.date : newestDate();
      var i = indexDates.indexOf(current);
      if (i > 0) selectDate(indexDates[i - 1], state, root, ctx);
    });
    var latestBtn = root.querySelector('#gf-goto-latest');
    if (latestBtn) latestBtn.addEventListener('click', function () {
      selectDate(newestDate() || null, state, root, ctx);
    });
  }

  function starsHtml(n) {
    if (n == null || n === '' || isNaN(+n)) return '';
    var v = +n;
    var label = v >= 1000 ? (Math.round(v / 100) / 10) + 'k' : String(v);
    return '<span class="gf-stars" title="GitHub stars">★ ' + esc(label) + '</span>';
  }

  function card(it) {
    var tags = (it.tags || []).slice(0, 4).map(function (t) {
      return '<span class="tag">#' + esc(t) + '</span>';
    }).join('');
    return '<article class="rank-card rank-card--teaser glass gf-card ' + catClass(it.category) + '" data-gf-id="' + esc(it.id || '') + '" data-gf-rank="' + (it.rank || '') + '">' +
      '<div class="rank-head"><span class="rank-no rank-badge rank-no-' + Math.min(it.rank || 4, 4) + '" aria-label="第' + (it.rank || '') + '条">#' + (it.rank || '') + '</span>' +
      '<div class="rank-title"><h3>' + esc(it.name) + '</h3>' +
      '<p><span class="pill" data-type="' + esc(it.category) + '">' + esc(it.category) + '</span> ' +
      starsHtml(it.stars) +
      (it.repo ? ' <span class="rank-cost">' + esc(it.repo) + '</span>' : '') +
      '</p></div></div>' +
      '<p class="rank-why">' + esc(it.summary || it.why || '') + '</p>' +
      (tags ? '<div class="rank-tags">' + tags + '</div>' : '') +
      '<div class="rank-foot"><span class="tool-actions">' +
      '<button type="button" class="btn btn-sm" data-gf-detail="' + esc(it.id || String(it.rank)) + '">查看详情</button>' +
      (it.url ? '<a class="btn btn-sm btn-primary" href="' + esc(it.url) + '" target="_blank" rel="noopener">打开链接</a>' : '') +
      '</span></div></article>';
  }

  function closeDetail() {
    var M = global.QuestModal;
    if (!M) return;
    var roots = M.ensureRoots();
    var modal = roots.modal;
    modal.hidden = true;
    modal.innerHTML = '';
    modal.onclick = null;
    if (closeDetail._onKey) {
      document.removeEventListener('keydown', closeDetail._onKey);
      closeDetail._onKey = null;
    }
  }

  function openDetail(it) {
    var M = global.QuestModal;
    if (!M || !it) return;
    if (closeDetail._onKey) {
      document.removeEventListener('keydown', closeDetail._onKey);
      closeDetail._onKey = null;
    }
    var roots = M.ensureRoots();
    var modal = roots.modal;
    var steps = (it.steps || []).map(function (s, i) {
      return '<li class="rank-step" data-step="' + (i + 1) + '">' +
        '<span class="rank-step-badge">' + (i + 1) + '</span>' +
        '<div class="rank-step-card">' + esc(s) + '</div></li>';
    }).join('');
    var tags = (it.tags || []).map(function (t) { return '<span class="tag">#' + esc(t) + '</span>'; }).join('');
    var src = (it.sources || []).map(function (s) {
      if (!s || !s.url) return '';
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title || s.url) + '</a></li>';
    }).join('');
    modal.hidden = false;
    modal.innerHTML =
      '<div class="modal-backdrop" data-gf-close="1"></div>' +
      '<div class="modal-card rank-detail-card ' + catClass(it.category) + '" role="dialog" aria-modal="true" aria-labelledby="gf-detail-title">' +
      '<button type="button" class="rank-detail-close" data-gf-close="1" aria-label="关闭">×</button>' +
      '<div class="rank-detail-head">' +
      '<span class="rank-no rank-badge rank-no-' + Math.min(it.rank || 4, 4) + '">#' + (it.rank || '') + '</span>' +
      '<div class="rank-title"><h2 id="gf-detail-title">' + esc(it.name) + '</h2>' +
      '<p><span class="pill" data-type="' + esc(it.category) + '">' + esc(it.category) + '</span> ' +
      starsHtml(it.stars) +
      (it.repo ? ' <span class="rank-cost">' + esc(it.repo) + '</span>' : '') +
      '</p></div></div>' +
      '<section class="rank-detail-section rank-panel rank-panel-why"><h3 class="rank-detail-label">一句话</h3>' +
      '<p class="rank-why rank-why-full">' + esc(it.summary || '') + '</p></section>' +
      '<section class="rank-detail-section rank-panel"><h3 class="rank-detail-label">为什么值得看</h3>' +
      '<p class="rank-why rank-why-full">' + esc(it.why || '') + '</p></section>' +
      (it.risk ? '<section class="rank-detail-section rank-panel"><h3 class="rank-detail-label">注意</h3>' +
        '<p class="rank-risk">' + esc(it.risk) + '</p></section>' : '') +
      (steps ? '<section class="rank-detail-section"><h3 class="rank-detail-label">怎么用 / 怎么跟进（' + (it.steps || []).length + ' 步）</h3>' +
        '<ol class="rank-roadmap">' + steps + '</ol></section>' : '') +
      '<section class="rank-detail-section rank-panel rank-panel-src"><h3 class="rank-detail-label">链接与来源</h3>' +
      (it.url ? '<p><a href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(it.url) + '</a></p>' : '') +
      (src ? '<ul class="gf-sources">' + src + '</ul>' : '') +
      (tags ? '<div class="rank-tags" style="margin-top:8px">' + tags + '</div>' : '') +
      '</section>' +
      '<div class="modal-actions rank-detail-actions">' +
      (it.url ? '<a class="btn btn-primary" href="' + esc(it.url) + '" target="_blank" rel="noopener">打开链接</a>' : '') +
      '<button type="button" class="btn" data-gf-close="1">关闭</button></div></div>';

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); closeDetail(); }
    }
    closeDetail._onKey = onKey;
    document.addEventListener('keydown', onKey);
    modal.onclick = function (e) {
      if (e.target.closest('[data-gf-close]')) closeDetail();
    };
  }

  function paint(state, root, ctx, day) {
    var nav = dateNavHtml();
    if (!day || !day.items || !day.items.length) {
      var virgin = !indexOk && view.wantLatest;
      if (virgin) {
        root.innerHTML = disclaimer() +
          '<div class="empty-illo">' + (global.QuestIcons ? global.QuestIcons.illo('list') : '') +
          '<p><b>工具发掘还没有发布</b><br>稍后再来看看。</p></div>';
      } else {
        root.innerHTML = disclaimer() + introHtml() +
          (nav ? '<section class="rank-bar">' + nav + '</section>' : '') +
          failHtml();
      }
      bindDateNav(state, root, ctx);
      if (global.QuestNav) global.QuestNav.fixLinks(root);
      return;
    }
    var F = global.QuestListFinder;
    var list = day.items.filter(function (i) {
      if (!F.matches(i, 'tools', [i.repo, i.category, i.url])) return false;
      return view.cat === 'all' || i.category === view.cat;
    });
    var sampleNote = day.sample
      ? '<p class="hint">当前为<strong>样例数据</strong>（正式发布后由「工具发掘大师」替换）。</p>'
      : '';
    var emptyB = '当前筛选没有匹配条目';
    root.innerHTML = disclaimer() +
      introHtml() +
      sampleNote +
      '<section class="rank-bar">' + nav +
      '<div class="chip-row rank-types" role="group" aria-label="按类别筛选">' +
      '<button type="button" class="chip' + (view.cat === 'all' ? ' active' : '') + '" data-gfcat="all">全部 ' + day.items.length + '</button>' +
      CATS.map(function (c) {
        var n = day.items.filter(function (i) { return i.category === c; }).length;
        return '<button type="button" class="chip ' + catClass(c) + (view.cat === c ? ' active' : '') + '" data-gfcat="' + esc(c) + '">' + esc(c) + ' ' + n + '</button>';
      }).join('') +
      '</div></section>' +
      F.html('tools', '工具收录日期 ' + (day.date || '未记录') + (day.updated ? ' · 更新 ' + day.updated : ''), list.length, day.items.length, view.cat !== "all", 'gf-count') +
      (list.length
        ? '<div class="rank-grid">' + list.map(card).join('') + '</div>'
        : '<div class="empty-illo">' + (global.QuestIcons ? global.QuestIcons.illo('search') : '') +
          '<p><b>' + emptyB + '</b><br>清除筛选可恢复本期全部条目。</p></div>');

    bindDateNav(state, root, ctx);
    F.bind(root, 'tools', function () { paint(state, root, ctx, day); }, function () { view.cat = 'all'; });
    root.querySelectorAll('[data-gfcat]').forEach(function (b) {
      b.addEventListener('click', function () {
        view.cat = b.getAttribute('data-gfcat');
        paint(state, root, ctx, day);
      });
    });
    root.querySelectorAll('[data-gf-detail]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var key = b.getAttribute('data-gf-detail');
        var it = day.items.filter(function (i) {
          return i.id === key || String(i.rank) === key;
        })[0];
        if (it) openDetail(it);
      });
    });
    if (global.QuestNav) global.QuestNav.fixLinks(root);
  }

  function render(state, root, ctx) {
    root.innerHTML = '<div class="skeleton-doc" aria-busy="true"><i class="sk sk-title"></i><i class="sk"></i><i class="sk sk-short"></i></div>';
    var seq = (render._seq = (render._seq || 0) + 1);
    function done(day) {
      if (seq !== render._seq) return;
      paint(state, root, ctx, day);
    }
    getIndex(function () {
      if (seq !== render._seq) return;
      if (view.wantLatest && latestDay && latestDay.date && indexDates.indexOf(latestDay.date) >= 0) {
        view.date = latestDay.date;
      } else if (view.wantLatest && indexOk && !view.date) {
        view.date = indexDates[0];
      }
      var cached = cachedCurrentDay();
      if (cached) done(cached);
    });
    loadCurrentDay(done);
  }

  global.QuestGithubFinds = {
    render: render,
    CATS: CATS,
    closeDetail: closeDetail,
  };
})(typeof window !== 'undefined' ? window : globalThis);
