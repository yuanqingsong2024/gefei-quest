/** 搜索意图三栏卡：候选词分到信息型 / 工具型 / 交易型，每栏最多留 1 个准备继续做的词，再标今日主推。
 *  只存本机 localStorage，不发网络请求，不接付费接口，不调用外部 AI。 */
(function (global) {
  var STORE_KEY = 'gefei-intent-card-v1';
  var INTENTS = [
    { id: 'info', label: '信息型', hint: '想看教程/答案。适合指南、问答页。' },
    { id: 'tool', label: '工具型', hint: '想直接用工具。适合在线工具页。' },
    { id: 'trade', label: '交易型', hint: '准备付费/比较购买。适合对比、定价页。' },
  ];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
  function normKey(s) { return trim(s).toLowerCase(); }

  function intentById(id) {
    var i;
    for (i = 0; i < INTENTS.length; i++) if (INTENTS[i].id === id) return INTENTS[i];
    return null;
  }
  function intentLabel(id) {
    var col = intentById(id);
    return col ? col.label : '';
  }
  function wordById(words, id) {
    var i;
    id = trim(id);
    if (!id || !Array.isArray(words)) return null;
    for (i = 0; i < words.length; i++) if (words[i] && words[i].id === id) return words[i];
    return null;
  }

  function emptyStore() {
    return { open: false, words: [], todayId: '' };
  }

  function normalizeWord(w) {
    if (!w || typeof w !== 'object' || Array.isArray(w)) return null;
    var text = trim(w.text);
    var intent = trim(w.intent);
    if (!text || !intentById(intent)) return null;
    return { id: trim(w.id), text: text, intent: intent, keep: !!w.keep };
  }

  function enforce(input) {
    var src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    var rawWords = Array.isArray(src.words) ? src.words : [];
    var seenKey = Object.create(null);
    var seenId = Object.create(null);
    var keepUsed = { info: false, tool: false, trade: false };
    var words = [];
    var i;
    for (i = 0; i < rawWords.length; i++) {
      var n = normalizeWord(rawWords[i]);
      if (!n) continue;
      var key = normKey(n.text);
      if (!key || seenKey[key]) continue;
      seenKey[key] = 1;
      if (!n.id || seenId[n.id]) n.id = uid();
      while (seenId[n.id]) n.id = uid();
      seenId[n.id] = 1;
      if (n.keep) {
        if (keepUsed[n.intent]) n.keep = false;
        else keepUsed[n.intent] = true;
      }
      words.push(n);
    }
    var todayId = trim(src.todayId);
    var todayOk = false;
    for (i = 0; i < words.length; i++) {
      if (words[i].id === todayId && words[i].keep) { todayOk = true; break; }
    }
    return { open: !!src.open, words: words, todayId: todayOk ? todayId : '' };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw == null || raw === '') return emptyStore();
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || Array.isArray(o)) return emptyStore();
      return enforce(o);
    } catch (_) {
      return emptyStore();
    }
  }

  function save(store) {
    var next = enforce(store || emptyStore());
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  function addWord(store, text, intent) {
    store = enforce(store);
    if (!trim(text)) return { ok: false, reason: 'empty', store: store };
    if (!intentById(intent)) return { ok: false, reason: 'intent', store: store };
    var key = normKey(text);
    var i;
    for (i = 0; i < store.words.length; i++) {
      if (normKey(store.words[i].text) === key) return { ok: false, reason: 'dup', store: store };
    }
    store.words.push({ id: uid(), text: trim(text), intent: intent, keep: false });
    return { ok: true, store: store };
  }

  function setIntent(store, id, intent) {
    store = enforce(store);
    if (!intentById(intent)) return { ok: false, reason: 'intent', store: store };
    var w = wordById(store.words, id);
    if (!w) return { ok: false, reason: 'missing', store: store };
    if (w.intent === intent) {
      return { ok: true, store: store, moved: false, clearedKeep: false, clearedToday: false };
    }
    var clearedKeep = !!w.keep;
    var clearedToday = store.todayId === w.id;
    w.intent = intent;
    w.keep = false;
    if (clearedToday) store.todayId = '';
    store.words = store.words.filter(function (x) { return x.id !== w.id; });
    store.words.push(w);
    return { ok: true, store: enforce(store), moved: true, clearedKeep: clearedKeep, clearedToday: clearedToday };
  }

  function setKeep(store, id) {
    store = enforce(store);
    var w = wordById(store.words, id);
    if (!w) return { ok: false, reason: 'missing', store: store, replaced: false, clearedToday: false };
    if (w.keep) return { ok: true, store: store, replaced: false, clearedToday: false };
    var replaced = false;
    var clearedToday = false;
    store.words.forEach(function (x) {
      if (x.intent !== w.intent || x.id === w.id || !x.keep) return;
      replaced = true;
      x.keep = false;
      if (store.todayId === x.id) {
        store.todayId = '';
        clearedToday = true;
      }
    });
    w.keep = true;
    return { ok: true, store: enforce(store), replaced: replaced, clearedToday: clearedToday };
  }

  function clearKeep(store, id) {
    store = enforce(store);
    var w = wordById(store.words, id);
    if (!w) return { ok: false, reason: 'missing', store: store, clearedToday: false };
    if (!w.keep) return { ok: true, store: store, clearedToday: false };
    w.keep = false;
    var clearedToday = store.todayId === w.id;
    if (clearedToday) store.todayId = '';
    return { ok: true, store: enforce(store), clearedToday: clearedToday };
  }

  function setToday(store, id) {
    store = enforce(store);
    var w = wordById(store.words, id);
    if (!w) return { ok: false, reason: 'missing', store: store };
    if (!w.keep) return { ok: false, reason: 'not-keep', store: store };
    var switched = !!(store.todayId && store.todayId !== w.id);
    store.todayId = w.id;
    return { ok: true, store: enforce(store), switched: switched };
  }

  function clearToday(store) {
    store = enforce(store);
    var had = !!store.todayId;
    store.todayId = '';
    return { ok: true, store: store, had: had };
  }

  function removeWord(store, id) {
    store = enforce(store);
    var w = wordById(store.words, id);
    if (!w) return { ok: false, reason: 'missing', store: store, clearedToday: false };
    var clearedToday = store.todayId === w.id;
    store.words = store.words.filter(function (x) { return x.id !== w.id; });
    if (clearedToday) store.todayId = '';
    return { ok: true, store: enforce(store), clearedToday: clearedToday };
  }

  function resetStore(open) {
    return { open: !!open, words: [], todayId: '' };
  }

  function formatSummary(store) {
    store = enforce(store || emptyStore());
    var lines = [];
    INTENTS.forEach(function (col, idx) {
      if (idx) lines.push('');
      lines.push(col.label);
      var list = store.words.filter(function (w) { return w.intent === col.id; });
      if (!list.length) lines.push('（无）');
      else list.forEach(function (w) {
        lines.push('- ' + w.text + (w.keep ? ' ※准备继续' : ''));
      });
    });
    lines.push('');
    var today = wordById(store.words, store.todayId);
    lines.push('今日主推：' + (today ? today.text : '无'));
    return lines.join('\n');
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

  function failToast(reason) {
    if (reason === 'empty') return '请先填写候选词';
    if (reason === 'dup') return '这个词已经在列表里';
    if (reason === 'intent') return '请选择意图';
    if (reason === 'not-keep') return '请先把这个词留作继续，再标今日主推';
    return '没有找到这个词';
  }

  function keepCount(words, intent) {
    var n = 0;
    var i;
    for (i = 0; i < words.length; i++) if (words[i].intent === intent && words[i].keep) n++;
    return n;
  }

  function optionHtml(selected) {
    return INTENTS.map(function (col) {
      return '<option value="' + esc(col.id) + '"' + (col.id === selected ? ' selected' : '') + '>' + esc(col.label) + '</option>';
    }).join('');
  }

  function wordHtml(w, todayId) {
    var isToday = w.id === todayId;
    var marks = '';
    if (w.keep) marks += '<span class="intent-mark">准备继续</span>';
    if (isToday) marks += '<span class="intent-mark intent-mark-today">今日主推</span>';
    var todayBtn = '';
    if (w.keep) {
      todayBtn = isToday
        ? '<button type="button" class="btn btn-sm" data-intent-act="untoday" data-id="' + esc(w.id) + '">取消今日主推</button>'
        : '<button type="button" class="btn btn-sm" data-intent-act="today" data-id="' + esc(w.id) + '">标为今日主推</button>';
    }
    return '<li class="intent-word' + (w.keep ? ' is-keep' : '') + (isToday ? ' is-today' : '') + '" data-id="' + esc(w.id) + '">' +
      '<p class="intent-word-text"><strong>' + esc(w.text) + '</strong>' + marks + '</p>' +
      '<label class="intent-move">改意图 <select data-intent-move data-id="' + esc(w.id) + '" aria-label="把「' + esc(w.text) + '」改到别的栏">' +
        optionHtml(w.intent) + '</select></label>' +
      '<div class="tool-actions intent-word-actions">' +
        (w.keep
          ? '<button type="button" class="btn btn-sm" data-intent-act="unkeep" data-id="' + esc(w.id) + '">取消继续</button>'
          : '<button type="button" class="btn btn-sm" data-intent-act="keep" data-id="' + esc(w.id) + '">留作继续</button>') +
        todayBtn +
        '<button type="button" class="btn btn-sm btn-danger" data-intent-act="del" data-id="' + esc(w.id) + '">删除</button>' +
      '</div></li>';
  }

  function columnHtml(col, words, todayId) {
    var list = words.filter(function (w) { return w.intent === col.id; });
    var nKeep = keepCount(words, col.id);
    var body = list.length
      ? '<ul class="intent-list">' + list.map(function (w) { return wordHtml(w, todayId); }).join('') + '</ul>'
      : '<p class="kw-empty">这一栏还没有词。</p>';
    return '<section class="intent-col" data-intent-col="' + esc(col.id) + '">' +
      '<header class="intent-col-head"><strong>' + esc(col.label) + '</strong>' +
        '<small class="kw-badge">' + list.length + '</small>' +
        '<span class="intent-keep-count">准备继续 ' + nKeep + '/1</span></header>' +
      '<p class="kw-hint">' + esc(col.hint) + '</p>' +
      body + '</section>';
  }

  function mount(container) {
    if (!container) return null;
    var pendingDelId = '';
    var pendingDelTimer = null;
    var pendingReset = false;
    var pendingResetTimer = null;
    var painting = false;

    function storeNow() { return load(); }

    function clearPendingDel() {
      pendingDelId = '';
      if (pendingDelTimer) { clearTimeout(pendingDelTimer); pendingDelTimer = null; }
    }
    function clearPendingReset() {
      pendingReset = false;
      if (pendingResetTimer) { clearTimeout(pendingResetTimer); pendingResetTimer = null; }
    }

    function paint() {
      clearPendingDel();
      clearPendingReset();
      painting = true;
      var store = storeNow();
      var n = store.words.length;
      var today = wordById(store.words, store.todayId);
      container.innerHTML =
        '<details class="cx-details intent-card"' + (store.open ? ' open' : '') + '>' +
          '<summary>' + ico('target') + ' 搜索意图三栏卡' +
            ' <small class="kw-badge">' + n + '</small>' +
            (today ? '<small class="intent-sum-today">今日主推</small>' : '') +
          '</summary>' +
          '<div class="intent-card-body">' +
            '<p class="kw-hint">把候选词分到信息型 / 工具型 / 交易型，用来选上站形态。每栏最多 1 个准备继续做的词，再点另一个「留作继续」会换掉本栏原来的那个。今日主推只能从这些词里选，全卡只有 1 个。只存本机，不接付费接口。</p>' +
            '<form class="intent-form" data-intent-form>' +
              '<label class="kw-fld"><span class="kw-fld-head"><span>候选词</span></span>' +
                '<input type="text" data-intent-word placeholder="例：pdf merge" autocomplete="off" /></label>' +
              '<label class="kw-fld"><span class="kw-fld-head"><span>意图</span></span>' +
                '<select data-intent-kind aria-label="意图">' + optionHtml('info') + '</select></label>' +
              '<div class="tool-actions intent-form-actions">' +
                '<button type="submit" class="btn btn-sm btn-primary">添加</button>' +
              '</div>' +
            '</form>' +
            '<div class="intent-cols">' + INTENTS.map(function (col) {
              return columnHtml(col, store.words, store.todayId);
            }).join('') + '</div>' +
            '<div class="tool-actions intent-actions">' +
              '<button type="button" class="btn btn-sm btn-primary" data-intent-act="copy">复制摘要</button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-intent-act="reset">重置</button>' +
            '</div>' +
            '<p class="kw-hint">每栏最多 1 个准备继续做的词。改意图后会取消该词的继续标记，不覆盖新栏里已有的继续词。草稿只存本机，不上传。</p>' +
          '</div></details>';
      painting = false;
    }

    function persist(next) {
      var live = container.querySelector('details.intent-card');
      if (live) next.open = !!live.open;
      save(next);
      paint();
    }

    paint();

    var openTimer = null;
    function rememberOpen() {
      if (openTimer) clearTimeout(openTimer);
      openTimer = setTimeout(function () {
        openTimer = null;
        if (painting) { rememberOpen(); return; }
        var live = container.querySelector('details.intent-card');
        if (!live || !live.isConnected) return;
        var store = storeNow();
        var open = !!live.open;
        if (!!store.open === open) return;
        store.open = open;
        save(store);
      }, 0);
    }

    // toggle 在部分点击里会先带着旧的 open 值触发。等这一轮结束再读真实状态。
    container.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d || !d.classList || !d.classList.contains('intent-card')) return;
      if (!container.contains(d)) return;
      rememberOpen();
    }, true);
    container.addEventListener('click', function (e) {
      var sum = e.target && e.target.closest ? e.target.closest('summary') : null;
      if (!sum || !container.contains(sum)) return;
      var details = sum.parentElement;
      if (!details || !details.classList || !details.classList.contains('intent-card')) return;
      rememberOpen();
    });

    container.addEventListener('submit', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('[data-intent-form]') : null;
      if (!form || !container.contains(form)) return;
      e.preventDefault();
      var wordEl = container.querySelector('[data-intent-word]');
      var kindEl = container.querySelector('[data-intent-kind]');
      var text = wordEl ? wordEl.value : '';
      var intent = kindEl ? kindEl.value : '';
      var res = addWord(storeNow(), text, intent);
      if (!res.ok) { toast(failToast(res.reason)); return; }
      res.store.open = true;
      save(res.store);
      clearPendingDel();
      clearPendingReset();
      paint();
      toast('已添加到' + intentLabel(intent));
    });

    container.addEventListener('change', function (e) {
      var sel = e.target && e.target.closest ? e.target.closest('[data-intent-move]') : null;
      if (!sel || !container.contains(sel)) return;
      var id = sel.getAttribute('data-id');
      var intent = sel.value;
      var res = setIntent(storeNow(), id, intent);
      if (!res.ok || !res.moved) { paint(); return; }
      var msg = '已改到' + intentLabel(intent);
      if (res.clearedToday) msg += '，并取消其继续标记与今日主推';
      else if (res.clearedKeep) msg += '，并取消其继续标记';
      persist(res.store);
      toast(msg);
    });

    container.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-intent-act]') : null;
      if (!btn || !container.contains(btn)) return;
      var act = btn.getAttribute('data-intent-act');
      e.preventDefault();
      var id = btn.getAttribute('data-id');
      var store = storeNow();

      if (act === 'keep') {
        var kept = setKeep(store, id);
        if (!kept.ok) { toast(failToast(kept.reason)); return; }
        var wKeep = wordById(kept.store.words, id);
        var keepMsg = kept.replaced ? '已替换本栏准备继续做的词' : '已标为准备继续做';
        if (wKeep) keepMsg += '，现为「' + wKeep.text + '」';
        if (kept.clearedToday) keepMsg += '。原来的今日主推已取消';
        persist(kept.store);
        toast(keepMsg);
        return;
      }
      if (act === 'unkeep') {
        var cleared = clearKeep(store, id);
        if (!cleared.ok) { toast(failToast(cleared.reason)); return; }
        persist(cleared.store);
        toast(cleared.clearedToday ? '已取消继续，今日主推已一并取消' : '已取消本栏准备继续做的词');
        return;
      }
      if (act === 'today') {
        var marked = setToday(store, id);
        if (!marked.ok) { toast(failToast(marked.reason)); return; }
        var wToday = wordById(marked.store.words, id);
        persist(marked.store);
        toast(marked.switched ? '今日主推已改为「' + (wToday ? wToday.text : '') + '」' : '已标为今日主推');
        return;
      }
      if (act === 'untoday') {
        var undone = clearToday(store);
        persist(undone.store);
        toast('已取消今日主推');
        return;
      }
      if (act === 'del') {
        var victim = wordById(store.words, id);
        if (!victim) return;
        function doDel() {
          clearPendingDel();
          var cur = removeWord(storeNow(), id);
          if (!cur.ok) { paint(); return; }
          persist(cur.store);
          toast(cur.clearedToday ? '已删除，今日主推已取消' : '已删除');
        }
        if (global.QuestModal && typeof QuestModal.confirmAsk === 'function') {
          QuestModal.confirmAsk('删除「' + victim.text + '」？', doDel, {
            title: '删除候选词',
            okLabel: '删除',
          });
          return;
        }
        if (pendingDelId !== id) {
          clearPendingReset();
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
      if (act === 'copy') {
        copyText(formatSummary(store)).then(function (ok) { if (ok) toast('已复制'); });
        return;
      }
      if (act === 'reset') {
        function doReset() {
          clearPendingDel();
          clearPendingReset();
          var live = container.querySelector('details.intent-card');
          var open = live ? !!live.open : false;
          save(resetStore(open));
          paint();
          toast('已重置');
        }
        if (global.QuestModal && typeof QuestModal.confirmAsk === 'function') {
          QuestModal.confirmAsk('清空搜索意图三栏卡？词、继续标记和今日主推都会删掉。', doReset, {
            title: '重置意图卡',
            okLabel: '重置',
          });
          return;
        }
        if (!pendingReset) {
          clearPendingDel();
          pendingReset = true;
          btn.textContent = '确认重置';
          toast('再点一次确认重置');
          if (pendingResetTimer) clearTimeout(pendingResetTimer);
          pendingResetTimer = setTimeout(function () {
            pendingReset = false;
            pendingResetTimer = null;
            if (btn && btn.isConnected) btn.textContent = '重置';
          }, 4000);
          return;
        }
        doReset();
      }
    });

    return container.querySelector('details.intent-card');
  }

  global.QuestIntentCard = {
    mount: mount,
    load: load,
    save: save,
    emptyStore: emptyStore,
    addWord: addWord,
    setIntent: setIntent,
    setKeep: setKeep,
    clearKeep: clearKeep,
    setToday: setToday,
    clearToday: clearToday,
    removeWord: removeWord,
    resetStore: resetStore,
    formatSummary: formatSummary,
    STORE_KEY: STORE_KEY,
    INTENTS: INTENTS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
