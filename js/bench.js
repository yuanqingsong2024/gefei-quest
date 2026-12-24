// 公开工具只在页面内计算，不把输入传入地址栏或项目存档。
(function () {
  const byId = id => document.getElementById(id);

  function keywordBoard(form) {
    const items = new Map();
    const fields = form.elements;
    const status = form.querySelector('[role=status]');
    const list = byId('kw-list');
    byId('formula').textContent = QuestTools.FORMULA;

    function draw() {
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
      items.set(key, {kw:entry.kw, observation, score});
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
