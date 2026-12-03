/** 竞品缺口三行卡：上站前手写对照「已覆盖 / 没写到 / 我补上」。
 *  只存本机 localStorage，不抓取竞品页，不接付费接口，不调用外部 AI。 */
(function (global) {
  var STORE_KEY = 'gefei-gap-card-v1';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function nowIso() {
    try { return new Date().toISOString(); } catch (_) { return ''; }
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function ico(name) {
    return global.QuestIcons && QuestIcons.svg ? QuestIcons.svg(name) : '';
  }
  function toast(t) {
    if (global.QuestModal && QuestModal.showToast) QuestModal.showToast(t);
  }
  function str(s) { return String(s == null ? '' : s); }
  function trim(s) { return str(s).trim(); }

  function emptyStore() {
    return { open: false, cards: [] };
  }

  function normalizeCard(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
    var id = trim(c.id) || uid();
    var created = typeof c.createdAt === 'string' ? c.createdAt : '';
    var updated = typeof c.updatedAt === 'string' ? c.updatedAt : '';
    return {
      id: id,
      keyword: str(c.keyword),
      competitor: str(c.competitor),
      covered: str(c.covered),
      missing: str(c.missing),
      add: str(c.add),
      createdAt: created,
      updatedAt: updated,
    };
  }

  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      if (!o || typeof o !== 'object' || Array.isArray(o)) return emptyStore();
      var cards = Array.isArray(o.cards)
        ? o.cards.map(normalizeCard).filter(Boolean)
        : [];
      return { open: !!o.open, cards: cards };
    } catch (_) {
      return emptyStore();
    }
  }

  function save(store) {
    var cards = [];
    if (store && Array.isArray(store.cards)) {
      store.cards.forEach(function (c) {
        var n = normalizeCard(c);
        if (n) cards.push(n);
      });
    }
    var next = { open: !!(store && store.open), cards: cards };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  function formatOne(card) {
    card = card || {};
    return [
      '目标词：' + trim(card.keyword),
      '竞品：' + trim(card.competitor),
      '',
      '已覆盖：',
      trim(card.covered),
      '',
      '没写到：',
      trim(card.missing),
      '',
      '我这一页补上：',
      trim(card.add),
    ].join('\n');
  }

  function formatAll(cards) {
    return (Array.isArray(cards) ? cards : []).map(formatOne).join('\n\n---\n\n');
  }

  function copyText(t) {
    t = String(t == null ? '' : t);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(t).then(function () { return true; }, fallback);
      }
    } catch (_) {}
    return Promise.resolve(fallback());
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      ta.remove();
      return ok;
    }
  }

  function readForm(root) {
    var q = function (k) {
      var el = root.querySelector('[data-gap="' + k + '"]');
      return el ? trim(el.value) : '';
    };
    return {
      keyword: q('keyword'),
      competitor: q('competitor'),
      covered: q('covered'),
      missing: q('missing'),
      add: q('add'),
    };
  }

  function fillForm(root, card) {
    card = card || {};
    ['keyword', 'competitor', 'covered', 'missing', 'add'].forEach(function (k) {
      var el = root.querySelector('[data-gap="' + k + '"]');
      if (el) el.value = card[k] || '';
    });
  }

  function cardById(cards, id) {
    var i;
    for (i = 0; i < cards.length; i++) if (cards[i] && cards[i].id === id) return cards[i];
    return null;
  }

  function missingMsg(f) {
    if (!f.keyword) return '请填写目标词';
    if (!f.competitor) return '请填写竞品标题或 URL';
    if (!f.covered) return '请填写对方已写';
    if (!f.missing) return '请填写明显没写';
    if (!f.add) return '请填写我这一页补什么';
    return '';
  }

  function oneLine(s, n) {
    s = trim(s).replace(/\s+/g, ' ');
    n = n || 56;
    return s.length <= n ? s : s.slice(0, n) + '…';
  }

  function field(key, label, ph, rows) {
    var ctrl = rows
      ? '<textarea data-gap="' + esc(key) + '" rows="' + rows + '" placeholder="' + esc(ph) + '"></textarea>'
      : '<input type="text" data-gap="' + esc(key) + '" placeholder="' + esc(ph) + '" autocomplete="off" />';
    return '<label class="kw-fld"><span class="kw-fld-head"><span>' + label + '</span></span>' + ctrl + '</label>';
  }

  function itemHtml(c) {
    return '<details class="cx-details gap-item" data-gap-id="' + esc(c.id) + '">' +
      '<summary><span class="gap-item-sum"><strong>' + esc(c.keyword || '（空）') + '</strong>' +
        '<small>' + esc(oneLine(c.competitor || '—')) + '</small></span></summary>' +
      '<div class="gap-item-body">' +
        '<p><span>已覆盖</span>' + esc(c.covered || '—') + '</p>' +
        '<p><span>没写到</span>' + esc(c.missing || '—') + '</p>' +
        '<p><span>我补上</span>' + esc(c.add || '—') + '</p>' +
        '<div class="gap-item-actions tool-actions">' +
          '<button type="button" class="btn btn-sm" data-gap-act="copy" data-id="' + esc(c.id) + '">复制</button>' +
          '<button type="button" class="btn btn-sm" data-gap-act="edit" data-id="' + esc(c.id) + '">编辑</button>' +
          '<button type="button" class="btn btn-sm btn-danger" data-gap-act="del" data-id="' + esc(c.id) + '">删除</button>' +
        '</div>' +
      '</div></details>';
  }

  function mount(container) {
    if (!container) return null;
    var editingId = '';
    var pendingDelId = '';
    var pendingDelTimer = null;
    var painting = false;

    function storeNow() { return load(); }

    function paint() {
      painting = true;
      var store = storeNow();
      var cards = store.cards;
      var editing = editingId ? cardById(cards, editingId) : null;
      if (editingId && !editing) editingId = '';
      var n = cards.length;
      container.innerHTML =
        '<details class="cx-details gap-card"' + (store.open ? ' open' : '') + '>' +
          '<summary>' + ico('checklist') + ' 竞品缺口三行卡' +
            ' <small class="kw-badge">' + n + '</small></summary>' +
          '<div class="gap-card-body">' +
            '<p class="kw-hint">上站前对照一条竞品，手写已覆盖 / 没写到 / 我补上。不自动抓取搜索结果或竞品页，不接付费接口。</p>' +
            '<form class="gap-form" data-gap-form>' +
              field('keyword', '目标词', '例：pdf merge for mac') +
              field('competitor', '竞品标题或 URL', '例：How to Merge PDF on Mac — example.com/merge') +
              field('covered', '对方已写', '例：系统自带预览、逐步截图', 2) +
              field('missing', '明显没写', '例：批量合并、免费在线备选', 2) +
              field('add', '我这一页补什么', '例：补批量限制说明和免费在线方案对比', 2) +
              '<div class="tool-actions gap-form-actions">' +
                '<button type="submit" class="btn btn-sm btn-primary" data-gap-act="submit">' +
                  (editing ? '保存修改' : '保存') + '</button>' +
                (editing ? '<button type="button" class="btn btn-sm" data-gap-act="cancel">取消</button>' : '') +
              '</div>' +
            '</form>' +
            (n
              ? '<div class="gap-list">' + cards.map(itemHtml).join('') + '</div>'
              : '<p class="kw-empty">还没有缺口卡。填完五栏后点「保存」。</p>') +
            '<div class="tool-actions gap-actions">' +
              '<button type="button" class="btn btn-sm btn-primary" data-gap-act="copy-all">复制全部</button>' +
            '</div>' +
            '<p class="kw-hint">只作对照笔记，不保证排名或收入。草稿只存本机，不抓取、不上传。</p>' +
          '</div></details>';
      if (editing) fillForm(container, editing);
      painting = false;
    }

    paint();

    container.addEventListener('toggle', function (e) {
      if (painting) return;
      var d = e.target;
      if (!d || !d.classList || !d.classList.contains('gap-card')) return;
      var store = storeNow();
      store.open = !!d.open;
      save(store);
    }, true);

    container.addEventListener('submit', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('[data-gap-form]') : null;
      if (!form) return;
      e.preventDefault();
      var f = readForm(container);
      var miss = missingMsg(f);
      if (miss) { toast(miss); return; }
      var store = storeNow();
      if (editingId) {
        var cur = cardById(store.cards, editingId);
        if (cur) {
          cur.keyword = f.keyword;
          cur.competitor = f.competitor;
          cur.covered = f.covered;
          cur.missing = f.missing;
          cur.add = f.add;
          cur.updatedAt = nowIso();
          if (!cur.createdAt) cur.createdAt = cur.updatedAt;
        }
        editingId = '';
        toast('已保存');
      } else {
        var ts = nowIso();
        store.cards.push({
          id: uid(),
          keyword: f.keyword,
          competitor: f.competitor,
          covered: f.covered,
          missing: f.missing,
          add: f.add,
          createdAt: ts,
          updatedAt: ts,
        });
        toast('已保存');
      }
      store.open = true;
      save(store);
      paint();
    });

    container.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-gap-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-gap-act');
      if (act === 'submit') return;
      e.preventDefault();
      var id = btn.getAttribute('data-id');
      var store = storeNow();
      var card = id ? cardById(store.cards, id) : null;

      if (act === 'cancel') {
        editingId = '';
        paint();
        return;
      }
      if (act === 'edit') {
        if (!card) return;
        editingId = card.id;
        pendingDelId = '';
        if (pendingDelTimer) { clearTimeout(pendingDelTimer); pendingDelTimer = null; }
        store.open = true;
        save(store);
        paint();
        var kwEl = container.querySelector('[data-gap="keyword"]');
        if (kwEl && kwEl.focus) kwEl.focus();
        return;
      }
      if (act === 'copy') {
        if (!card) return;
        copyText(formatOne(card)).then(function (ok) { if (ok) toast('已复制'); });
        return;
      }
      if (act === 'del') {
        if (!card) return;
        function doDel() {
          pendingDelId = '';
          if (pendingDelTimer) { clearTimeout(pendingDelTimer); pendingDelTimer = null; }
          var curStore = storeNow();
          curStore.cards = curStore.cards.filter(function (c) { return c && c.id !== id; });
          if (editingId === id) editingId = '';
          var live = container.querySelector('details.gap-card');
          curStore.open = live ? !!live.open : curStore.open;
          save(curStore);
          paint();
          toast('已删除');
        }
        if (global.QuestModal && typeof QuestModal.confirmAsk === 'function') {
          QuestModal.confirmAsk('删除「' + (card.keyword || '这张缺口卡') + '」？', doDel, {
            title: '删除缺口卡',
            okLabel: '删除',
          });
          return;
        }
        if (pendingDelId !== id) {
          pendingDelId = id;
          btn.textContent = '确认删除';
          toast('再点一次确认删除');
          if (pendingDelTimer) clearTimeout(pendingDelTimer);
          pendingDelTimer = setTimeout(function () {
            pendingDelId = '';
            pendingDelTimer = null;
            if (btn && btn.isConnected) btn.textContent = '删除';
          }, 4000);
          return;
        }
        doDel();
        return;
      }
      if (act === 'copy-all') {
        if (!store.cards.length) { toast('还没有缺口卡'); return; }
        copyText(formatAll(store.cards)).then(function (ok) { if (ok) toast('已复制'); });
      }
    });

    return container.querySelector('details.gap-card');
  }

  global.QuestGapCard = {
    mount: mount,
    load: load,
    save: save,
    formatOne: formatOne,
    formatAll: formatAll,
    STORE_KEY: STORE_KEY,
  };
})(typeof window !== 'undefined' ? window : globalThis);
