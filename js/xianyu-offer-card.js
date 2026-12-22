/** 闲鱼可售方案说明卡：把一个可售方案收成一页短卡，对照能否作为闲鱼可售交付。
 *  手工填写，只存本机 localStorage，不从手册生成，不发网络请求，不接付费接口，不调用外部 AI。 */
(function (global) {
  var STORE_KEY = 'gefei-xianyu-offer-card-v1';
  var BODY_ID = 'xy-offer-card-body';
  var FIELDS = ['name', 'deliverable', 'audience', 'excludes', 'step1', 'step2', 'step3'];
  var SAVE_MS = 250;
  var DEFAULTS = {
    open: true,
    name: '公众号排版与配图原创指南（PDF + 可复制模板）',
    deliverable: '1 份原创排版步骤 PDF、1 套可复制的标题与正文排版模板、1 份配图尺寸对照表',
    audience: '刚开始写公众号、想把排版做得清楚统一的个人作者',
    excludes: '不含任何账号、激活码、代领服务；不含付费软件会员；不代写、不代发布',
    step1: '买家下单后，在闲鱼聊天中发送交付文件链接或附件',
    step2: '附上使用说明，说明如何套用模板和配图尺寸',
    step3: '买家按说明操作后如有疑问，在聊天中答疑一次',
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function ico(name) {
    return global.QuestIcons && QuestIcons.svg ? QuestIcons.svg(name) : '';
  }
  function toast(t) {
    if (global.QuestModal && QuestModal.showToast) QuestModal.showToast(t);
  }
  function str(s) { return String(s == null ? '' : s); }

  function cloneDefaults() {
    return {
      open: DEFAULTS.open !== false,
      name: str(DEFAULTS.name),
      deliverable: str(DEFAULTS.deliverable),
      audience: str(DEFAULTS.audience),
      excludes: str(DEFAULTS.excludes),
      step1: str(DEFAULTS.step1),
      step2: str(DEFAULTS.step2),
      step3: str(DEFAULTS.step3),
    };
  }

  function normalize(src) {
    src = src && typeof src === 'object' && !Array.isArray(src) ? src : {};
    return {
      open: src.open !== false,
      name: str(src.name),
      deliverable: str(src.deliverable),
      audience: str(src.audience),
      excludes: str(src.excludes),
      step1: str(src.step1),
      step2: str(src.step2),
      step3: str(src.step3),
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw == null || raw === '') return cloneDefaults();
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || Array.isArray(o)) return cloneDefaults();
      return normalize(o);
    } catch (_) {
      return cloneDefaults();
    }
  }

  function save(store) {
    var next = normalize(store || cloneDefaults());
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  function formatText(store) {
    store = normalize(store || load());
    return [
      '方案名：' + store.name,
      '交付物：' + store.deliverable,
      '适合谁：' + store.audience,
      '明确不包含什么：' + store.excludes,
      '3 步交付：',
      '步骤 1：' + store.step1,
      '步骤 2：' + store.step2,
      '步骤 3：' + store.step3,
    ].join('\n');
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

  function fieldHtml(store, key, label, kind, rows) {
    var v = esc(store[key]);
    var ctrl = kind === 'input'
      ? '<input type="text" data-xyo-field="' + key + '" autocomplete="off" value="' + v + '" />'
      : '<textarea data-xyo-field="' + key + '" rows="' + (rows || 3) + '">' + v + '</textarea>';
    return '<label class="xy-offer-fld"><span class="xy-offer-fld-head">' + label + '</span>' + ctrl + '</label>';
  }

  function stepHtml(store, key, label) {
    return '<label class="xy-offer-step"><span class="xy-offer-step-lab">' + label + '</span>' +
      '<textarea data-xyo-field="' + key + '" rows="2">' + esc(store[key]) + '</textarea></label>';
  }

  function mount(container) {
    if (!container) return;
    var saveTimer = null;
    var painting = false;

    function storeNow() { return load(); }

    function liveDetails() {
      return container.querySelector('details.xy-offer-card');
    }

    function syncToggle(details) {
      if (!details) return;
      var open = !!details.open;
      var btn = details.querySelector('[data-xyo-act="toggle"]');
      if (btn) {
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? '收起' : '展开';
      }
      var body = details.querySelector('.xy-offer-body');
      if (body) {
        if (open) body.removeAttribute('hidden');
        else body.setAttribute('hidden', '');
      }
    }

    function fillFields(store) {
      store = store || storeNow();
      FIELDS.forEach(function (k) {
        var el = container.querySelector('[data-xyo-field="' + k + '"]');
        if (el) el.value = str(store[k]);
      });
    }

    function readFields() {
      var o = {};
      FIELDS.forEach(function (k) {
        var el = container.querySelector('[data-xyo-field="' + k + '"]');
        o[k] = el ? str(el.value) : '';
      });
      return o;
    }

    function persistFromDom() {
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      var live = liveDetails();
      var next = normalize(readFields());
      next.open = live ? !!live.open : true;
      return save(next);
    }

    function scheduleSave() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        saveTimer = null;
        persistFromDom();
      }, SAVE_MS);
    }

    function onDetailsToggle(e) {
      var d = e.target;
      if (!d || !d.classList || !d.classList.contains('xy-offer-card')) return;
      syncToggle(d);
      if (painting) return;
      var store = storeNow();
      var open = !!d.open;
      if (!!store.open === open) return;
      store.open = open;
      save(store);
    }

    function paint() {
      if (container.querySelector('[data-xyo-field]')) persistFromDom();
      painting = true;
      var store = storeNow();
      var open = store.open !== false;
      container.innerHTML =
        '<details class="cx-details xy-offer-card" data-xianyu-offer-card' + (open ? ' open' : '') + '>' +
          '<summary>' +
            '<span class="xy-offer-sum">' + ico('file') + ' 闲鱼可售方案说明卡' +
              ' <small class="xy-offer-sum-note">免费 · 无需登录 · 只存本机</small></span>' +
            '<button type="button" class="btn btn-sm xy-offer-toggle" data-xyo-act="toggle"' +
              ' aria-expanded="' + (open ? 'true' : 'false') + '"' +
              ' aria-controls="' + BODY_ID + '">' + (open ? '收起' : '展开') + '</button>' +
          '</summary>' +
          '<div class="xy-offer-body" id="' + BODY_ID + '"' + (open ? '' : ' hidden') + '>' +
            fieldHtml(store, 'name', '方案名', 'input') +
            fieldHtml(store, 'deliverable', '交付物', 'textarea', 3) +
            fieldHtml(store, 'audience', '适合谁', 'textarea', 2) +
            '<label class="xy-offer-fld">' +
              '<span class="xy-offer-fld-head">明确不包含什么</span>' +
              '<textarea data-xyo-field="excludes" rows="3">' + esc(store.excludes) + '</textarea>' +
              '<span class="xy-offer-redline">本卡不包含账号、激活码、代领，也不代开任何会员。</span>' +
            '</label>' +
            '<div class="xy-offer-fld xy-offer-steps">' +
              '<span class="xy-offer-fld-head">3 步交付</span>' +
              stepHtml(store, 'step1', '步骤 1') +
              stepHtml(store, 'step2', '步骤 2') +
              stepHtml(store, 'step3', '步骤 3') +
            '</div>' +
            '<div class="tool-actions xy-offer-actions">' +
              '<button type="button" class="btn btn-sm btn-primary" data-xyo-act="copy">复制一页说明</button>' +
              '<button type="button" class="btn btn-sm" data-xyo-act="reset">恢复默认示例</button>' +
            '</div>' +
            '<p class="xy-offer-foot">只卖原创教程、模板和方案；只存本机浏览器，不上传；不承诺收益。</p>' +
          '</div></details>';
      fillFields(store);
      var details = liveDetails();
      if (details) {
        details.addEventListener('toggle', onDetailsToggle);
        syncToggle(details);
      }
      painting = false;
    }

    paint();

    if (container.getAttribute('data-xyo-bound') === '1') {
      return container.querySelector('details.xy-offer-card');
    }
    container.setAttribute('data-xyo-bound', '1');

    container.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d || !d.classList || !d.classList.contains('xy-offer-card')) return;
      if (!container.contains(d)) return;
      syncToggle(d);
      if (painting) return;
      var store = storeNow();
      var open = !!d.open;
      if (!!store.open === open) return;
      store.open = open;
      save(store);
    }, true);

    function applyOpen(details, nextOpen) {
      if (!details) return;
      details.open = !!nextOpen;
      syncToggle(details);
      setTimeout(function () {
        if (details.isConnected && !!details.open !== !!nextOpen) details.open = !!nextOpen;
        if (details.isConnected) syncToggle(details);
      }, 0);
    }

    container.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-xyo-act]') : null;
      if (btn && container.contains(btn)) {
        var act = btn.getAttribute('data-xyo-act');
        if (act === 'toggle') {
          e.preventDefault();
          e.stopPropagation();
          var d = liveDetails();
          if (d) applyOpen(d, !d.open);
          return;
        }
        e.preventDefault();
        if (act === 'copy') {
          var stored = persistFromDom();
          copyText(formatText(stored)).then(function (ok) { if (ok) toast('已复制'); });
          return;
        }
        if (act === 'reset') {
          function doReset() {
            var live = liveDetails();
            var next = cloneDefaults();
            next.open = live ? !!live.open : true;
            save(next);
            fillFields(next);
            toast('已恢复默认示例');
          }
          if (global.QuestModal && typeof QuestModal.confirmAsk === 'function') {
            QuestModal.confirmAsk('恢复默认示例？当前填写会被替换。', doReset, {
              title: '恢复默认示例',
              okLabel: '恢复',
            });
            return;
          }
          doReset();
        }
        return;
      }
      var sum = e.target && e.target.closest ? e.target.closest('summary') : null;
      if (!sum || !container.contains(sum)) return;
      var details = sum.parentElement;
      if (!details || !details.classList || !details.classList.contains('xy-offer-card')) return;
      e.preventDefault();
      applyOpen(details, !details.open);
    }, true);

    container.addEventListener('input', function (e) {
      var el = e.target;
      if (!el || !el.getAttribute || !el.getAttribute('data-xyo-field')) return;
      if (!container.contains(el)) return;
      scheduleSave();
    });

    return container.querySelector('details.xy-offer-card');
  }

  global.QuestXianyuOfferCard = {
    mount: mount,
    load: load,
    save: save,
    DEFAULTS: DEFAULTS,
    STORE_KEY: STORE_KEY,
    formatText: formatText,
  };
})(typeof window !== 'undefined' ? window : globalThis);
