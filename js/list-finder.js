(function (global) {
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // Reading filters belong to the view, never to the user's project or backup.
  var queries = Object.create(null);
  function matches(it, key, extra) {
    var q = queries[key];
    if (!q) return true;
    var sources = (it.sources || []).map(function (s) { return [s.title, s.publisher, s.url].join(' '); });
    return [it.name, it.title, it.type, it.fit, it.why, it.summary, it.source_url].concat(it.tags || [], sources, extra || [])
      .join(' ').toLowerCase().includes(q.toLowerCase());
  }
  function finder(key, stamp, found, total, filtered, countId) {
    return '<form class="rank-finder" role="search" aria-label="在当前列表中查找">' +
      '<label><b>查找条目</b><input type="search" name="term" placeholder="' + (key === 'directory' ? '如：选词' : '名称、用途或来源') + '" maxlength="120" value="' + esc(queries[key]) + '"></label>' +
      '<button class="btn btn-sm" type="submit">查找</button>' +
      (filtered || queries[key] ? '<button class="btn btn-sm btn-ghost" type="button" data-clear-finder>清除筛选</button>' : '') +
      '<small id="' + esc(countId || 'rank-count') + '" role="status">' + esc(stamp) + ' · 显示 ' + found + ' / ' + total + ' 条</small></form>';
  }
  function bindFinder(root, key, repaint, reset) {
    var form = root.querySelector('.rank-finder');
    if (!form) return;
    function update(value) {
      queries[key] = value.trim();
      repaint();
      var input = root.querySelector('.rank-finder input');
      if (input) input.focus();
    }
    form.onsubmit = function (event) { event.preventDefault(); update(form.elements.term.value); };
    var clear = form.querySelector('[data-clear-finder]');
    if (clear) clear.onclick = function () { if (reset) reset(); update(''); };
  }
  global.QuestListFinder = { matches: matches, html: finder, bind: bindFinder, active: function (key) { return !!queries[key]; } };
})(window);
