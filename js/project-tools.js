// 项目工具只写 sites.items 中由 URL 指定的一个站点；不借用旧实操助手的草稿。
(function () {
  const titles = {keywords:'项目选词', kit:'项目建页', publish:'记录上线地址', share:'项目分发', analytics:'项目数据', review:'项目周复盘'};
  const routes = {keywords:'war-keywords', kit:'war-kit', publish:'war-publish', share:'war-share', analytics:'me-analytics', review:'work-review'};
  const isRoute = hash => Object.values(routes).includes(hash);
  const active = hash => isRoute(hash) && new URLSearchParams(location.search).has('site');
  const href = (id, view) => 'app.html?site=' + encodeURIComponent(id) + '#' + routes[view];
  const esc = value => QuestNav.esc(String(value ?? ''));
  const primary = 'btn btn-primary btn-sm';
  function render(root, view, site, update) {
    if (!site) {
      root.innerHTML = '<section class="block glass tool-card"><h2>找不到这个项目</h2><p>此链接没有对应的本机记录，不会写入其他站点。</p><a href="app.html#work">返回工作台</a></section>';
      return;
    }
    const query = '?site=' + encodeURIComponent(site.id);
    const checklist = 'toolbox/launch-checklist/index.html' + query;
    const guide = view === 'keywords' ? 'choose-keyword' : view === 'kit' ? 'first-preview' : 'publish-static';
    root.innerHTML = '<div class="tool-wrap project-editor"><section class="block glass tool-card"><a href="app.html' + query + '#work">← 返回项目工作台</a><h2>当前项目：' + esc(site.name) + '</h2><nav aria-label="项目步骤">' +
      ['keywords','kit','publish','check','share','analytics','review'].map(key => key === 'check'
        ? '<a href="' + checklist + '">上线验收</a>'
        : '<a href="' + href(site.id,key) + '"' + (key === view ? ' aria-current="step"' : '') + '>' + titles[key] + '</a>').join('') +
      '</nav></section><section class="block glass tool-card" id="project-step"></section>' +
      (['keywords','kit','publish'].includes(view) ? '<a href="guides/' + guide + '/index.html' + query + '">阅读这一步的教程 →</a>' : '') + '</div>';
    const body = root.querySelector('#project-step');
    const $ = sel => body.querySelector(sel);
    function change(fn) { const next = update(fn); if (next) site = next; return !!next; }
    if (view === 'keywords') {
      body.innerHTML = '<h3>比较候选词</h3><p class="hint">记下读者会搜索的词，以及你在搜索结果里看到的需求。选中的主词会带入本站草稿。</p><form class="form-grid"><label class="fld"><span>候选词</span><input name="word" required maxlength="150"></label><label class="fld"><span>比较依据（选填）</span><input name="note" maxlength="500"></label><div><button class="' + primary + '">加入候选</button></div></form><p role="status"></p><ul class="project-words"></ul><a href="' + href(site.id,'kit') + '">继续建页 →</a>';
      function list() {
        $('[role=status]').textContent = '本站主词：' + (site.kw || '尚未选定');
        $('ul').innerHTML = (site.candidates || []).map((item,i) => '<li><div><strong>' + esc(item.word) + '</strong><small>' + esc(item.note) + '</small></div><button type="button" class="btn btn-sm" data-pick="' + i + '"' + (site.kw === item.word ? ' disabled' : '') + '>' + (site.kw === item.word ? '当前主词' : '设为主词') + '</button><button type="button" class="btn btn-sm" data-remove="' + i + '"' + (site.kw === item.word ? ' disabled title="请先改选主词"' : '') + '>移除</button></li>').join('');
      }
      $('form').onsubmit = event => {
        event.preventDefault();
        const form = event.currentTarget, word = form.elements.word.value.trim(), note = form.elements.note.value.trim();
        if (!word) return;
        if (change(s => {
          const rows = s.candidates || (s.candidates = []);
          const old = rows.find(x => x.word.toLowerCase() === word.toLowerCase());
          if (old) { if (note) old.note = note; } else rows.push({word,note});
        })) { form.reset(); list(); form.elements.word.focus(); }
      };
      $('ul').onclick = event => {
        const btn = event.target.closest('button');
        if (!btn) return;
        const pick = btn.hasAttribute('data-pick'), item = site.candidates[Number(pick ? btn.dataset.pick : btn.dataset.remove)];
        if (change(s => {
          if (!s.candidates?.some(x => x.word === item.word)) return;
          if (pick) s.kw = item.word;
          else if (s.kw !== item.word) s.candidates = s.candidates.filter(x => x.word !== item.word);
        })) list();
      };
      list();
    } else if (view === 'kit') {
      const draft = site.pageDraft || {};
      body.innerHTML = '<h3>编辑页面草稿</h3><p class="hint">本站主词：' + esc(site.kw || '尚未选定') + ' · <a href="' + href(site.id,'keywords') + '">修改主词</a></p><div class="form-grid"><label class="fld fld-wide"><span>一句英文介绍</span><textarea name="intro" rows="3" maxlength="1200">' + esc(draft.intro) + '</textarea></label><label class="fld"><span>页面模板</span><select name="template">' + QuestTools.TEMPLATES.map(t => '<option value="' + t.id + '"' + (draft.template === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select></label><label class="fld"><span>部署基址（正式包必填，保留子目录）</span><input name="domain" value="' + esc(draft.domain ?? (site.publicUrl || site.domain)) + '"></label><label class="fld"><span>公开联系邮箱（选填）</span><input name="email" type="email" value="' + esc(draft.email) + '"></label></div><p role="status"></p><div class="tool-actions"><button type="button" class="' + primary + '" id="project-zip">下载练习草稿 ZIP</button><button type="button" class="btn btn-sm" id="project-release">生成正式发布包</button><a href="' + href(site.id,'publish') + '">部署后记录网址 →</a></div><details><summary>预览生成的首页</summary><iframe class="wb-preview" sandbox title="项目草稿预览"></iframe></details>';
      function model() { return {keyword:site.kw,domain:site.publicUrl || site.domain,...site.pageDraft}; }
      function sync() {
        const ready = !!(site.kw && site.pageDraft?.intro?.trim());
        $('#project-zip').disabled = !ready;
        $('#project-release').disabled = !ready || !QuestTools.deployBase(model().domain);
        $('[role=status]').textContent = ready ? '草稿已保存在本机。下载不会发布网站。' : '选定主词并填写介绍后即可下载。';
        if ($('details').open) $('iframe').srcdoc = QuestTools.files(model())[0].text;
      }
      for (const field of body.querySelectorAll('[name]')) {
        field.addEventListener(field.tagName === 'SELECT' ? 'change' : 'input', () => {
          if (change(s => { (s.pageDraft ||= {})[field.name] = field.value; })) sync();
        });
      }
      $('details').ontoggle = sync;
      function download(release) {
        const kit = model();
        if (release && !QuestTools.deployBase(kit.domain)) return;
        QuestTools.download(QuestTools.gen(kit).slug + (release ? '-release.zip' : '-draft.zip'), QuestTools.makeZip(QuestTools.files(kit)));
      }
      $('#project-zip').onclick = () => download(false);
      $('#project-release').onclick = () => download(true);
      sync();
    } else if (['share','analytics','review'].includes(view)) {
      const week = QuestWork.currentWeek();
      const report = () => (site.weeklyNotes || []).find(r => r.week === week) || {};
      const field = (label,input) => '<label class="fld"><span>' + label + '</span>' + input + '</label>';
      const latest = QuestWork.stats28({...QuestApp.get(), imports:QuestApp.get().imports || []},site);
      const stats = latest ? esc(latest.src) + '：点击 ' + (latest.clicks ?? "未提供") + '，曝光 ' + (latest.imp ?? "未提供") : '暂无本站数据';
      let inputs, hint, button;
      if (view === 'share') {
        hint = '发出帖子后再登记。复制文案、浏览平台不会计入项目进度。';
        inputs = field('发布渠道','<input name="channel" required maxlength="80">') + field('已发布的帖子网址','<input name="url" type="url" required maxlength="2000">');
        button = '保存分发记录';
      } else if (view === 'analytics') {
        hint = stats + '。只需填一项，空白保留原值。要记录零收入，请填 0。';
        inputs = field('月份','<input type="month" name="month" required>') +
          [['clicks','点击'],['imp','曝光'],['usd','收入 USD'],['cny','收入 CNY']].map(([key,label],i) =>
            field(label,'<input type="number" min="0" step="' + (i < 2 ? '1' : '0.01') + '" max="90071992547409" name="' + key + '">')).join('');
        button = '保存本站数据';
      } else {
        const prior = report();
        hint = '本周起始日：' + week + '。' + stats + '。这份复盘只属于当前项目。';
        inputs = field('本周观察','<textarea name="did" required maxlength="2000">' + esc(prior.did) + '</textarea>') + field('下周要验证的一件事','<textarea name="next" required maxlength="1000">' + esc(prior.next) + '</textarea>');
        button = '保存本站复盘';
      }
      body.innerHTML = '<h3>' + titles[view] + '</h3><p class="hint">' + hint + '</p><form class="form-grid">' + inputs + '<div><button class="' + primary + '">' + button + '</button></div></form><p role="status"></p><ul class="project-words"></ul>';
      function history() {
        const lines = view === 'share' ? (site.distributions || []).slice().reverse().map(r => r.channel + ' · ' + r.url)
          : view === 'analytics' ? (site.logs || []).slice().sort((a,b) => b.month.localeCompare(a.month)).map(r => r.month + ' · 点击 ' + (r.clicks ?? "未提供") + ' / 曝光 ' + (r.imp ?? "未提供") + ' / USD ' + (r.usd ?? "未提供") + ' / CNY ' + (r.cny ?? "未提供"))
          : (site.weeklyNotes || []).slice().sort((a,b) => b.week.localeCompare(a.week)).map(r => r.week + ' · ' + r.did + ' → ' + r.next);
        $('ul').innerHTML = lines.map(t => '<li>' + esc(t) + '</li>').join('');
      }
      let baseline = JSON.stringify(report());
      if (view === 'review') {
        const form = $('form');
        form.keepDraft = fresh => {
          const local = [form.elements.did, form.elements.next];
          if (!local.some(el => el.value !== el.defaultValue)) return false;
          const target = fresh.sites.items.find(s => s.id === site.id);
          const latest = target?.weeklyNotes?.find(n => n.week === week) || {};
          if (!target || JSON.stringify(latest) !== baseline) {
            $('[role=status]').textContent = target ? '本周记录在另一页已更新。提交时请选择要保留的版本。' : '项目已移除，请先复制草稿。';
            if (target && !body.querySelector('[data-load-remote]')) {
              const load = document.createElement('button');
              load.type = 'button'; load.className = 'btn btn-sm'; load.dataset.loadRemote = '';
              load.textContent = '载入另一页版本'; load.onclick = () => {
                if (window.confirm('放弃当前未保存的输入，载入最新保存的复盘？')) location.reload();
              };
              form.after(load);
            }
          }
          return true;
        };
      }
      history();
      $('form').onsubmit = event => {
        event.preventDefault();
        const form = event.currentTarget, v = Object.fromEntries(new FormData(form));
        if (view !== 'analytics' && Object.values(v).some(t => !t.trim())) { $('[role=status]').textContent = '请填完必填项。'; return; }
        if (view === 'share') {
          let url;
          try { url = new URL(v.url); } catch {}
          if (!url || !['https:','http:'].includes(url.protocol) || url.username || url.password) { $('[role=status]').textContent = '请输入不含账号密码的 HTTP 或 HTTPS 帖子网址。'; return; }
          if (!change(s => {
            const rows = s.distributions ||= [];
            if (!rows.some(r => r.url === url.href && r.channel === v.channel.trim())) rows.push({at:new Date().toISOString(),channel:v.channel.trim(),url:url.href});
          })) return;
          form.reset();
        } else if (view === 'analytics') {
          const fields = ['clicks','imp','usd','cny'].filter(k => v[k].trim());
          if (!fields.length) { $('[role=status]').textContent = '请至少填写一项流量或收入。'; return; }
          if (!change(s => {
            const rows = s.logs ||= [];
            const row = rows.find(r => r.month === v.month);
            const data = {month:v.month};
            for (const k of fields) data[k] = Number(v[k]);
            if (row) Object.assign(row,data); else rows.push(data);
          })) return;
          for (const k of fields) form.elements[k].value = '';
          $('p.hint').textContent = v.month + ' 台账已更新，留空的指标和备注未改动。';
        } else {
          if (!change(s => {
            const rows = s.weeklyNotes ||= [], row = rows.find(r => r.week === week);
            if (JSON.stringify(row || {}) !== baseline && !window.confirm('同一项目的本周复盘已更新。确定用本页草稿替换？取消保留输入，可复制后刷新查看新版。')) return false;
            const note = {week, did:v.did.trim(), next:v.next.trim()};
            if (row) Object.assign(row,note); else rows.push(note);
            baseline = JSON.stringify(row || note);
          })) return;
          body.querySelector('[data-load-remote]')?.remove();
          for (const el of form.querySelectorAll('textarea')) el.defaultValue = el.value;
        }
        history();
        $('[role=status]').textContent = '已保存到「' + site.name + '」。';
      };
    } else {
      body.innerHTML = '<h3>登记已部署的网址</h3><p>先下载本站 ZIP 并部署到托管平台。用另一台设备打开后再记录；此操作本身不会发布或联网验证。</p><form class="form-grid"><label class="fld fld-wide"><span>公开页面完整网址</span><input name="url" type="url" required placeholder="https://example.com/my-tool/" value="' + esc(site.publicUrl) + '"></label><div><button class="' + primary + '">确认已访问并保存</button></div></form><p role="status"></p><a href="' + checklist + '">打开本站上线清单 →</a>';
      $('form').onsubmit = event => {
        event.preventDefault();
        const input = event.currentTarget.elements.url;
        let url;
        try { url = new URL(input.value.trim()); } catch {}
        if (!url || !['https:','http:'].includes(url.protocol) || url.username || url.password) { $('[role=status]').textContent = '请输入不含账号密码的 HTTP 或 HTTPS 网址。'; return; }
        if (change(s => {
          s.publicUrl = url.href; s.domain = url.host;
          if (!['暂停','已收录','有点击','有收入'].includes(s.status)) s.status = '已上线';
          if (!s.launch) s.launch = new Date().toLocaleDateString('sv-SE');
        })) $('[role=status]').textContent = '已记入本站。接下来核对上线清单。';
      };
    }
  }
  window.QuestProjectTools = {isRoute, active, href, title:view => titles[view], render};
})();
