// 关键词仅在用户确认目标并保存时写入本机，输入不进入网址。
(function () {
  const byId = id => document.getElementById(id);

  function keywordBoard(form) {
    const items = new Map();
    const fields = form.elements;
    const status = form.querySelector('[role=status]');
    const list = byId('kw-list');
    byId('formula').textContent = QuestTools.FORMULA;

    const saveForm = byId('kw-save-results');
    const destination = saveForm.elements.destination;
    const feedback = saveForm.querySelector('[role=status]');
    const next = byId('kw-continue');
    const requested = new URLSearchParams(location.search).get('site');
    const root = document.body.dataset.root;

    function syncTargets() {
      const sites = QuestSave.loadSave().sites.items;
      const selected = requested === null ? destination.value : 'site:' + requested;
      destination.replaceChildren(new Option('请选择保存位置', ''), new Option('个人选词练习板', 'board'),
        ...sites.map(site => new Option('项目 · ' + site.name, 'site:' + site.id)));
      destination.value = selected;
      destination.disabled = requested !== null;
      if (requested !== null && !destination.value) {
        feedback.textContent = '本机找不到此项目，无法写入。请返回工作台选择站点。';
      }
      saveForm.querySelector('button').disabled = requested !== null && !destination.value;
    }
    syncTargets();
    window.addEventListener('pageshow', syncTargets);
    window.addEventListener('storage', syncTargets);
    destination.onchange = () => { feedback.textContent = ''; next.hidden = true; };
    saveForm.onsubmit = event => {
      event.preventDefault();
      const state = QuestSave.loadSave();
      const board = destination.value === 'board';
      const site = state.sites.items.find(s => 'site:' + s.id === destination.value);
      if (!items.size || (!board && !site)) { syncTargets(); return; }
      for (const [key, item] of items) {
        const {kw, big, weak, vol, intent, observation} = item;
        if (site) {
          QuestTools.addCandidate(site, kw, {research:{big, weak, vol, intent, observation}});
        } else {
          const prev = state.keywords.items.find(row => row.kw.toLowerCase() === key);
          if (prev) Object.assign(prev, {big, weak, vol, intent});
          else state.keywords.items.push(QuestTools.newKeyword({kw, big, weak, vol, intent, src:'其它'}));
        }
      }
      try { QuestSave.saveSave(state); }
      catch { feedback.textContent = '未能保存，请检查本机浏览器的存储权限。'; return; }
      feedback.textContent = '已将 ' + items.size + ' 个候选词保存到「' + (site ? site.name : '个人选词练习板') + '」，原备注和主词不变。';
      next.href = root + 'app.html' + (site ? '?site=' + encodeURIComponent(site.id) : '') + '#war-keywords';
      next.textContent = site ? '查看候选词并选定主词 →' : '打开个人选词练习板 →';
      next.hidden = false;
    };

    function draw() {
      saveForm.hidden = !items.size;
      destination.onchange();
      syncTargets();
      list.replaceChildren();
      byId('kw-empty').hidden = items.size > 0;
      for (const [key, item] of [...items].sort((a,b) => b[1].score - a[1].score)) {
        const row = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = item.kw;
        const score = document.createElement('b');
        score.textContent = item.score + ' · ' + QuestTools.label(item.score)[1];
        const remove = document.createElement('button');
        remove.className = 'quiet';
        remove.textContent = '移除';
        remove.setAttribute('aria-label', '移除 ' + item.kw);
        remove.onclick = () => {
          items.delete(key);
          draw();
          status.textContent = '已移除 ' + item.kw;
          fields.kw.focus();
        };
        const explanation = document.createElement('small');
        explanation.textContent = item.observation;
        row.append(name, score, remove, explanation);
        list.append(row);
      }
    }

    byId('kw-example').onclick = () => {
      const example = {kw:'coffee timer', big:2, weak:4, vol:'100-1k', intent:'tool'};
      for (const key in example) fields[key].value = example[key];
      status.textContent = '示例为假设数据，请替换成自己的观察。';
    };
    form.onsubmit = event => {
      event.preventDefault();
      const entry = Object.fromEntries(new FormData(form));
      entry.kw = entry.kw.trim();
      if (!entry.kw) {
        status.textContent = '请填写候选词。';
        fields.kw.focus();
        return;
      }
      if (Number(entry.big) + Number(entry.weak) > 10) {
        status.textContent = '两类合计不能超过 10 条。重复结果只归一类。';
        fields.weak.focus();
        return;
      }
      const key = entry.kw.toLowerCase();
      const observation = '大站 ' + entry.big + ' · 论坛或新站 ' + entry.weak + ' · 月搜索量 ' +
        fields.vol.selectedOptions[0].text + ' · ' + fields.intent.selectedOptions[0].text;
      const score = QuestTools.score(entry);
      items.set(key, {...entry, observation, score});
      draw();
      window.QuestPilot?.record('keyword_score');
      form.reset();
      status.textContent = entry.kw + ' 得 ' + score + ' 分。当前共 ' + items.size + ' 个候选词。';
      fields.kw.focus();
    };
    form.hidden = false;
  }

  function snippet(form) {
    const source = byId('seo-source');
    const copy = byId('seo-copy');
    const message = byId('seo-message');
    const fields = form.elements;
    const encode = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    function update() {
      const title = fields.headline.value.trim();
      const desc = fields.description.value.trim();
      const keyword = fields.keyword.value.trim().toLowerCase();
      const url = fields.url.value.trim();
      const notes = [];
      let path = 'example.com';
      if (url) {
        try {
          const parsed = new URL(url);
          if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw Error();
          path = parsed.host + parsed.pathname;
        } catch { notes.push('请填不含账号密码的 HTTP 或 HTTPS 网址。'); }
      }
      byId('seo-url').textContent = path;
      byId('seo-title').textContent = title || '你的页面标题';
      byId('seo-desc').textContent = desc || '输入描述，预览访客能看到的内容。';
      const a = Array.from(title).length, b = Array.from(desc).length;
      byId('seo-count').textContent = '标题 ' + a + ' / 60 字符　描述 ' + b + ' / 160 字符';
      if (!title || !desc) notes.push('填好标题和描述后即可复制。');
      if (a > 60 || b > 160) notes.push('文案较长，建议把重点前移。');
      if (keyword && title && !title.toLowerCase().includes(keyword)) notes.push('标题未包含主词。');
      if (keyword && desc && !desc.toLowerCase().includes(keyword)) notes.push('描述未包含主词。');
      byId('seo-feedback').textContent = notes.join(' ') || '文案已就绪，请核对实际页面。';
      source.value = title && desc ? '<title>' + encode(title) + '</title>\n<meta name="description" content="' + encode(desc) + '">' : '';
      copy.disabled = !source.value;
      message.textContent = '';
    }
    form.onsubmit = event => event.preventDefault();
    const drafts = byId('seo-draft');
    function fillDraft() {
      const chosen = drafts.selectedOptions[0];
      if (!chosen?.value) return;
      fields.keyword.value = 'stacked discount calculator';
      fields.url.value = '';
      fields.headline.value = chosen.dataset.headline;
      fields.description.value = chosen.dataset.description;
      update();
    }
    drafts.onchange = fillDraft;
    const example = new URLSearchParams(location.search).get('example');
    if (['original','revision'].includes(example)) {
      drafts.value = example;
      fillDraft();
    }
    form.oninput = event => {
      if (event.target !== drafts) drafts.value = '';
      update();
    };
    form.onreset = () => setTimeout(update, 0);
    byId('seo-example').onclick = () => {
      drafts.value = '';
      fields.keyword.value = 'coffee timer';
      fields.url.value = 'https://example.com/timer/';
      fields.headline.value = 'Coffee Timer — Time Your Pour-Over';
      fields.description.value = 'Use this free coffee timer to track bloom, pour and brew time for a balanced cup.';
      update();
    };
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(source.value);
        window.QuestPilot?.record('seo_copy');
        message.textContent = '已复制，粘贴到页面的 head 中即可。';
      } catch {
        source.focus();
        source.select();
        message.textContent = '已选中 HTML，请手动复制。';
      }
    };
    form.hidden = false;
    update();
  }

  if (byId('compare-keywords')) keywordBoard(byId('compare-keywords'));
  if (byId('seo-editor')) snippet(byId('seo-editor'));
})();
