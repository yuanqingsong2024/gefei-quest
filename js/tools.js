/** Phase 9 · 实操工具：站一实操助手 #war-kit · 选词练习板 #war-keywords · 站点台账 #me-sites
 *  数据仅存本机 localStorage（save.kit / save.keywords / save.sites，均为追加字段） */
(function (global) {
  var I = function (n) { return global.QuestIcons.svg(n); };
  function navI(hash, fallback) {
    var Nv = global.QuestNav;
    if (hash && Nv && Nv.iconName && Nv.iconName(hash)) return Nv.iconFor(hash);
    return I(fallback || 'compass');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  var PRIV = '<p class="tool-privacy">' + I('lock') + '所有内容只保存在当前浏览器，不会上传；换设备请在「我的进度」导出存档。</p>';

  /* ---------- 起步模板（存档只追加 kit.template / kit.templateDone） ---------- */
  var TEMPLATES = [
    { id: 'basic', name: '单页介绍', desc: '一页讲清是什么、怎么用、关于和隐私。', icon: 'file' },
    { id: 'tool', name: '在线工具站', desc: '工具框、使用步骤和常见问题。', icon: 'wrench' },
    { id: 'compare', name: '对比/评测页', desc: '对比表、优缺点和结论，以官网为准。', icon: 'list' },
    { id: 'glossary', name: '术语表/词汇站', desc: 'A–Z 跳转和围绕主词的词条卡。', icon: 'book' },
  ];
  const tools = global.QuestSiteTemplates?.templates || [];
  const builder = global.QuestSiteBuilder;
  TEMPLATES.push(...tools,builder.toolbox);
  function toolFor(kit) {
    return kit?.template === 'toolbox' ? builder.toolbox : tools.find(t => t.id === kit?.template);
  }
  // The four original layouts share one draft. Each functional tool keeps its own copy.
  function switchTemplate(kit, id) {
    const from = toolFor(kit)?.id || 'classic';
    if (id === 'toolbox' && from !== 'toolbox') {
      kit.lastSingle = templateId(kit);
      if (!Array.isArray(kit.toolIds) && from !== 'classic') {
        kit.toolIds = [from, from === 'json' ? 'words' : 'json'];
      }
    }
    kit.template = id;
    const to = toolFor(kit)?.id || 'classic';
    if (from === to) return;
    kit.copies = {...kit.copies, [from]: {keyword:kit.keyword || '', intro:kit.intro || ''}};
    const copy = kit.copies[to];
    kit.keyword = typeof copy?.keyword === 'string' ? copy.keyword : '';
    kit.intro = typeof copy?.intro === 'string' ? copy.intro : '';
  }
  function templateId(kit) {
    var id = kit && kit.template;
    return TEMPLATES.some(t => t.id === id) ? id : 'basic';
  }
  function templateMeta(kit) {
    var id = templateId(kit);
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
    return TEMPLATES[0];
  }

  /* ---------- 存档默认值（旧存档缺字段时补齐） ---------- */
  function ensure(state) {
    var k = state.kit || {};
    var checks = k.checks && typeof k.checks === 'object' ? k.checks : {};
    var next = { keyword: k.keyword || '', intro: k.intro || '', domain: k.domain || '', email: k.email || '', checks: checks };
    Object.keys(k).forEach(function (key) { if (!Object.prototype.hasOwnProperty.call(next, key)) next[key] = k[key]; });
    next.template = templateId(k);
    next.templateDone = !!k.templateDone;
    state.kit = next;
    var w = state.keywords || {};
    state.keywords = { items: Array.isArray(w.items) ? w.items : [], s2Target: w.s2Target || '', sort: w.sort || 'score', filter: w.filter || 'all' };
    var s = state.sites || {};
    state.sites = { items: Array.isArray(s.items) ? s.items : [] };
    return state;
  }

  /* ---------- 站一实操助手 ---------- */
  function slugify(t) { return String(t || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  function cleanDomain(d) { return String(d || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase(); }
  function deployBase(value) {
    const raw = String(value || '').trim();
    if (!raw || /[\\\s?#]/.test(raw)) return '';
    try {
      const u = new URL(raw.includes('://') ? raw : 'https://' + raw);
      if (!['https:', 'http:'].includes(u.protocol) || !u.hostname.includes('.') || u.username || u.password ||
          u.hostname === 'yourbrand.example') return '';
      return u.href.replace(/\/+$/, '') + '/';
    } catch (_) { return ''; }
  }
  const publicHost = builder.publicHost;
  function pagesSuggestion(value) {
    const match = /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]+)\/?$/i.exec(String(value || '').trim());
    if (!match) return '';
    const host = match[1].toLowerCase() + '.github.io';
    const repo = match[2].replace(/\.git$/i,'');
    if (!repo || /^\.+$/.test(repo)) return '';
    return 'https://' + host + '/' + (repo.toLowerCase() === host ? '' : repo + '/');
  }
  function releaseBase(value) {
    const url=deployBase(value);
    if (!url || /[<>"]|^https:\/{3}|(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)|%2f|%5c/i.test(String(value).trim())) return '';
    const u=new URL(url);
    return u.protocol==='https:' && publicHost(u.hostname) && !/^(www\.)?github\.com$/i.test(u.hostname) && !u.pathname.includes('//') &&
      !/\.(?:html?|php|aspx?|xml|txt|js|css|json|zip)\/$/i.test(u.pathname) ? url : '';
  }
  function toolSite(kit, tool) {
    const design = builder.settings(kit);
    const kw = (kit.keyword || '').trim() || (design.multi && design.brand.trim()) || tool.keyword;
    const intro = (kit.intro || '').trim() || tool.intro;
    const url = releaseBase(kit.domain);
    const email = (kit.email || '').trim();
    const problems = [], fixes=[];
    function fix(label,selector) { fixes.push({label,selector}); }
    if (!url) {
      problems.push('填写实际 HTTPS 部署目录（含子路径，不带文件名、参数或锚点）');
      fix('部署网址','#kit-domain, [name=domain]');
    }
    if (email && (!/^[a-z\d_+-]+(?:\.[a-z\d_+-]+)*@[^@]+$/i.test(email) || !publicHost(email.split('@')[1]))) {
      problems.push('在高级设置中核对公开邮箱或留空');
      fix('公开邮箱','#kit-email, [name=email]');
    }
    const invalidLink=design.links.findIndex(l => !l.valid && !l.inactive);
    if (invalidLink>=0) {
      problems.push('在品牌与导航里补全或删除无效链接');
      fix('导航项 '+(invalidLink+1),'.builder-link[data-index="'+invalidLink+'"] '+(design.links[invalidLink].label.trim()?'[data-url]':'[data-label]'));
    }
    if (design.analytics.error) {
      problems.push(design.analytics.error);
      fix(design.analytics.field==='measurement'?'GA4 衡量 ID':'搜索验证','[data-track="'+design.analytics.field+'"]');
    }
    const {adsense,groups,errors}=design.offers;
    if (errors.length) {
      problems.push('在网站变现中补全或关闭「'+errors.join('、')+'」');
      if (adsense.error) fix('AdSense',adsense.field==='publisher'?'[data-publisher]':'[data-ads-privacy]');
      for (const {type,rows} of groups) rows.forEach(({error,data,field},i)=>{
        if (!error) return;
        const key=!data.title.trim()?'title':data.auto?field:'url';
        fix(type.name+(rows.length>1?' '+(i+1):''),'[data-offer="'+type.key+'"] [data-offer-index="'+i+'"] [data-offer-field="'+key+'"]');
      });
    }
    const brand = design.brand.trim();
    const title = brand && !kw.toLowerCase().includes(brand.toLowerCase()) ? kw + ' · ' + brand : kw;
    problems.push(...builder.checkPages(design,title,intro));
    for (const {tool,seo,content} of design.items) {
      const parent='[data-seo-id="'+tool.id+'"] ';
      if (seo?.invalid) fix(tool.name+' · '+({slug:'路径',title:'标题',desc:'描述'})[seo.invalid],parent+'[data-seo="'+seo.invalid+'"]');
      if (content.invalid) fix(tool.name+' · 问答',parent+'[data-faq-row="'+content.invalid.index+'"] [data-faq="'+content.invalid.field+'"]');
    }
    const base = problems.length ? '' : url;
    return {kw, h1:kw, title, intro, desc:intro, base, email:base ? email : '', problems, fixes, design,
      domain:base ? new URL(base).hostname : '', slug:slugify(kw).slice(0,80) || tool.id};
  }
  function gen(kit) {
    if (toolFor(kit)) return toolSite(kit, toolFor(kit));
    var kw = (kit.keyword || '').trim() || 'YOURBRAND';
    var intro = (kit.intro || '').trim() || (kw + ' is a simple, free page that helps you get one job done fast.');
    var base = releaseBase(kit.domain) || 'https://yourbrand.example/';
    var domain = new URL(base).hostname;
    var email = (kit.email || '').trim() || 'you@' + domain;
    var title = kw + ' — ' + (intro.length > 40 ? 'simple free guide' : intro.replace(/\.$/, ''));
    if (title.length > 60) title = (kw + ' — simple free guide').slice(0, 60);
    var desc = intro;
    if (desc.length < 120) desc = (desc.replace(/\.?$/, '.') + ' Free, fast and beginner friendly. Learn what ' + kw + ' is and how to use it today.');
    if (desc.length > 160) desc = desc.slice(0, 157).replace(/\s+\S*$/, '') + '...';
    return { base: base, kw: kw, intro: intro, domain: domain, email: email, title: title, desc: desc, h1: kw, slug: slugify(kw) || 'yourbrand' };
  }
  function rules(g, kit) {
    var has = !!(kit.keyword || '').trim(), low = g.kw.toLowerCase();
    if (toolFor(kit)) return [
      {ok:true, t:'已内置交互功能和使用说明，请打开预览试用'},
      {ok:g.title.length <= 60, t:'标题建议不超过 60 字符'},
      {ok:g.desc.length >= 120 && g.desc.length <= 160, t:'描述建议 120–160 字符'},
      {ok:!!g.base, t:g.problems.join('，') || '部署地址与邮箱格式检查通过，请自行确认网址归属'}
    ];
    var list = [
      { ok: g.title.length <= 60 && g.title.toLowerCase().indexOf(low) >= 0 && has, t: 'title ≤60 字符且含主词（' + g.title.length + '/60）' },
      { ok: g.desc.length >= 120 && g.desc.length <= 160, t: 'description 120–160 字符（' + g.desc.length + '）' },
      { ok: has, t: '页面只有 1 个 h1，且就是主词' },
      { ok: !!releaseBase(kit.domain), t: '已填写域名（用于 canonical / sitemap）' },
    ];
    if (templateId(kit) !== 'basic') list.push({ ok: !!kit.templateDone, t: '模板占位内容已替换（tool/compare/glossary 里的 placeholder）' });
    return list;
  }
  function pageHtml(g) {
    var y = new Date().getFullYear();
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
      '<title>' + esc(g.title) + '</title>\n<meta name="description" content="' + esc(g.desc) + '" />\n' +
      '<link rel="canonical" href="' + esc(g.base) + '" />\n<!-- Google Search Console: <meta name="google-site-verification" content="PASTE_CODE_HERE" /> -->\n' +
      '<style>:root{color-scheme:light;--bg:#fafaf8;--card:#fff;--ink:#1c1917;--muted:#57534e;--accent:#0f766e;--line:#e7e5e4}*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink);line-height:1.55}header,main,footer{max-width:720px;margin:0 auto;padding:24px 20px}header{padding-top:48px}h1{margin:0 0 8px;font-size:1.85rem}.tag{color:var(--muted)}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:16px 0}a{color:var(--accent)}nav a{margin-right:14px}footer{color:var(--muted);font-size:.9rem;border-top:1px solid var(--line);margin-top:32px}</style>\n</head>\n<body>\n' +
      '<header>\n<nav aria-label="Primary"><a href="#what">Home</a><a href="#about">About</a><a href="#privacy">Privacy</a></nav>\n<h1>' + esc(g.h1) + '</h1>\n<p class="tag">' + esc(g.intro) + '</p>\n</header>\n<main>\n' +
      '<section class="card" id="what"><h2>What is ' + esc(g.kw) + '?</h2><p><strong>' + esc(g.kw) + '</strong> — ' + esc(g.intro) + '</p></section>\n' +
      '<section class="card"><h2>How to use ' + esc(g.kw) + '</h2><ol><li>Step one: describe it here.</li><li>Step two: keep it short and useful.</li><li>Step three: add a screenshot or example.</li></ol></section>\n' +
      '<section class="card" id="about"><h2>About</h2><p>' + esc(g.kw) + ' is a small independent site. Questions? Email <a href="mailto:' + esc(g.email) + '">' + esc(g.email) + '</a>.</p></section>\n' +
      '<section class="card" id="privacy"><h2>Privacy</h2><p>This static page does not intentionally collect personal data. If analytics or ads are added later, this section will be updated. Contact: ' + esc(g.email) + '.</p></section>\n' +
      '</main>\n<footer><p>&copy; ' + y + ' ' + esc(g.kw) + ' &middot; ' + esc(g.domain) + '</p></footer>\n<!-- Paste GA4 / Microsoft Clarity snippet here -->\n</body>\n</html>\n';
  }
  function robotsTxt(g) { return 'User-agent: *\nAllow: /\n\nSitemap: ' + g.base + 'sitemap.xml\n'; }
  function guideFeed(g) {
    const xml = value => esc(value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''));
    const name = g.design.brand.trim() || g.h1;
    const items = g.design.guides.slice().reverse().map(guide => {
      const url=xml(g.base+guide.path);
      return '<item><title>'+xml(guide.title)+'</title><link>'+url+'</link><guid isPermaLink="true">'+url+'</guid>'+
        '<description>'+xml(guide.desc)+'</description></item>';
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>\n'+
      '<title>'+xml(name)+' image guides</title><link>'+xml(g.base)+'</link><language>en</language>\n'+
      '<atom:link href="'+xml(g.base)+'guides.xml" rel="self" type="application/rss+xml"/>\n'+
      '<description>Step-by-step guides for working with images in your browser.</description>\n'+
      items.join('\n')+'\n</channel></rss>\n';
  }
  function sitemapXml(urls, includeDate=true) {
    const day = new Date().toISOString().slice(0,10);
    const lastmod = includeDate ? '<lastmod>' + day + '</lastmod>' : '';
    const entries = urls.map(url => '  <url><loc>' + esc(url) + '</loc>' + lastmod + '</url>');
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries.join('\n') + '\n</urlset>\n';
  }
  var BASE_STYLE = null;
  function baseStyle() {
    if (BASE_STYLE == null) {
      var m = pageHtml({ kw: '', h1: '', intro: '', email: '', domain: 'x', title: 't', desc: 'd' }).match(/<style>([\s\S]*?)<\/style>/);
      BASE_STYLE = m ? m[1] : '';
    }
    return BASE_STYLE;
  }
  var EXTRA_STYLE = 'h2{font-size:1.25rem;margin:0 0 8px}h3{font-size:1.05rem;margin:14px 0 6px}label{display:block;font-weight:700;margin:10px 0 4px}textarea,input[type=text]{width:100%;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px}button{font:inherit;font-weight:700;background:transparent;color:var(--accent);border:2px solid var(--accent);border-radius:8px;padding:8px 14px;cursor:pointer}output{display:block;margin-top:12px;padding:12px;border:1px dashed var(--line);border-radius:8px;white-space:pre-wrap}table{width:100%;border-collapse:collapse;font-size:.92rem}th,td{border:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}.tbl{overflow-x:auto}.note{border-left:3px solid var(--accent);padding:8px 12px;margin:16px 0}.az{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.az a{display:inline-flex;min-width:2.2rem;min-height:2.2rem;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:8px;text-decoration:none}ul,ol{margin:8px 0;padding-left:1.2rem}details{margin:8px 0;border-top:1px solid var(--line);padding-top:8px}summary{cursor:pointer;font-weight:700}@media (max-width:560px){header,main,footer{padding:20px 14px}table{font-size:.85rem}}';
  function shell(g, nav, main, extraScript) {
    var y = new Date().getFullYear();
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
      '<title>' + esc(g.title) + '</title>\n<meta name="description" content="' + esc(g.desc) + '" />\n' +
      '<link rel="canonical" href="' + esc(g.base) + '" />\n<!-- Google Search Console: <meta name="google-site-verification" content="PASTE_CODE_HERE" /> -->\n' +
      '<style>' + baseStyle() + EXTRA_STYLE + '</style>\n</head>\n<body>\n' +
      '<header>\n<nav aria-label="Primary">' + nav + '</nav>\n<h1>' + esc(g.h1) + '</h1>\n<p class="tag">' + esc(g.intro) + '</p>\n</header>\n<main>\n' +
      main +
      '</main>\n<footer><p>&copy; ' + y + ' ' + esc(g.kw) + ' &middot; ' + esc(g.domain) + '</p></footer>\n' +
      (extraScript || '') +
      '<!-- Paste GA4 / Microsoft Clarity snippet here -->\n</body>\n</html>\n';
  }
  function aboutBlock(g) {
    return '<section class="card" id="about"><h2>About</h2><p>' + esc(g.kw) + ' is a small independent site. Questions? Email <a href="mailto:' + esc(g.email) + '">' + esc(g.email) + '</a>.</p></section>\n';
  }
  function privacyBlock(g) {
    return '<section class="card" id="privacy"><h2>Privacy</h2><p>This static page does not intentionally collect personal data. If analytics or ads are added later, this section will be updated. Contact: ' + esc(g.email) + '.</p></section>\n';
  }
  function toolScript() {
    return '<script>\n' +
      '(function(){\n' +
      'var f=document.getElementById("tool-form");\n' +
      'if(!f)return;\n' +
      'f.addEventListener("submit",function(e){\n' +
      'e.preventDefault();\n' +
      'var text=document.getElementById("tool-text").value;\n' +
      'var note=(document.getElementById("tool-note").value||"").trim();\n' +
      'var words=text.trim()?text.trim().split(/\\s+/).length:0;\n' +
      'var chars=Array.from(text).length;\n' +
      'var msg=(note?note+": ":"")+words+" words, "+chars+" characters.\\nEcho: "+text;\n' +
      'document.getElementById("tool-out").textContent=msg;\n' +
      '});\n' +
      '})();\n' +
      '<' + '/script>\n';
  }
  function toolPage(g) {
    var main = '<section class="card" id="tool"><h2>' + esc(g.kw) + ' tool</h2>' +
      '<p><strong>Placeholder — replace with your tool.</strong> This sample counts words and characters in your browser. Swap this form and the script for the tool you actually ship.</p>' +
      '<form id="tool-form" action="#tool-out">' +
      '<label for="tool-text">Text</label><textarea id="tool-text" name="text" rows="5" placeholder="Paste text here"></textarea>' +
      '<label for="tool-note">Label</label><input id="tool-note" name="note" type="text" placeholder="Optional label" />' +
      '<button type="submit">Count words and characters</button>' +
      '<output id="tool-out" name="result" for="tool-text">Waiting for input.</output>' +
      '</form></section>\n' +
      '<section class="card" id="how"><h2>How to use</h2><ol>' +
      '<li>Replace the placeholder form with your own tool.</li>' +
      '<li>Type or paste text, and add a label if you want one.</li>' +
      '<li>Press the button and read the result in the output box.</li>' +
      '</ol></section>\n' +
      '<section class="card" id="faq"><h2>FAQ</h2>' +
      '<details><summary>Is this the real tool?</summary><p>No. It is a placeholder — replace with your tool before you publish.</p></details>' +
      '<details><summary>Does this page upload what I type?</summary><p>No. The sample script runs only in the browser and does not send the text anywhere.</p></details>' +
      '</section>\n' +
      aboutBlock(g) + privacyBlock(g);
    return shell(g, '<a href="#tool">Tool</a><a href="#how">How to use</a><a href="#faq">FAQ</a><a href="#about">About</a><a href="#privacy">Privacy</a>', main, toolScript());
  }
  function comparePage(g) {
    var opts = ['Option A — placeholder', 'Option B — placeholder', 'Option C — placeholder'];
    var rows = [
      ['Price', '\u2014', 'check official site', '\u2014'],
      ['Best for', 'check official site', '\u2014', 'check official site'],
      ['Main feature', '\u2014', 'check official site', '\u2014'],
      ['Limits', 'check official site', '\u2014', '\u2014'],
      ['Support', '\u2014', '\u2014', 'check official site'],
    ];
    var head = '<tr><th scope="col">Criteria</th>' + opts.map(function (n) { return '<th scope="col">' + esc(n) + '</th>'; }).join('') + '</tr>';
    var body = rows.map(function (r) {
      return '<tr><th scope="row">' + esc(r[0]) + '</th>' + r.slice(1).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>';
    }).join('');
    var pros = opts.map(function (n) {
      return '<h3>' + esc(n) + '</h3><p>Pros</p><ul><li>placeholder \u2014 replace with a real advantage you checked</li></ul><p>Cons</p><ul><li>placeholder \u2014 replace with a real drawback you checked</li></ul>';
    }).join('');
    var date = new Date().toISOString().slice(0, 10);
    var main = '<section class="card" id="compare"><h2>Compare options</h2><p>A placeholder comparison for <strong>' + esc(g.kw) + '</strong>. Replace every cell before you publish. Nothing here is a real price or score.</p>' +
      '<div class="tbl"><table><caption>Placeholder comparison for ' + esc(g.kw) + '</caption><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div></section>\n' +
      '<section class="card" id="pros"><h2>Pros and cons</h2>' + pros + '</section>\n' +
      '<section class="card" id="verdict"><h2>Our verdict</h2><p>Placeholder verdict for ' + esc(g.kw) + '. Replace this with your own conclusion after you read each official site. This page does not assign a rank or a score.</p></section>\n' +
      '<p class="note" id="disclaimer">Prices and features change \u2014 check each official site (last checked ' + date + ').</p>\n' +
      aboutBlock(g) + privacyBlock(g);
    return shell(g, '<a href="#compare">Compare</a><a href="#pros">Pros and cons</a><a href="#verdict">Verdict</a><a href="#about">About</a><a href="#privacy">Privacy</a>', main, '');
  }
  function glossaryPage(g) {
    var specs = [
      ['A', 'About', 'What ' + g.kw + ' refers to on this site. Placeholder \u2014 replace with your definition.'],
      ['B', 'Basics', 'The basic idea of ' + g.kw + '. Placeholder \u2014 replace with a plain-language note.'],
      ['C', 'Checklist', 'A starter checklist for ' + g.kw + '. Placeholder \u2014 replace with real steps.'],
      ['D', 'Definition', 'A one-line definition of ' + g.kw + '. Placeholder \u2014 replace with wording you stand behind.'],
      ['E', 'Example', 'An example of ' + g.kw + ' in use. Placeholder \u2014 replace with an example you can verify.'],
      ['F', 'Features', 'A feature people look up next to ' + g.kw + '. Placeholder \u2014 replace with a feature you checked.'],
      ['G', 'Getting started', 'Where a newcomer starts with ' + g.kw + '. Placeholder \u2014 replace with your first step.'],
      ['H', 'How it is used', 'A common way people use ' + g.kw + '. Placeholder \u2014 replace with a real use.'],
    ];
    var terms = specs.map(function (s) {
      return { letter: s[0], title: s[1] + ': ' + g.kw, id: 'term-' + slugify(s[1]) + '-' + g.slug, body: s[2] };
    });
    var seen = {}, links = [];
    terms.forEach(function (t) {
      if (seen[t.letter]) return;
      seen[t.letter] = 1;
      links.push('<a href="#' + t.id + '">' + t.letter + '</a>');
    });
    var cards = terms.map(function (t) {
      return '<article class="card" id="' + t.id + '"><h2>' + esc(t.title) + '</h2><p>' + esc(t.body) + '</p></article>\n';
    }).join('');
    var main = '<section class="card" id="glossary"><h2>Glossary</h2><p>Placeholder terms built around <strong>' + esc(g.kw) + '</strong>. Replace each card with a definition you wrote.</p>' +
      '<nav class="az" aria-label="A\u2013Z">' + links.join('') + '</nav></section>\n' +
      cards +
      '<section class="card" id="how"><h2>How to use this glossary</h2><ol>' +
      '<li>Jump with the A\u2013Z links. Only letters that have a card are listed.</li>' +
      '<li>Open a card and replace the placeholder text.</li>' +
      '<li>Keep one term per card so the letter links stay accurate.</li>' +
      '</ol></section>\n' +
      aboutBlock(g) + privacyBlock(g);
    return shell(g, '<a href="#glossary">Glossary</a><a href="#how">How to use</a><a href="#about">About</a><a href="#privacy">Privacy</a>', main, '');
  }
  function pageFor(kit, g) {
    var id = templateId(kit);
    if (toolFor(kit)) return global.QuestSiteTemplates.page(toolFor(kit), g, esc);
    if (id === 'tool') return toolPage(g);
    if (id === 'compare') return comparePage(g);
    if (id === 'glossary') return glossaryPage(g);
    return pageHtml(g);
  }
  function downloadLabel(kit) {
    if (!toolFor(kit)) return '下载模板 ZIP';
    const g = gen(kit);
    if (!g.base) return '下载离线草稿 ZIP';
    return g.design.offers.server ? '下载私有服务端 ZIP' : '下载上线 ZIP';
  }
  function templateNotice(kit) {
    if (toolFor(kit)) {
      const g = gen(kit);
      const scope = g.design.paged ? '共 ' + (g.design.items.length+g.design.guides.length+1) + ' 页。解压时保留所有子目录。' : '';
      const {adsense,published} = g.design.offers;
      const checkout = published.some(o => o.checkout);
      if (!g.base) return scope + '可离线试用。' + g.problems.join('，') + '后再下载上线包。草稿禁止索引，不展示邮箱。' +
        (adsense.enabled || checkout ? '草稿不启用 AdSense 和平台收款。' : '');
      const tracking=(g.design.analytics.measurement?'上线后在 GA4 实时报告中测试同意后的访问。':'')+
        (g.design.analytics.verification?'在 Search Console 验证网址前缀并提交 sitemap.xml。':'');
      if (g.design.offers.server) return scope+tracking+'请勿公开私有包或上传到 GitHub Pages。按 README.txt 配置 Node.js、持久磁盘和 HTTPS。'+
        (g.design.offers.admin ? '在服务器设置管理员密码。后台地址 '+g.base+'_store/admin ' : '')+
        (published.some(o=>o.auto) ? '配置平台密钥和 Webhook，先用沙盒测试。' : '')+'部署地址 '+g.base;
      return scope + tracking + '解压后把文件上传到 ' + g.base + ' 对应的静态目录，无需构建。' +
        (new URL(g.base).pathname !== '/' ? '子目录站点请单独提交 sitemap.xml，robots.txt 仅在域名根目录生效。' : '') +
        (adsense.client ? '请把 ads.txt 授权行合并到 '+new URL(g.base).origin+'/ads.txt，保留原有条目。' : '') +
        (checkout ? '上线前核对平台结账页的收款人、价格和币种。' : '') +
        (g.email ? '页面将公开 ' + g.email + '。' : '') + '下载不会自动发布。';
    }
    const base = releaseBase(kit.domain);
    const note = {tool:'替换示例字数统计工具和说明', compare:'替换示例对比数据和结论', glossary:'替换示例词条与定义', basic:'核对页面文案'}[templateId(kit)];
    return (base ? '模板使用 ' + base + '。' : '未填写有效部署网址，模板使用示例域名，仅供练习。') +
      '发布前请' + note + '，核对联系邮箱和隐私说明。下载不会自动发布。';
  }
  function downloadTemplate(kit) {
    const g = gen(kit);
    if (g.base && g.design?.offers.server) {
      download(g.slug+'-private-server.zip',makeZip(global.QuestDelivery.bundle(g,files(kit))));
      return;
    }
    const suffix = toolFor(kit) ? (g.base ? '-site' : '-draft') : (releaseBase(kit.domain) ? '-template' : '-draft');
    download(g.slug + suffix + '.zip', makeZip(files(kit)));
  }
  function files(kit) {
    const g = gen(kit);
    const sample=!g.design && !releaseBase(kit.domain);
    const html=pageFor(kit,g);
    const list = [{name:'index.html', text:sample?html.replace(/<link rel="canonical"[^>]*>/,'<meta name="robots" content="noindex" />'):html}];
    const urls = [g.base];
    if (g.design?.paged) {
      for (const item of g.design.items) {
        const {tool,seo,label} = item;
        const base = g.base ? g.base + seo.path : '';
        const child = {...g,siteName:g.h1,base,kw:label,h1:label,title:seo.title,desc:seo.desc,intro:seo.desc};
        list.push({name:seo.path+'index.html',text:global.QuestSiteTemplates.page(tool,child,esc,item)});
        urls.push(base);
      }
      for (const guide of g.design.guides) {
        const base=g.base ? g.base+guide.path : '';
        const title=guide.title+(g.design.brand.trim() ? ' · '+g.design.brand.trim() : '');
        const child={...g,siteName:g.h1,base,title,h1:guide.title,desc:guide.desc,intro:guide.desc};
        const item=g.design.items.find(row=>row.tool.id===guide.tool);
        list.push({name:guide.path+'index.html',text:global.QuestSiteTemplates.page(item.tool,child,esc,item,guide)});
        urls.push(base);
      }
    }
    if (g.base && !sample) {
      // The export date alone does not establish a page's last significant edit.
      const studio=g.design?.imageStudio;
      list.push({name:'robots.txt',text:robotsTxt(g)}, {name:'sitemap.xml',text:sitemapXml(urls,!studio)});
      if (studio && g.design.guides.length) list.push({name:'guides.xml',text:guideFeed(g)});
      if (studio) list.push({name:'sitemap.txt',text:urls.join('\n')+'\n'});
      const client = g.design?.offers.adsense.client;
      if (client) list.push({name:'ads.txt',text:'google.com, '+client.slice(3)+', DIRECT, f08c47fec0942fa0\n'});
    }
    return list;
  }

  /* 零依赖 ZIP（store 模式） */
  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function makeZip(list) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    list.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      var common = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      var local = new Uint8Array([].concat(u32(0x04034b50), common));
      parts.push(local, name, data);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(off))), name);
      off += local.length + name.length + data.length;
    });
    var csize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(list.length), u16(list.length), u32(csize), u32(off), u16(0)));
    return new Blob(parts.concat(central, [end]), { type: 'application/zip' });
  }
  function download(name, blob) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    global.__lastDownload = { name: name, blob: blob };
  }

  var CHECKS = global.QuestLaunchChecks;

  function tplPicker(cur) {
    const group = (legend, items) => '<fieldset class="kit-tpls"><legend>' + legend + '</legend><div class="kit-tpl-grid">' + items.map(function (t) {
      var on = cur === t.id;
      return '<label class="kit-tpl' + (on ? ' on' : '') + '"><span class="kit-tpl-top"><input type="radio" name="kit-template" id="kit-tpl-' + t.id + '" value="' + t.id + '"' + (on ? ' checked' : '') + ' />' + I(t.icon) + '<span class="kit-tpl-name">' + esc(t.name) + '</span></span><span class="kit-tpl-desc">' + esc(t.desc) + '</span></label>';
    }).join('') + '</div></fieldset>';
    return '<div class="site-mode" role="group" aria-label="网站类型"><button type="button" data-mode="single">单一工具 / 原版模板</button>' +
      '<button type="button" data-mode="toolbox">综合工具箱 · 单页 / 多页面</button></div><div class="single-picker">' +
      group('可用工具站 · 自带功能和英文文案', tools) +
      '<details class="kit-original"' + (toolFor({template:cur}) ? '' : ' open') + '><summary>原版模板 · 单页、工具、评测、术语表</summary>' +
      group('保留原有示例，发布前请编辑', TEMPLATES.filter(t => !t.runtime && t !== builder.toolbox)) + '</details></div><div data-tool-selection></div>';
  }
  // The sandbox has no origin access. Let it request only other pages from this export.
  function previewNavigation() {
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (href.startsWith('#')) {
        event.preventDefault();
        document.getElementById(href.slice(1))?.scrollIntoView();
      } else if (!href.includes(':')) {
        event.preventDefault();
        window.parent.postMessage({type:'toolbox-preview', path:href.replace(/^\.\.\//,'')+'index.html'},'*');
      }
    });
  }
  function previewFrame(frame, list) {
    const pages = list.filter(file => file.name.endsWith('.html'));
    if (pages.length < 2) {
      frame._sitePreview?.picker.remove();
      delete frame._sitePreview;
      const html = pages[0]?.text || '';
      if (frame.srcdoc !== html) frame.srcdoc = html;
      return;
    }
    const picker = frame._sitePreview?.picker || document.createElement('select');
    const current = picker.value;
    if (!picker.isConnected) {
      picker.className = 'site-preview-picker';
      picker.setAttribute('aria-label','切换预览页面');
      frame.before(picker);
    }
    picker.replaceChildren(...pages.map(({name}) => new Option(name === 'index.html' ? '首页 /' : '/' + name.slice(0,-10),name)));
    function open(name) {
      const page = pages.find(file => file.name === name);
      if (!page) return;
      picker.value = page.name;
      const html = page.text.replace('</body>', '<script>(' + previewNavigation.toString() + ')();</script></body>');
      if (frame.srcdoc !== html) frame.srcdoc = html;
    }
    frame._sitePreview = {picker,open};
    picker.onchange = () => open(picker.value);
    open(pages.some(p => p.name === current) ? current : pages[0].name);
  }
  if (typeof window !== 'undefined') window.addEventListener('message', event => {
    if (event.data?.type !== 'toolbox-preview' || event.origin !== 'null') return;
    for (const frame of document.querySelectorAll('iframe[sandbox]')) {
      if (event.source === frame.contentWindow) frame._sitePreview?.open(event.data.path);
    }
  });

  function fileButtons() {
    return '<small class="hint" data-multi-note hidden>单独下载 index.html 只包含首页。部署和离线试用请下载完整 ZIP。</small>' +
      ['index.html','robots.txt','sitemap.xml','sitemap.txt','ads.txt'].map(name =>
      '<button type="button" class="btn btn-sm" data-dl="' + name + '">' + name + '</button>').join('');
  }
  function bindFileButtons(root, model) {
    root.querySelectorAll('[data-dl]').forEach(button => {
      button.onclick = () => {
        const file = files(model()).find(f => f.name === button.dataset.dl);
        if (file) download(file.name, new Blob([file.text], {type:'text/plain;charset=utf-8'}));
      };
    });
  }
  function syncReleaseCheck(root,g) {
    const panel=root.querySelector('[data-release-check]');
    if (!panel) return;
    panel.hidden=!g.design;
    if (!g.design) return;
    const {offers,items,paged}=g.design;
    const type=offers.server?'Node 私有服务':'静态托管';
    const summary=g.base?'配置检查通过':'离线草稿 · 待完善 '+g.fixes.length+' 项';
    const pages=paged?items.length+g.design.guides.length+1:1;
    const expanded=panel.querySelector('details')?.open;
    panel.innerHTML='<div class="release-summary"><strong>'+summary+'</strong><span>'+items.length+' 个工具 · '+pages+' 页 · '+type+'</span></div>';
    if (g.fixes.length) {
      const row=document.createElement('div');
      row.className='release-fixes';
      for (const {label,selector} of g.fixes) {
        const button=document.createElement('button');
        button.type='button';
        button.className='btn btn-sm';
        button.textContent='修改'+label;
        button.onclick=()=>{
          const field=root.querySelector(selector);
          if (!field) return;
          for (let el=field.parentElement;el && el!==root;el=el.parentElement) {
            if (el.tagName==='DETAILS') el.open=true;
          }
          field.focus({preventScroll:true});
          field.scrollIntoView({block:'center'});
        };
        row.appendChild(button);
      }
      panel.appendChild(row);
      const address=root.querySelector('#kit-domain, [name=domain]');
      const suggested=pagesSuggestion(address?.value);
      if (suggested) {
        const use=document.createElement('button');
        use.type='button';
        use.className='btn btn-sm';
        use.dataset.pagesUrl=suggested;
        use.textContent='使用默认 Pages 网址 '+suggested;
        use.onclick=()=>{
          address.value=suggested;
          address.dispatchEvent(new Event('input',{bubbles:true}));
          address.focus();
        };
        row.appendChild(use);
      }
    } else {
      const steps=document.createElement('details');
      const tasks=offers.server?
        ['在私有主机解压，复制 .env.example 为 .env，按 README.txt 配置。',
         '运行 node --env-file=.env server.mjs --check。通过后再启动服务，核对 HTTPS 和持久目录。']:
        ['解压 ZIP，保留目录结构。按下方网址上传到静态托管空间。'];
      tasks.push('在手机和电脑打开首页'+(paged?'及每个独立工具页':'')+'，试用工具并检查 sitemap.xml。');
      if (g.design.imageStudio) {
        tasks.push('核对 XML 和文本地图，均应列出 '+pages+' 个规范网址。两份地图的网址相同，不要重复计算。');
        if (new URL(g.base).pathname !== '/') tasks.push('子目录中的 robots.txt 不控制抓取。请检查主机根目录规则，并在对应的网址前缀资源核对地图状态。');
      }
      if (offers.published.some(o=>o.auto)) tasks.push('在沙盒验证付款、交付和退款，确认回调后再切换正式环境。');
      if (offers.published.some(o=>!o.auto)) tasks.push('逐一核对推广和付款链接的目标、价格及收款人。');
      if (offers.adsense.client) tasks.push('检查域名根目录的 ads.txt，并在 AdSense 确认验证状态。');
      steps.innerHTML='<summary>下载后怎么上线</summary><ol>'+tasks.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol>';
      steps.open=!!expanded;
      panel.appendChild(steps);
      const links=document.createElement('div');
      links.className='release-fixes';
      links.innerHTML='<span>部署后核对</span><a target="_blank" rel="noopener noreferrer" href="'+esc(g.base)+'">打开网站 ↗</a>'+
        '<a target="_blank" rel="noopener noreferrer" href="'+esc(g.base)+'sitemap.xml">站点地图 ↗</a>';
      if (g.design.imageStudio) {
        links.innerHTML+='<a target="_blank" rel="noopener noreferrer" href="'+esc(g.base)+'sitemap.txt">文本地图 ↗</a>'+
          '<a target="_blank" rel="noopener noreferrer" href="https://search.google.com/search-console/sitemaps?resource_id='+esc(encodeURIComponent(g.base))+'">Google 地图报告 ↗</a>';
      }
      if (!offers.server && root.querySelector('#kit-publish')) {
        links.innerHTML+='<a href="#war-publish">GitHub 发布</a>';
      }
      panel.appendChild(links);
    }
  }
  function syncFileButtons(root, kit) {
    builder.syncSeo(root,kit);
    const g = gen(kit);
    syncReleaseCheck(root,g);
    root.querySelector('[data-multi-note]').hidden = !!g.design?.offers.server || !(kit.template === 'toolbox' && kit.pageMode === 'multi');
    const draft = g.design ? !g.base : !releaseBase(kit.domain);
    const server = !!g.design?.offers.server;
    const heading = root.querySelector('[data-static-heading]');
    if (heading) heading.hidden = server;
    root.querySelectorAll('[data-dl], #kit-publish').forEach(b => {
      b.hidden = server || (draft && b.dataset.dl !== 'index.html') ||
        (b.dataset.dl === 'sitemap.txt' && !g.design?.imageStudio) ||
        (b.dataset.dl === 'ads.txt' && !g.design?.offers.adsense.client);
    });
    return server;
  }
  function renderKit(state, root, ctx) {
    ensure(state);
    var kit = state.kit;
    var s2 = state.keywords.s2Target;
    var cur = templateId(kit);
    root.innerHTML = '<div class="tool-wrap">' +
      '<section class="block glass tool-card kit-main"><h2 class="block-title">' + I('wrench') + '1 · 选择工具</h2>' +
      '<div class="kit-starter"><div><strong>快速建站 · 图片工具箱</strong><small>压缩、转换、调整尺寸、裁剪、旋转和图片转 PDF，含独立教程和常见问题。单独保存为新项目。</small></div>'+
      '<a href="image-tools/'+(global.location?.protocol==='file:'?'index.html':'')+'" target="_blank" rel="noopener">查看成品 ↗</a><button type="button" class="btn btn-sm" id="kit-images"></button></div>' +
      tplPicker(cur) + '<h2 class="block-title">2 · 自定义网站</h2>' +
      '<p class="hint">工具站留空即可使用英文文案。各工具分别保存文案，共用部署网址和邮箱。<a href="#war-keywords">去选词 →</a></p>' +
      '<div class="form-grid">' +
      field('keyword', '网站标题 / 主词', 'coffee timer', kit.keyword) + field('domain', '部署网址（离线试用可留空）', 'https://你的域名/tools/', kit.domain) +
      field('intro', '一句话介绍（英文）', 'Time a pour over.', kit.intro, true) + '</div><div data-site-design></div>' +
      (s2 ? '<p class="hint">站二目标词（来自选词板）：<b>' + esc(s2) + '</b></p>' : '') +
      '<h2 class="block-title">3 · 预览和下载</h2><div data-release-check></div><p class="hint" id="kit-dl-hint" role="status"></p>' +
      '<div class="tool-actions"><button type="button" class="btn btn-sm" id="kit-open-preview">' + I('search') + '打开预览</button>' +
      '<button type="button" class="btn btn-primary" id="kit-dl"></button></div></section>' +
      '<details id="kit-advanced" class="block glass tool-card kit-options"><summary>高级设置 <small>联系邮箱、搜索预览、AI 辅助、单文件下载与 GitHub 发布</small></summary>' +
      field('email', '公开联系邮箱（工具站选填）', 'hello@你的域名', kit.email) +
      '<div id="kit-preview"></div><h3 data-static-heading>单独下载或发布</h3><div class="tool-actions">' + fileButtons() +
      '<a class="btn btn-sm" id="kit-publish" href="#war-publish">' + navI('#war-publish', 'rocket') + '发布到 GitHub</a></div></details>' +
      '<details class="block glass tool-card kit-options" id="kit-launch"><summary>上线自查表 <small class="tool-count" id="kit-count"></small></summary>' +
      '<p class="hint">这是个人练习记录，标 ⇄ 的项会同步学习任务。<a href="toolbox/launch-checklist/index.html">打开清单标记问题或归档到项目 →</a></p><ul class="kit-checks">' +
      CHECKS.map(function (c) {
        return '<li><label><input type="checkbox" data-kc="' + c.id + '"' + (kit.checks[c.id] ? ' checked' : '') + ' /><span>' + c.t + (kit.checkExceptions?.[c.id] === 'issue' ? '（待修复）' : kit.checkExceptions?.[c.id] === 'skip' ? '（不适用）' : '') + (c.q ? ' <em title="与任务同步">⇄</em>' : '') + '</span></label><a href="#guide-station-one-playbook" data-anchor="' + c.g + '" class="kit-guide">看手册</a></li>';
      }).join('') +
      '<li id="kit-tpl-row"' + (cur === 'basic' ? ' hidden' : '') + '><label><input type="checkbox" id="kit-tpl-done"' + (kit.templateDone ? ' checked' : '') + ' /><span>模板占位内容已替换（tool/compare/glossary 里的 placeholder）</span></label></li>' +
      '</ul></details>' + PRIV + '</div>';
    const startImages=root.querySelector('#kit-images');
    const existing=state.sites.items.find(s=>s.starter==='image-tools');
    startImages.textContent=existing?'继续编辑图片站':'用同款建站';
    startImages.onclick=()=>{
      const project=existing || {id:uid(),starter:'image-tools',name:'Pixel Ferry',kw:'image compressor',
        status:'筹备',station:'站一',logs:[],pageDraft:builder.imageStarter()};
      if (!existing) {
        state.sites.items.push(project);
        try { ctx.save(); }
        catch {
          state.sites.items.pop();
          global.QuestModal?.showToast('创建失败，请先备份存档，检查本机剩余空间。');
          return;
        }
      }
      location.assign(QuestProjectTools.href(project.id,'kit'));
    };
    function syncChrome() {
      var tool = toolFor(kit);
      var extra = !tool && templateId(kit) !== 'basic';
      const multi = kit.template === 'toolbox';
      root.querySelector('.single-picker').hidden = multi;
      root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed',String((b.dataset.mode === 'toolbox') === multi)));
      root.querySelector('#kit-keyword').placeholder = (multi && builder.settings(kit).brand.trim()) || tool?.keyword || '例：coffee timer';
      root.querySelector('#kit-intro').placeholder = tool?.intro || '例：Time a pour over.';
      var row = root.querySelector('#kit-tpl-row');
      if (row) row.hidden = !extra;
      root.querySelector('#kit-dl-hint').textContent = templateNotice(kit);
      root.querySelector('#kit-dl').textContent = downloadLabel(kit);
      const server = syncFileButtons(root, kit);
      root.querySelector('#kit-advanced summary small').textContent = (kit.email ? '已填公开邮箱 · ' : '联系邮箱 · ') + (server ? '搜索预览、AI 辅助和部署文件' : '搜索预览、AI 辅助、单文件下载与 GitHub 发布');
      var summary = QuestBoard.launchSummary(kit.checks, kit.checkExceptions);
      var doneN = summary.passed + (extra && kit.templateDone ? 1 : 0);
      var cnt = root.querySelector('#kit-count');
      if (cnt) cnt.textContent = doneN + '/' + (CHECKS.length - summary.skipped + (extra ? 1 : 0));
    }
    function closeKitPreview() {
      var M = global.QuestModal;
      if (!M) return;
      var roots = M.ensureRoots();
      var modal = roots.modal;
      modal.hidden = true;
      modal.innerHTML = '';
      modal.onclick = null;
      root.querySelector('#kit-open-preview')?.focus();
      if (closeKitPreview._onKey) {
        document.removeEventListener('keydown', closeKitPreview._onKey);
        closeKitPreview._onKey = null;
      }
    }
    function openKitPreview() {
      var M = global.QuestModal;
      if (!M) return;
      if (closeKitPreview._onKey) {
        document.removeEventListener('keydown', closeKitPreview._onKey);
        closeKitPreview._onKey = null;
      }
      var g = gen(kit), meta = templateMeta(kit), list = files(kit);
      var kw = (kit.keyword || '').trim() || (toolFor(kit) ? g.kw : '未填主词');
      var roots = M.ensureRoots();
      var modal = roots.modal;
      modal.hidden = false;
      modal.innerHTML =
        '<div class="modal-backdrop" data-kit-close="1"></div>' +
        '<div class="modal-card rank-detail-card detail-modal-card kit-preview-card" role="dialog" aria-modal="true" aria-labelledby="kit-preview-title">' +
        '<button type="button" class="rank-detail-close" data-kit-close="1" aria-label="关闭">×</button>' +
        '<div class="rank-detail-head">' +
        '<div class="rank-title"><h2 id="kit-preview-title">生成页预览 · ' + esc(meta.name) + ' · ' + esc(kw) + '</h2>' +
        '<p class="hint">可直接操作预览中的工具。关闭后可继续编辑。</p></div></div>' +
        '<div class="kit-preview-frame-wrap">' +
        '<iframe id="kit-frame" class="kit-frame kit-frame--modal" sandbox="allow-scripts allow-forms allow-downloads" title="生成页面预览"></iframe>' +
        '</div>' +
        '<div class="modal-actions rank-detail-actions">' +
        '<button type="button" class="btn" data-kit-close="1">关闭</button></div></div>';
      previewFrame(modal.querySelector('#kit-frame'),list);
      function onKey(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeKitPreview();
        }
      }
      closeKitPreview._onKey = onKey;
      document.addEventListener('keydown', onKey);
      modal.onclick = function (e) {
        if (e.target.closest('[data-kit-close]')) closeKitPreview();
      };
      var closeBtn = modal.querySelector('.rank-detail-close');
      if (closeBtn) setTimeout(function () { try { closeBtn.focus(); } catch (_) {} }, 30);
    }
    function preview() {
      var g = gen(kit), r = rules(g, kit), list = files(kit);
      var box = root.querySelector('#kit-preview');
      var meta = templateMeta(kit);
      var kw = (kit.keyword || '').trim() || (toolFor(kit) ? g.kw : '未填主词');
      box.innerHTML = '<dl class="kit-prev">' +
        '<dt>&lt;title&gt; <small>' + g.title.length + '/60</small></dt><dd id="kit-title">' + esc(g.title) + '</dd>' +
        '<dt>meta description <small>' + g.desc.length + ' · 建议 120–160</small></dt><dd id="kit-desc">' + esc(g.desc) + '</dd>' +
        '<dt>h1</dt><dd id="kit-h1">' + esc(g.h1) + '</dd><dt>首页网址</dt><dd>' + esc(g.base || '离线草稿') + '</dd></dl>' +
        '<div class="kit-preview-actions">' +
        '<p class="kit-frame-label">当前模板：<b>' + esc(meta.name) + '</b> · 主词：<b>' + esc(kw) + '</b></p>' +
        '</div>' +
        '<ul class="kit-rules">' + r.map(function (x) { return '<li class="' + (x.ok ? 'ok' : 'warn') + '">' + (x.ok ? '✓ ' : '! ') + esc(x.t) + '</li>'; }).join('') + '</ul>' +
        '<p class="kit-files" id="kit-files">' + (g.base && g.design?.offers.server ?
          '私有包含 <code>server.mjs</code> <code>private/catalog.json</code> <code>README.txt</code> 等。公开目录 public/ 包含 ' : '文件：') + list.map(function (f) { return '<code>' + esc(f.name) + '</code>'; }).join(' ') + '</p>';
      var live = document.querySelector('#modal-root:not([hidden]) #kit-frame');
      if (live) {
        previewFrame(live,list);
        var tit = document.querySelector('#kit-preview-title');
        if (tit) tit.textContent = '生成页预览 · ' + meta.name + ' · ' + kw;
      }
      syncChrome();
    }
    root.querySelector('#kit-open-preview').addEventListener('click', openKitPreview);
    preview();
    root.querySelectorAll('[data-kit]').forEach(function (inp) {
      inp.addEventListener('input', function () { kit[inp.getAttribute('data-kit')] = inp.value; ctx.save(); preview(); });
    });
    const renderDesign = builder.mount(root, () => kit, patch => {
      const before = {...kit};
      Object.assign(kit,patch);
      try { ctx.save(); }
      catch (e) {
        for (const key of Object.keys(patch)) kit[key] = before[key];
        global.QuestModal?.showToast('本机空间不足，请先导出存档。');
        throw e;
      }
      preview();
    });
    function choose(id) {
      if (kit.template === id) return;
      switchTemplate(kit, id);
      root.querySelector('#kit-keyword').value = kit.keyword;
      root.querySelector('#kit-intro').value = kit.intro;
      ctx.save();
      root.querySelectorAll('.kit-tpl').forEach(label => {
        const radio = label.querySelector('input');
        radio.checked = radio.value === kit.template;
        label.classList.toggle('on',radio.checked);
      });
      if (!toolFor(kit)) root.querySelector('.kit-original').open = true;
      renderDesign();
      preview();
    }
    root.querySelectorAll('input[name="kit-template"]').forEach(r => {
      r.onchange = () => { if (r.checked) choose(r.value); };
    });
    root.querySelector('[data-mode=toolbox]').onclick = () => choose('toolbox');
    root.querySelector('[data-mode=single]').onclick = () => {
      if (kit.template === 'toolbox') choose(TEMPLATES.some(t => t.id === kit.lastSingle && t.id !== 'toolbox') ? kit.lastSingle : 'words');
    };
    var tplDone = root.querySelector('#kit-tpl-done');
    if (tplDone) tplDone.addEventListener('change', function () { kit.templateDone = tplDone.checked; ctx.save(); preview(); });
    root.querySelector('#kit-dl').addEventListener('click', function () { downloadTemplate(kit); });
    bindFileButtons(root, () => kit);
    root.querySelectorAll('[data-kc]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var c = CHECKS.filter(function (x) { return x.id === cb.getAttribute('data-kc'); })[0];
        if (c) ctx.setLaunchCheck(c, cb.checked);
      });
    });
    root.querySelectorAll('.kit-guide').forEach(function (a) {
      a.addEventListener('click', function () { var id = a.getAttribute('data-anchor'); setTimeout(function () { var el = document.getElementById(id); if (!el) return; if (global.QuestShell && QuestShell.scrollToEl) QuestShell.scrollToEl(el, 'auto'); else el.scrollIntoView({ block: 'start' }); }, 120); });
    });
  }
  function field(key, label, ph, val, wide) {
    return '<label class="fld' + (wide ? ' fld-wide' : '') + '"><span>' + label + '</span><input type="text" data-kit="' + key + '" id="kit-' + key + '" placeholder="例：' + esc(ph) + '" value="' + esc(val) + '" /></label>';
  }

  /* ---------- 选词练习板 ---------- */
  var SOURCES = ['Trends', 'Keyword Planner', '联想', '竞品', '其它'];
  var VOLS = [['', '未知'], ['0', '几乎没有'], ['lt100', '<100'], ['100-1k', '100–1k'], ['1k-10k', '1k–10k'], ['10k+', '10k+']];
  var INTENTS = [['tool', '工具'], ['info', '信息'], ['compare', '对比'], ['trans', '交易']];
  var VOL_PTS = { '': 0, '0': 0, lt100: 4, '100-1k': 10, '1k-10k': 14, '10k+': 8 };
  var INT_PTS = { tool: 12, compare: 8, info: 6, trans: 4 };
  function score(k) {
    var big = Math.max(0, Math.min(10, Number(k.big) || 0)), weak = Math.max(0, Math.min(10, Number(k.weak) || 0));
    var s = (10 - big) * 4 + Math.min(weak, 5) * 4 + (VOL_PTS[k.vol] || 0) + (INT_PTS[k.intent] || 0);
    return Math.min(100, s);
  }
  function label(s) { return s >= 65 ? ['good', '适合练手'] : s >= 40 ? ['mid', '可以试'] : ['bad', '先换长尾']; }
  var FORMULA = '分数 = (10 − 大站数)×4 + min(论坛/新站数, 5)×4 + 搜索量分（<100:4 · 100–1k:10 · 1k–10k:14 · 10k+:8 · 未知:0）+ 意图分（工具 12 · 对比 8 · 信息 6 · 交易 4），满分 100。≥65 适合练手，40–64 可以试，<40 先换长尾。这只是帮你练判断的经验公式，不保证排名或流量。';
  function optList(arr, v) { return arr.map(function (o) { var val = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join(''); }
  function nOpts(v) { var a = []; for (var i = 0; i <= 10; i++) a.push(String(i)); return optList(a, v == null ? '' : v); }
  function lookup(arr, v) { var f = arr.filter(function (o) { return o[0] === v; })[0]; return f ? f[1] : '—'; }
  /** 新候选词的默认字段（表单「加入练习板」与关键词灵感共用） */
  function newKeyword(data) {
    return Object.assign({ id: uid(), at: Date.now(), star: false, kw: '', src: 'Trends', vol: '', big: '', weak: '', intent: 'tool', note: '' }, data || {});
  }

  function addCandidate(site, word, fields) {
    const rows = site.candidates ||= [];
    let row = rows.find(x => x.word.toLowerCase() === word.toLowerCase());
    if (!row) {
      row = {word, note:''};
      rows.push(row);
    }
    if (fields.note) row.note = fields.note;
    if (fields.research) row.research = fields.research;
  }

  function renderKeywords(state, root, ctx, editId) {
    ensure(state);
    var K = state.keywords, items = K.items;
    var editing = editId ? items.filter(function (x) { return x.id === editId; })[0] : null;
    var e = editing || { kw: '', src: 'Trends', vol: '', big: '', weak: '', intent: 'tool', note: '' };
    var list = items.map(function (k) { return { k: k, s: score(k) }; });
    if (K.filter === 'star') list = list.filter(function (x) { return x.k.star; });
    else if (K.filter !== 'all') list = list.filter(function (x) { return label(x.s)[0] === K.filter; });
    list.sort(function (a, b) {
      if (K.sort === 'new') return (b.k.at || 0) - (a.k.at || 0);
      if (K.sort === 'kw') return a.k.kw.localeCompare(b.k.kw);
      return (b.k.star ? 1 : 0) - (a.k.star ? 1 : 0) || b.s - a.s;
    });
    root.innerHTML = '<div class="tool-wrap">' +
      '<div class="kw-board" data-tab="选词练习板">' +
      '<section class="block glass tool-card"><h2 class="block-title">' + I('search') + (editing ? '编辑候选词' : '记一个候选词') + '</h2>' +
      '<form id="kw-form" class="form-grid" autocomplete="off">' +
      '<label class="fld fld-wide"><span>关键词</span><input id="kw-kw" required placeholder="例：pdf merge for mac" value="' + esc(e.kw) + '" /></label>' +
      '<label class="fld"><span>来源</span><select id="kw-src">' + optList(SOURCES, e.src) + '</select></label>' +
      '<label class="fld"><span>搜索量区间（自己估）</span><select id="kw-vol">' + optList(VOLS, e.vol) + '</select></label>' +
      '<label class="fld"><span>前10 大站数（0–10）</span><select id="kw-big"><option value="">—</option>' + nOpts(e.big) + '</select></label>' +
      '<label class="fld"><span>前10 论坛/新站数</span><select id="kw-weak"><option value="">—</option>' + nOpts(e.weak) + '</select></label>' +
      '<label class="fld"><span>意图类型</span><select id="kw-intent">' + optList(INTENTS, e.intent) + '</select></label>' +
      '<label class="fld fld-wide"><span>备注</span><input id="kw-note" placeholder="例：前三都是 Reddit 帖子，有空位" value="' + esc(e.note) + '" /></label>' +
      '<div class="tool-actions fld-wide"><button type="submit" class="btn btn-primary btn-sm" id="kw-save">' + (editing ? '保存修改' : '加入练习板') + '</button>' + (editing ? '<button type="button" class="btn btn-sm" id="kw-cancel">取消</button>' : '') + '</div></form>' +
      '<details class="kw-formula"><summary>评分怎么算？</summary><p>' + FORMULA + '</p></details></section>' +
      '<section class="block glass tool-card"><div class="kw-bar"><h2 class="block-title">' + I('list') + '候选词 <small class="tool-count" id="kw-count">' + items.length + '</small></h2>' +
      '<div class="kw-ctrl"><label>排序 <select id="kw-sort">' + optList([['score', '评分'], ['new', '最新'], ['kw', '字母']], K.sort) + '</select></label>' +
      '<label>筛选 <select id="kw-filter">' + optList([['all', '全部'], ['star', '星标'], ['good', '适合练手'], ['mid', '可以试'], ['bad', '先换长尾']], K.filter) + '</select></label>' +
      '<button type="button" class="btn btn-sm" id="kw-csv"' + (items.length ? '' : ' disabled') + '>' + I('download') + '导出 CSV</button></div></div>' +
      (K.s2Target ? '<p class="hint">站二目标词：<b>' + esc(K.s2Target) + '</b> · 站一主词：<b>' + esc(state.kit.keyword || '未设') + '</b></p>' : '') +
      (items.length ? (list.length ? '<ul class="kw-list">' + list.map(function (x) { return kwRow(x.k, x.s, state); }).join('') + '</ul>' : '<p class="empty-hint">当前筛选下没有词，换个筛选看看。</p>')
        : '<div class="tool-empty">' + global.QuestIcons.illo('search') + '<p>还没有候选词。下一步：在上面输入一个英文词，例如 pdf merge for mac，看搜索结果前 10 有几个大站。也可以打开「关键词灵感」勾选免费联想词。</p><button type="button" class="btn btn-primary btn-sm" id="kw-focus">去记一个候选词</button><button type="button" class="btn btn-sm" id="kw-goto-ideas">打开关键词灵感</button></div>') +
      '</section>' + PRIV + '</div></div>';

    var f = root.querySelector('#kw-form');
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var kw = root.querySelector('#kw-kw').value.trim(); if (!kw) return;
      var data = { kw: kw, src: root.querySelector('#kw-src').value, vol: root.querySelector('#kw-vol').value, big: root.querySelector('#kw-big').value, weak: root.querySelector('#kw-weak').value, intent: root.querySelector('#kw-intent').value, note: root.querySelector('#kw-note').value.trim() };
      if (editing) {
        if (state.kit.keyword === editing.kw) state.kit.keyword = kw;
        if (K.s2Target === editing.kw) K.s2Target = kw;
        Object.assign(editing, data);
      } else items.push(newKeyword(data));
      ctx.save(); renderKeywords(state, root, ctx);
    });
    var c = root.querySelector('#kw-cancel'); if (c) c.addEventListener('click', function () { renderKeywords(state, root, ctx); });
    root.querySelector('#kw-sort').addEventListener('change', function (ev) { K.sort = ev.target.value; ctx.save(); renderKeywords(state, root, ctx); });
    root.querySelector('#kw-filter').addEventListener('change', function (ev) { K.filter = ev.target.value; ctx.save(); renderKeywords(state, root, ctx); });
    root.querySelector('#kw-csv').addEventListener('click', function () {
      csvDownload('keywords.csv', [['keyword', 'source', 'volume', 'big_sites', 'forum_new', 'intent', 'score', 'label', 'star', 'note']].concat(items.map(function (k) { var s = score(k); return [k.kw, k.src, lookup(VOLS, k.vol), k.big, k.weak, lookup(INTENTS, k.intent), s, label(s)[1], k.star ? 'Y' : '', k.note]; })));
    });
    root.querySelectorAll('[data-kw-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = String(b.getAttribute('data-id') || '');
        var act = b.getAttribute('data-kw-act');
        var k = items.filter(function (x) { return String(x.id) === id; })[0];
        if (!k) {
          if (global.QuestModal) QuestModal.showToast('找不到这条候选词，请刷新后再试');
          return;
        }
        if (act === 'edit') { renderKeywords(state, root, ctx, id); root.querySelector('#kw-kw').focus(); return; }
        if (act === 'del') {
          if (state.kit.keyword === k.kw || K.s2Target === k.kw) {
            global.QuestModal && QuestModal.showToast('请先改选站一主词或站二目标词，再移除候选。'); return;
          }
          var doDel = function () {
            var ix = items.indexOf(k);
            if (ix < 0) {
              items = items.filter(function (x) { return String(x.id) !== id; });
              K.items = items;
            } else {
              items.splice(ix, 1);
            }
            ctx.save();
            renderKeywords(state, root, ctx);
            if (global.QuestModal) QuestModal.showToast('已删除「' + k.kw + '」');
          };
          if (global.QuestModal && typeof QuestModal.confirmAsk === 'function') {
            QuestModal.confirmAsk('删除「' + k.kw + '」？删除后可再重新添加。', doDel, { title: '删除候选词', okLabel: '删除' });
            return;
          }
          if (!global.confirm || global.confirm('删除「' + k.kw + '」？')) doDel();
          else return;
          return;
        }
        if (act === 'star') k.star = !k.star;
        if (act === 's1') {
          // A keyword alone does not imply a working implementation for that task.
          if (toolFor(state.kit) && !state.kit.keyword && !state.kit.intro && !state.kit.domain && !state.kit.copies) {
            switchTemplate(state.kit, 'basic');
          }
          state.kit.keyword = k.kw; global.QuestModal && QuestModal.showToast('已设为站一主词，去实操助手生成页面'); }
        if (act === 's2') { K.s2Target = k.kw; global.QuestModal && QuestModal.showToast('已设为站二目标词'); }
        ctx.save(); renderKeywords(state, root, ctx);
      });
    });
    if (global.QuestIdeas) global.QuestIdeas.mount(state, root, ctx);
    var kwFocus = root.querySelector('#kw-focus');
    if (kwFocus) kwFocus.addEventListener('click', function () { var el = root.querySelector('#kw-kw'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } });
    var kwIdeas = root.querySelector('#kw-goto-ideas');
    if (kwIdeas) kwIdeas.addEventListener('click', function () {
      var panel = root.querySelector('#idea-panel');
      if (panel && panel.__cxShow) panel.__cxShow();
      var seed = root.querySelector('#idea-seed');
      if (seed) { seed.scrollIntoView({ block: 'center' }); seed.focus(); }
    });
  }
  function kwRow(k, s, state) {
    var L = label(s), q = encodeURIComponent(k.kw);
    var tags = [k.src, '量 ' + lookup(VOLS, k.vol), '大站 ' + (k.big === '' ? '—' : k.big), '弱站 ' + (k.weak === '' ? '—' : k.weak), lookup(INTENTS, k.intent)];
    var isS1 = state.kit.keyword === k.kw, isS2 = state.keywords.s2Target === k.kw;
    return '<li class="kw-item" data-kw="' + esc(k.kw) + '"><div class="kw-main"><button type="button" class="kw-star' + (k.star ? ' on' : '') + '" data-kw-act="star" data-id="' + k.id + '" aria-label="星标" aria-pressed="' + !!k.star + '">' + I('star') + '</button>' +
      '<div><b class="kw-name">' + esc(k.kw) + '</b>' + (isS1 ? ' <span class="pill">站一主词</span>' : '') + (isS2 ? ' <span class="pill">站二目标</span>' : '') +
      '<div class="kw-tags">' + tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' + (k.note ? '<p class="kw-note">' + esc(k.note) + '</p>' : '') + '</div>' +
      '<div class="kw-score kw-' + L[0] + '"><b>' + s + '</b><span class="kw-label">' + L[1] + '</span></div></div>' +
      '<div class="kw-acts"><a href="https://www.google.com/search?q=' + q + '" target="_blank" rel="noopener noreferrer">Google ↗</a><a href="https://trends.google.com/trends/explore?q=' + q + '" target="_blank" rel="noopener noreferrer">Trends ↗</a><a href="https://ads.google.com/home/tools/keyword-planner/" target="_blank" rel="noopener noreferrer">Keyword Planner ↗</a>' +
      '<button type="button" class="btn btn-sm" data-kw-act="s1" data-id="' + k.id + '">设为站一主词</button><button type="button" class="btn btn-sm" data-kw-act="s2" data-id="' + k.id + '">设为站二目标词</button>' +
      '<button type="button" class="btn btn-sm" data-kw-act="edit" data-id="' + k.id + '">编辑</button><button type="button" class="btn btn-sm btn-danger" data-kw-act="del" data-id="' + k.id + '"' + (isS1 || isS2 ? ' disabled title="请先改选目标词"' : '') + '>删除</button></div></li>';
  }
  function csvDownload(name, rows) {
    var t = rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
    download(name, new Blob(['\ufeff' + t], { type: 'text/csv;charset=utf-8' }));
  }

  /* ---------- 我的站点台账 ---------- */
  var STATIONS = ['站一', '站二', '站三', '其他'];
  var STATUS = ['筹备', '已上线', '已收录', '有点击', '有收入', '暂停'];
  // 月报、站点台账与个人统计共用一个口径：缺报不算零，金额按分累计。
  function metric(value) {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
    return Number.isFinite(Number(value)) ? Number(value) : null;
  }
  function sumLogs(rows) {
    const counts = {}, totals = {};
    for (const key of ['clicks', 'imp', 'usd', 'cny']) {
      const values = rows.map(row => metric(row?.[key])).filter(value => value !== null);
      const scale = key === 'usd' || key === 'cny' ? 100 : 1;
      counts[key] = values.length;
      totals[key] = values.length ? values.reduce((sum, value) => sum + Math.round(value * scale), 0) / scale : null;
    }
    return {counts, totals};
  }
  function incomeText(t) {
    return [t.usd == null ? '' : '$' + t.usd.toFixed(2), t.cny == null ? '' : '¥' + t.cny.toFixed(2)]
      .filter(Boolean).join(' / ') || '未记录';
  }
  function summary(state) {
    ensure(state);
    const items = state.sites.items;
    const rows = items.flatMap(site => site.logs || []);
    const month = rows.reduce((latest, row) => row.month > latest ? row.month : latest, '');
    return {
      count:items.length, month, records:rows.length, all:sumLogs(rows).totals,
      t:month ? sumLogs(rows.filter(row => row.month === month)).totals : null
    };
  }

  function chart(logs) {
    const rows = logs.slice().sort((a, b) => a.month.localeCompare(b.month));
    const W = 560, H = 170, P = 30;
    const x = i => rows.length === 1 ? W / 2 : P + i * (W - 2 * P) / (rows.length - 1);
    const plots = [], legend = [];
    for (const [key, cls, title] of [['clicks','click','点击'], ['usd','inc','收入 USD'], ['cny','cny','收入 CNY']]) {
      const values = rows.map(row => metric(row[key]));
      const filled = values.filter(value => value !== null);
      if (!filled.length) continue;
      const peak = Math.max(...filled);
      legend.push('<span class="lg lg-' + cls + '"></span>' + title + '（峰值 ' +
        (key === 'clicks' ? peak : peak.toFixed(2)) + '）');
      let prev = null;
      values.forEach((value, i) => {
        if (value === null) { prev = null; return; }
        const cx = x(i).toFixed(1), cy = (H - P - value / (peak || 1) * (H - 2 * P)).toFixed(1);
        const point = cx + ',' + cy;
        if (prev) plots.push('<polyline class="c-' + cls + '" points="' + prev + ' ' + point + '"/>');
        plots.push('<circle class="c-' + cls + '" cx="' + cx + '" cy="' + cy + '" r="3.5"/>');
        prev = point;
      });
    }
    if (!plots.length) return '';
    return '<figure class="site-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="每月点击与收入趋势，各线独立缩放"><line class="ax" x1="' + P + '" y1="' + (H - P) + '" x2="' + (W - P) + '" y2="' + (H - P) + '"/>' +
      plots.join('') + rows.map((row, i) => '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(row.month.slice(2)) + '</text>').join('') +
      '</svg><figcaption>' + legend.join('') + ' · 按各自峰值缩放，缺报不连线</figcaption></figure>';
  }


  function renderSites(state, root, ctx, opts) {
    ensure(state); opts = opts || {};
    var items = state.sites.items, S = summary(state);
    var editing = opts.edit ? items.filter(function (x) { return x.id === opts.edit; })[0] : null;
    var e = editing || { name: '', domain: '', kw: '', station: '站一', launch: '', status: '筹备', host: '', money: '' };
    root.innerHTML = '<div class="tool-wrap">' +
      '<div class="stat-grid site-sum"><div class="stat"><span class="card-ico">' + navI('#me-sites', 'ledger') + '</span><b id="sites-count">' + items.length + '</b><small>站点数</small></div>' +
      '<div class="stat"><span class="card-ico">' + I('flag') + '</span><b>' + items.filter(function (s) { return s.status !== '筹备' && s.status !== '暂停'; }).length + '</b><small>已上线及以上</small></div>' +
      '<div class="stat"><span class="card-ico">' + I('chart') + '</span><b>' + (S.t?.clicks ?? '未记录') + '</b><small>' + (S.month || '最近月') + ' 点击</small></div>' +
      '<div class="stat"><span class="card-ico">' + I('coin') + '</span><b>' + incomeText(S.all) + '</b><small>累计收入 · 累计点击 ' + (S.all.clicks ?? '未记录') + '</small></div></div>' +
      '<section class="block glass tool-card"><h2 class="block-title">' + navI('#me-sites', 'ledger') + (editing ? '编辑站点' : '登记一个站点') + '</h2><form id="site-form" class="form-grid" autocomplete="off">' +
      sf('name', '名称', '我的 PDF 小站', e.name, 'required') + sf('domain', '域名', 'pdfmergetool.com', e.domain) + sf('kw', '主词', 'pdf merge tool', e.kw) +
      '<label class="fld"><span>对应站</span><select id="site-station">' + optList(STATIONS, e.station) + '</select></label>' +
      '<label class="fld"><span>上线日</span><input type="date" id="site-launch" value="' + esc(e.launch) + '" /></label>' +
      '<label class="fld"><span>状态</span><select id="site-status">' + optList(STATUS, e.status) + '</select></label>' +
      sf('host', '托管', 'GitHub Pages', e.host) + sf('money', '变现方式', 'AdSense / 联盟 / 暂无', e.money) +
      '<div class="tool-actions fld-wide"><button type="submit" class="btn btn-primary btn-sm">' + (editing ? '保存修改' : '加入台账') + '</button>' + (editing ? '<button type="button" class="btn btn-sm" id="site-cancel">取消</button>' : '') +
      '<button type="button" class="btn btn-sm" id="site-csv"' + (items.length ? '' : ' disabled') + '>' + I('download') + '导出 CSV</button></div></form></section>' +
      (items.length ? items.map(function (s) { return siteCard(s, opts.log === s.id); }).join('') :
        '<div class="tool-empty glass">' + global.QuestIcons.illo('star') + '<p>还没有站点。下一步：填写名称，点「加入台账」。域名和主词稍后再补。上线后每月记一次曝光和点击。</p><button type="button" class="btn btn-primary btn-sm" id="sites-empty-go">去填写站点名称</button></div>') +
      '<p class="hint">可以手动记，也可以在 <a href="#me-analytics">数据分析</a> 导入 GSC / AdSense CSV 自动按月写入。</p>' + PRIV + '</div>';

    var sitesGo = root.querySelector('#sites-empty-go');
    if (sitesGo) sitesGo.addEventListener('click', function () { var el = root.querySelector('#site-name'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } });
    root.querySelector('#site-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var g = function (k) { return root.querySelector('#site-' + k).value.trim(); };
      var data = { name: g('name'), domain: cleanDomain(g('domain')), kw: g('kw'), station: g('station'), launch: g('launch'), status: g('status'), host: g('host'), money: g('money') };
      if (!data.name) return;
      if (editing?.publicUrl && editing.domain !== data.domain) delete editing.publicUrl;
      if (editing) Object.assign(editing, data); else items.push(Object.assign({ id: uid(), logs: [] }, data));
      ctx.save(); renderSites(state, root, ctx);
    });
    var c = root.querySelector('#site-cancel'); if (c) c.addEventListener('click', function () { renderSites(state, root, ctx); });
    root.querySelector('#site-csv').addEventListener('click', function () {
      var rows = [['site', 'domain', 'keyword', 'station', 'launch', 'status', 'hosting', 'monetize', 'month', 'impressions', 'clicks', 'usd', 'cny', 'note']];
      items.forEach(function (s) {
        var base = [s.name, s.domain, s.kw, s.station, s.launch, s.status, s.host, s.money];
        if (!(s.logs || []).length) rows.push(base.concat(['', '', '', '', '', '']));
        (s.logs || []).forEach(function (l) { rows.push(base.concat([l.month, l.imp, l.clicks, l.usd, l.cny, l.note])); });
      });
      csvDownload('my-sites.csv', rows);
    });
    root.querySelectorAll('[data-site-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var s = items.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0]; if (!s) return;
        var act = b.getAttribute('data-site-act');
        if (act === 'edit') { renderSites(state, root, ctx, { edit: s.id }); root.querySelector('#site-name').focus(); return; }
        if (act === 'del') { if (global.confirm && !global.confirm('删除站点「' + s.name + '」及其月度记录？')) return; items.splice(items.indexOf(s), 1); }
        if (act === 'dellog') { s.logs.splice(+b.getAttribute('data-i'), 1); }
        ctx.save(); renderSites(state, root, ctx);
      });
    });
    root.querySelectorAll('form[data-log]').forEach(function (fm) {
      fm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var s = items.filter(function (x) { return x.id === fm.getAttribute('data-log'); })[0];
        var v = function (n) { return fm.querySelector('[name=' + n + ']').value.trim(); };
        if (!v('month')) return;
        const fields = ['imp','clicks','usd','cny'].filter(k => v(k) !== '');
        if (!fields.length && !v('note')) { fm.querySelector('[name=imp]').focus(); return; }
        const row = {...(s.logs || []).find(l => l.month === v('month')), month:v('month')};
        for (const k of fields) row[k] = Number(v(k));
        if (v('note')) row.note = v('note');
        s.logs = (s.logs || []).filter(function (l) { return l.month !== row.month; }).concat([row]).sort(function (a, b) { return a.month < b.month ? -1 : 1; });
        ctx.save(); renderSites(state, root, ctx);
      });
    });
  }
  function sf(k, label, ph, v, req) { return '<label class="fld"><span>' + label + '</span><input id="site-' + k + '" placeholder="例：' + esc(ph) + '" value="' + esc(v) + '" ' + (req || '') + ' /></label>'; }
  function siteCard(s, open) {
    let address = s.domain ? 'https://' + s.domain : '';
    if (s.publicUrl) {
      try {
        const u = new URL(s.publicUrl);
        if (['https:', 'http:'].includes(u.protocol) && !u.username && !u.password) address = u.href;
      } catch { /* 旧记录只含域名 */ }
    }
    const logs = s.logs || [], now = new Date();
    const ym = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    return '<section class="block glass tool-card site-card" data-site="' + s.id + '"><div class="site-head"><div><h3>' + esc(s.name) + ' <span class="pill">' + esc(s.station) + '</span> <span class="pill pill-st">' + esc(s.status) + '</span></h3>' +
      '<p class="hint">' + [s.domain && esc(s.domain), s.kw && '主词 ' + esc(s.kw), s.launch && '上线 ' + esc(s.launch), s.host && esc(s.host), s.money && '变现 ' + esc(s.money)].filter(Boolean).join(' · ') + '</p></div>' +
      '<div class="tool-actions"><a class="btn btn-sm" href="app.html?site=' + encodeURIComponent(s.id) + '#work">继续这个项目 →</a>' + (address ? '<a class="btn btn-sm" href="' + esc(address) + '" target="_blank" rel="noopener noreferrer">打开 ↗</a>' : '') + '<button type="button" class="btn btn-sm" data-site-act="edit" data-id="' + s.id + '">编辑</button><button type="button" class="btn btn-sm btn-danger" data-site-act="del" data-id="' + s.id + '">删除</button></div></div>' +
      (logs.length ? chart(logs) + '<div class="tbl-wrap"><table class="site-logs"><thead><tr><th>月份</th><th>曝光</th><th>点击</th><th>收入 USD</th><th>收入 CNY</th><th>备注</th><th></th></tr></thead><tbody>' +
        logs.map(function (l, i) { return '<tr><td>' + esc(l.month) + '</td><td>' + esc(l.imp ?? '未提供') + '</td><td>' + esc(l.clicks ?? '未提供') + '</td><td>' + esc(l.usd ?? '未提供') + '</td><td>' + esc(l.cny ?? '未提供') + '</td><td>' + esc(l.note) + '</td><td><button type="button" class="btn btn-sm btn-ghost" data-site-act="dellog" data-id="' + s.id + '" data-i="' + i + '" aria-label="删除这条">×</button></td></tr>'; }).join('') + '</tbody></table></div>'
        : '<p class="empty-hint">还没有月度记录。每月 1 号从 GSC「效果」抄一次上月曝光和点击就够。</p>') +
      '<form class="log-form" data-log="' + s.id + '"><label class="fld"><span>月份</span><input type="month" name="month" value="' + ym + '" required /></label>' +
      '<label class="fld"><span>曝光</span><input type="number" min="0" name="imp" inputmode="numeric" /></label><label class="fld"><span>点击</span><input type="number" min="0" name="clicks" inputmode="numeric" /></label>' +
      '<label class="fld"><span>收入 USD</span><input type="number" min="0" step="0.01" name="usd" /></label><label class="fld"><span>收入 CNY</span><input type="number" min="0" step="0.01" name="cny" /></label>' +
      '<label class="fld"><span>备注</span><input name="note" placeholder="同月留空保留原值" /></label><button type="submit" class="btn btn-sm btn-primary">记一笔</button></form></section>';
  }

  global.QuestTools = { previewFrame, fileButtons, bindFileButtons, syncFileButtons, toolFor, switchTemplate, downloadLabel, metric, sumLogs, incomeText, deployBase, releaseBase, templateNotice, downloadTemplate, addCandidate, ensure: ensure, renderKit: renderKit, renderKeywords: renderKeywords, renderSites: renderSites, score: score, label: label, gen: gen, files: files, makeZip: makeZip, download: download, summary: summary, FORMULA: FORMULA, TEMPLATES: TEMPLATES, newKeyword: newKeyword };
})(typeof window !== 'undefined' ? window : globalThis);
