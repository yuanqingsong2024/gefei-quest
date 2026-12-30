/* Shared by the independent generator and the project editor. Only store user choices. */
(function (global) {
  const tools = global.QuestSiteTemplates.templates;
  const toolbox = {
    id:'toolbox', name:'综合工具箱', desc:'组合工具、编排顺序，并为每个工具设置显示名称', icon:'wrench',
    keyword:'Everyday Tools', mark:'✦', category:'Everyday Tools',
    intro:'Choose a tool to get started. These free utilities run directly in your browser, with no account to create and no uploads required.'
  };
  const palette = [['松绿','#176452'],['靛蓝','#3d4fa6'],['葡萄紫','#713c91'],['赤陶','#aa462c'],['石墨','#334155']];
  const destinations = [['#help','使用说明','How to use'],['#about','关于','About'],['#privacy','隐私','Privacy']];
  const defaults = [{label:'How to use',href:'#help'},{label:'Privacy',href:'#privacy'}];
  // A fresh project never inherits a different site's domain, advertising or billing.
  function imageStarter() {
    return {
      template:'toolbox', pageMode:'multi', toolIds:['compress','convert','resize','crop','rotate','pdf'],
      keyword:'Free online image tools',
      intro:'Compress, convert, resize, crop or rotate images and combine photos into a PDF. Everything runs in your browser. No uploads or sign-up.',
      design:{brand:'Pixel Ferry',color:'#2851bc',imageStudio:true,links:[
        {label:'Compress',href:'#tool-compress'}, {label:'Convert',href:'#tool-convert'}, {label:'Resize',href:'#tool-resize'},
        {label:'Crop',href:'#tool-crop'}, {label:'Rotate',href:'#tool-rotate'}, {label:'PDF',href:'#tool-pdf'}, {label:'Privacy',href:'#privacy'}
      ]},
      toolLabels:{compress:'Image compressor',convert:'Image converter',resize:'Image resizer',crop:'Image cropper',rotate:'Rotate & flip',pdf:'JPG to PDF'},
      pageSeo:{
        pdf:{suggestion:'JPG to PDF Converter – Combine Images Online',
          desc:'Convert JPG to PDF in your browser for free. Combine up to 12 photos, reorder pages and export A4, US Letter or image-sized pages without uploading.'},
        crop:{suggestion:'Crop Images Online to Square, Portrait or 16:9',
          desc:'Crop a JPG, PNG or WebP online without uploading. Choose a square, 4:5, 9:16 or 16:9 frame, move it over your subject and download the result.'},
        rotate:{suggestion:'Rotate or Flip Images Online',
          desc:'Turn JPG, PNG and WebP photos by 90, 180 or 270 degrees. Mirror a photo horizontally or flip it vertically, then download it in your browser.'},
        compress:{suggestion:'Compress Images to a Target Size in KB',
          desc:'Compress JPG, PNG or WebP to a target such as 100 KB, 200 KB or 1 MB. Adjust quality and dimensions, then download a JPEG or WebP without uploading.'},
        resize:{suggestion:'Resize Images in Pixels and KB Online',
          desc:'Resize a JPG, PNG or WebP without cropping or fill an exact frame. Target 20 KB, 50 KB or 100 KB while keeping the chosen pixel dimensions. No upload.'},
        convert:{suggestion:'Free Image Converter for JPG, PNG & WebP',
          desc:'Switch between PNG, JPEG and WebP in your browser. Keep the original dimensions, preview the result and download a new file without uploading your image.'}
      },
      toolContent:{
        pdf:{faq:[
          {question:'How do I combine several JPGs into one PDF?',answer:'Add the files together or in batches. Check the numbered list, use the arrows to reorder it and press Create PDF. There is one image per page.'},
          {question:'Does this tool send my files to a server?',answer:'The conversion runs locally in your browser. Names and images stay on your device. Download the PDF before closing the tab.'},
          {question:'Will text in my photos be searchable?',answer:'The PDF contains pictures only. It does not perform OCR. Images use JPEG compression with a maximum edge of 2,480 pixels. Review small print before sharing.'}
        ]},
        crop:{faq:[
          {question:'How can I crop a photo for a profile picture?',answer:'Choose Square and drag the frame over your face. Leave a margin around the edges in case the app displays the picture in a circle.'},
          {question:'Can I crop without resizing?',answer:'Yes. Cropping keeps the source pixels inside the selection. Check the output dimensions under the frame. Choose PNG to avoid another lossy JPEG encode.'},
          {question:'Why is a position slider disabled?',answer:'At full size a frame may already span the width or height. Reduce the frame size to move it along that axis.'}
        ]},
        rotate:{faq:[
          {question:'How do I fix a sideways phone photo?',answer:'Check the preview first. Choose the quarter turn that makes the subject upright. The downloaded image has the rotation applied to its pixels.'},
          {question:'How do I mirror an image without rotating it?',answer:'Select No rotation and Horizontal mirror. Check lettering in the preview, since mirroring reverses text too.'},
          {question:'Can I keep a transparent background?',answer:'Choose PNG or WebP. JPEG fills transparent pixels with white. Only a single still frame is exported.'}
        ]},
        compress:{
          guide:'Choose a JPEG, PNG or WebP file up to 25 MB. Pick WebP for transparency or JPEG for a photo on a white background.\nStart at 78% quality. For an upload limit, enter a target in KB. The compressor lowers quality first, then reduces dimensions if needed. Leave the target blank for manual control.\nPress Compress image. Compare the preview and file sizes. Lower the quality or edge length if needed, then download your copy.',
          faq:[
            {question:'Can I compress a photo below 200 KB?',answer:'Enter 200 in Target size for a limit of 200,000 bytes. If a form requires strictly less than 200 KB, enter 199. Check the actual byte count in the preview.'},
            {question:'Can I compress a PNG without losing transparency?',answer:'Choose WebP as the output format to keep transparent pixels. If the image needs to stay a PNG, use the converter. JPEG replaces transparency with white.'},
            {question:'Why did the file get bigger?',answer:'A file that is already optimized may grow when re-encoded. Try WebP or a shorter edge. Keep the original if it is smaller and looks just as good.'},
            {question:'Which images can I use?',answer:'Use still JPEG, PNG or WebP files. Only a single frame is saved. Output is limited to 16 megapixels and 8192 px per side. WebP export depends on your browser.'}
          ]
        },
        resize:{
          guide:'Select a JPG, PNG or WebP file up to 25 MB. Choose a preset or enter dimensions in pixels.\nTo set just the width, clear the height. For a square photo, set both sides to 1080 and choose Fit without cropping or Fill with center crop.\nChoose JPEG or WebP for a target in KB. Press Resize image, check the dimensions and review the preview before downloading.',
          faq:[
            {question:'How do I resize an image for Instagram without cropping?',answer:'Choose the 1080 × 1080 square or 1080 × 1350 portrait preset and Fit without cropping. JPEG fills extra space with white. PNG and WebP leave it transparent.'},
            {question:'Can I resize a photo to 600 pixels wide?',answer:'Enter 600 for width and clear the height. A 1600 × 900 original becomes 600 × 338 after rounding to whole pixels.'},
            {question:'Why does enlarging a photo look soft?',answer:'Enlargement cannot recover missing detail. Start with the highest resolution original. Output is limited to 16 megapixels and 8192 px on either side.'},
            {question:'Will resizing meet a file size limit?',answer:'Set Target size to 20 KB, 50 KB or a custom maximum. JPEG and WebP adjust quality while keeping the selected pixel dimensions. If the image cannot fit, you will see an error instead of a smaller frame.'}
          ]
        },
        convert:{
          guide:'Choose a still PNG, JPEG or WebP image up to 25 MB.\nChoose PNG for transparent graphics, JPEG for broad photo compatibility or WebP for a web page.\nPress Convert image, check the preview and download the result. Use the resizer for exact pixel dimensions.',
          faq:[
            {question:'How do I convert WebP to JPG?',answer:'Choose your WebP file, select JPEG and press Convert image. The downloaded file ends in .jpg. JPG and JPEG refer to the same format.'},
            {question:'Should I convert PNG to JPG or WebP?',answer:'For a photo that needs to open in older apps, choose JPEG. For a web graphic with a transparent background, choose WebP. Use PNG if you need to preserve sharp text without additional lossy compression.'},
            {question:'Will the background stay transparent?',answer:'PNG and WebP can preserve transparent pixels. JPEG puts them on white. Converting a JPEG back to PNG cannot restore lost transparency.'},
            {question:'Will this change the dimensions or keep animation?',answer:'The converter keeps pixel dimensions and exports a single still frame. Output is limited to 16 megapixels and 8192 px per side. Some browsers cannot export WebP.'}
          ]
        }
      }
    };
  }
  const text = (s, max) => typeof s === 'string' ? s.slice(0,max) : '';
  const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const known = id => tools.find(t => t.id === id);
  function selected(kit) {
    const ids = Array.isArray(kit.toolIds) ? [...new Set(kit.toolIds)].filter(known) : [];
    return ids.length ? ids : ['words','json','qr'];
  }
  function external(href) {
    if (!/^https:\/\/[^/]/i.test(href) || /[\s\\<>"\x00-\x1f]/.test(href)) return false;
    try {
      const url = new URL(href);
      return !!url.hostname && !url.username && !url.password;
    } catch { return false; }
  }
  const {publicHost} = global.QuestSiteUrl;
  const publicLink = href => external(href) && publicHost(new URL(href).hostname);
  const slugs = {
    words:'word-counter', discount:'stacked-discount-calculator', percent:'percentage-calculator',
    timer:'countdown-timer', compress:'image-compressor', convert:'image-converter', resize:'image-resizer', crop:'image-cropper', rotate:'rotate-image', pdf:'jpg-to-pdf',
    json:'json-formatter', qr:'qr-code-generator', timestamp:'unix-timestamp-converter'
  };
  function pageSettings(kit, items, brand) {
    const used = new Set();
    for (const item of items) {
      const id = item.tool.id;
      const saved = kit.pageSeo?.[id];
      const raw = typeof saved?.slug === 'string' ? saved.slug : '';
      const slug = raw.trim() || slugs[id];
      const valid = slug.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
        !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(slug);
      const subject = text(saved?.suggestion,100).trim() || item.label;
      const defaultTitle = brand && !subject.toLowerCase().includes(brand.toLowerCase()) ? subject + ' · ' + brand : subject;
      const input = {slug:raw, title:text(saved?.title,160), desc:text(saved?.desc,500)};
      item.seo = {input, defaultTitle, title:input.title.trim() || defaultTitle, desc:input.desc.trim() || item.tool.intro,
        error:!valid ? '请用小写字母、数字和中划线，最长 64 个字符，避开系统保留名。' :
          used.has(slug) ? '此路径已被其他工具使用。' : '', slug};
      if (valid) used.add(slug);
    }
    // An incomplete edit must never create an unsafe ZIP path or overwrite another entry.
    for (const {tool,seo} of items) {
      if (seo.error) {
        seo.slug = slugs[tool.id];
        while (used.has(seo.slug)) seo.slug += '-draft';
        used.add(seo.slug);
      }
      seo.path = seo.slug + '/';
    }
  }
  const affinity = {
    words:['timer','qr','json'], timer:['words','timestamp'], discount:['percent'], percent:['discount'],
    compress:['convert','resize','qr'], convert:['compress','resize','pdf','qr'], resize:['compress','crop','convert'], crop:['resize','rotate','compress'], rotate:['crop','convert','pdf','resize'], pdf:['rotate','crop','compress'], qr:['convert','compress','words'],
    json:['timestamp','words','qr'], timestamp:['json','timer']
  };
  const maxFaq = 10;
  function toolContent(kit, tool, items) {
    const saved = kit.toolContent?.[tool.id];
    const guide = typeof saved?.guide === 'string' ? text(saved.guide,4000) : tool.guide;
    const rows = Array.isArray(saved?.faq) ? saved.faq.slice(0,maxFaq).map(row => ({
      question:text(row?.question,200), answer:text(row?.answer,2000)
    })) : [{question:tool.question,answer:tool.answer}];
    const faq = [], seen = new Set();
    let error = '', invalid;
    for (const [index,row] of rows.entries()) {
      const question = row.question.trim(), answer = row.answer.trim();
      if (!question && !answer) continue;
      const key = question.toLowerCase().replace(/\s+/g,' ');
      if (!question || !answer) { invalid ||= {index,field:question?'answer':'question'}; error ||= '请补全问题和回答，或删除这一条。'; continue; }
      if (seen.has(key)) { invalid ||= {index,field:'question'}; error ||= '常见问题有重复，请合并或改写。'; continue; }
      seen.add(key);
      faq.push({question,answer});
    }
    // Store stable IDs. Resolve URLs only after the current selection and paths are known.
    const others = items.filter(item => item.tool.id !== tool.id);
    const mode = ['manual','off'].includes(saved?.mode) ? saved.mode : 'auto';
    const chosen = Array.isArray(saved?.chosen) ? [...new Set(saved.chosen)].filter(id => known(id) && id !== tool.id) : [];
    const auto = (affinity[tool.id] || []).filter(id => others.some(item => item.tool.id === id));
    if (!auto.length && others.length) auto.push(others[0].tool.id);
    const ids = mode === 'manual' ? chosen : mode === 'auto' ? auto : [];
    const related = ids.map(id => others.find(item => item.tool.id === id)).filter(Boolean)
      .slice(0,mode === 'auto' ? 3 : others.length).map(({tool,label,seo}) =>
        ({label,href:seo ? '../'+seo.path : '#tool-'+tool.id}));
    return {guide,steps:(guide.trim() || tool.guide).split(/\r?\n/).map(s => s.trim()).filter(Boolean),
      rows,faq,error,invalid,mode,chosen,related};
  }
  function checkPages(design,title,desc) {
    const invalid = design.items.filter(item => item.content.error).map(item => item.tool.name);
    const issues = invalid.length ? ['检查「'+invalid.join('、')+'」的常见问题'] : [];
    if (!design.paged) return issues;
    const normalize = value => value.trim().replace(/\s+/g,' ').toLowerCase();
    const titles = new Set([normalize(title)]), descriptions = new Set([normalize(desc)]);
    const problems = [];
    for (const {tool,seo} of design.items) {
      if (seo.error) seo.invalid='slug';
      else if (titles.has(normalize(seo.title))) {
        seo.error='SEO 标题与其他页面重复。';
        seo.invalid='title';
      } else if (descriptions.has(normalize(seo.desc))) {
        seo.error='描述与其他页面重复。';
        seo.invalid='desc';
      }
      titles.add(normalize(seo.title));
      descriptions.add(normalize(seo.desc));
      if (seo.error) problems.push(tool.name);
    }
    if (problems.length) issues.push('检查「'+problems.join('、')+'」的独立网址和 SEO 设置');
    return issues;
  }
  function settings(kit) {
    const spec = kit.design || {};
    const brand = text(spec.brand,48);
    const logo = typeof spec.logo === 'string' && spec.logo.length <= 65000 &&
      /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(spec.logo) ? spec.logo : '';
    const color = /^#[0-9a-f]{6}$/i.test(spec.color) ? String(spec.color) : palette[0][1];
    const ids = selected(kit);
    const multi = kit.template === toolbox.id;
    const items = (multi ? ids : [kit.template].filter(known)).map(id => {
      const tool = known(id);
      return {tool, label:text(kit.toolLabels?.[id],50).trim() || tool.keyword};
    });
    const paged = multi && kit.pageMode === 'multi';
    if (paged) pageSettings(kit,items,brand.trim());
    for (const item of items) item.content = toolContent(kit,item.tool,items);
    const targets = destinations.concat(multi ? items.map(({tool,label}) => ['#tool-'+tool.id,tool.name,label]) : []);
    const links = (Array.isArray(spec.links) ? spec.links : defaults).slice(0,7).map(row => {
      const href = text(row?.href,1024).trim(), label = text(row?.label,40);
      const target = targets.find(t => t[0] === href);
      const inactive = href.startsWith('#tool-') && !!known(href.slice(6)) && !target;
      const valid = !!label.trim() && (!!target || publicLink(href));
      return {href, label, valid, inactive};
    });
    const offers = global.QuestSiteOffers.read(kit,items,publicLink);
    const config=kit.analytics||{};
    const measurement=config.ga4===true?String(config.measurement||'').trim().toUpperCase():'';
    const verification=config.gsc===true?String(config.verification||'').trim():'';
    const badMeasurement=config.ga4===true && (!/^G-[A-Z0-9]{6,20}$/.test(measurement) || /^G-(?:X+|0+)$/.test(measurement));
    const error=badMeasurement?'请核对 Google Analytics 的 G- 衡量 ID':
      config.gsc===true && !/^[a-zA-Z0-9_-]{10,150}$/.test(verification)?'请填写 Search Console 验证标签的 content 值':'';
    const analytics={measurement,verification,error,field:badMeasurement?'measurement':'verification'};
    const imageStudio = spec.imageStudio === true && paged && ids.every(id=>['compress','convert','resize','crop','rotate','pdf'].includes(id)) &&
      ids.includes('compress') && ids.includes('convert');
    const guides = imageStudio ? global.QuestSiteTemplates.imageGuides.filter(guide =>
      ids.includes(guide.tool) && !items.some(item => item.seo.path===guide.path)) : [];
    return {brand,logo,color,items,links,targets,ids,multi,paged,offers,analytics,imageStudio,guides};
  }

  function syncSeo(root, kit) {
    if (kit.template !== toolbox.id && !known(kit.template)) return;
    const g = global.QuestTools.gen(kit);
    const base = global.QuestTools.releaseBase(kit.domain) || '/';
    const setup = root.querySelector('[data-google-setup]');
    if (setup) {
      setup.hidden = base === '/';
      setup.querySelector('code').textContent = base;
      const sitemap = setup.querySelector('[data-google-map]');
      sitemap.href = sitemap.textContent = base+'sitemap.xml';
      const help = setup.querySelector('[data-subdirectory-map]');
      help.hidden = base==='/' || new URL(base).pathname==='/';
      if (help.hidden) help.open=false;
      help.querySelector('a').href = help.hidden ? '' : new URL('/robots.txt',base).href;
      help.querySelector('samp').textContent = help.hidden ? '' : 'Sitemap: '+base+'sitemap.xml';
      setup.querySelector('[data-search-console]').href =
        'https://search.google.com/search-console?resource_id='+encodeURIComponent(base);
    }
    for (const {tool,seo,content} of g.design.items) {
      const row = root.querySelector('[data-seo-id="'+tool.id+'"]');
      if (!row || !!row.querySelector('[data-page-path]') !== !!seo) continue;
      row.querySelector('[data-issue]').textContent = [seo?.error,content.error].filter(Boolean).join(' ');
      row.querySelector('[data-faq-error]').textContent = content.error;
      const list = row.querySelector('[data-recommendations]');
      if (list) list.textContent = content.related.map(r => r.label).join(' · ') || '当前没有推荐链接';
      if (!seo) continue;
      row.querySelector('[data-seo="title"]').placeholder = seo.defaultTitle;
      row.querySelector('[data-page-path]').textContent = base + seo.path;
      row.querySelector('[data-page-title]').textContent = seo.title;
      row.querySelector('[data-page-desc]').textContent = seo.desc;
    }
  }

  function mount(root, model, commit) {
    const pick = root.querySelector('[data-tool-selection]');
    const design = root.querySelector('[data-site-design]');
    const choice = id => '<label class="builder-choice"><input type="checkbox" value="' + id + '" data-include> ' + known(id).name + '</label>';
    pick.innerHTML = `<div data-combine><div class="site-mode page-mode" role="group" aria-label="工具箱页面结构">
        <button type="button" data-layout="single">单页切换</button>
        <button type="button" data-layout="multi">多页面 · 独立网址</button>
      </div>
      <p class="hint" data-mode-note></p>
      <div class="builder-head"><b data-total></b><button class="btn btn-sm" type="button" data-all>全选</button></div>
      <div class="builder-grid">${tools.map(t => choice(t.id)).join('')}</div>
      <p class="hint">按勾选顺序排列。可在下方调整位置和英文名称，至少保留一个工具。</p>
      <div class="builder-list"></div></div>
      <div data-page-settings>
        <h3 data-content-title></h3>
        <p class="hint" data-content-note></p>
        <div class="builder-pages"></div>
      </div>`;
    design.innerHTML = `<details class="kit-options builder-design"><summary>品牌、Logo 与导航 <small data-brand-summary></small></summary>
      <div class="brand-sample"><span data-mark></span><strong data-brand></strong><div data-menu></div></div>
      <div class="form-grid">
        <label class="fld"><span>品牌名称</span><input data-brand-name maxlength="48" placeholder="例如 Studio Tools"></label>
        <div class="fld"><span>主题配色</span><div class="builder-colors">${palette.map(([name,color]) =>
          '<button type="button" aria-label="' + name + '" title="' + name + '" data-swatch="' + color + '" style="background:' + color + '"></button>').join('')}
          <input type="color" aria-label="自定义主题色" title="自定义主题色" data-color></div></div>
        <div class="fld fld-wide"><label><span>上传 Logo（PNG、JPEG、WebP，最大 5 MB）</span><input type="file" data-logo accept="image/png,image/jpeg,image/webp"></label>
          <div><button type="button" data-remove-logo class="btn btn-sm">移除 Logo</button></div></div>
      </div>
      <p class="hint" aria-live="polite" data-logo-status></p>
      <div class="builder-head"><b>顶部导航</b><button type="button" class="btn btn-sm" data-add>添加链接</button></div>
      <p class="hint">最多 7 项。可指向站内栏目、工具或外部 HTTPS 网址。删除导航项不会删除页面内容。</p>
      <div class="builder-links"></div>
      <p class="hint" aria-live="polite" data-link-status></p>
    </details><details class="kit-options builder-earn"></details>
    <details class="kit-options builder-analytics">
      <summary>流量与搜索 <small data-analytics-summary></small></summary>
      <div class="offer-group">
        <div data-google-setup hidden style="overflow-wrap:anywhere">
          <p>在 <a href="https://search.google.com/search-console" data-search-console target="_blank" rel="noopener noreferrer">Search Console</a> 添加网址前缀 <code></code>。验证归属后提交 <a data-google-map target="_blank" rel="noopener noreferrer"></a>。</p>
          <details data-subdirectory-map hidden>
            <summary>子目录网站如何让 Google 找到地图？</summary>
            <p>Google 从<a target="_blank" rel="noopener noreferrer">域名根目录的 robots.txt</a> 读取地图入口。子目录内的同名文件不生效。如果你有根目录管理权限，先检查现有内容，缺少下方声明时只追加这一行。</p>
            <samp style="user-select:all"></samp>
            <p class="hint">没有根目录权限时，可直接在已验证的网址前缀下提交地图。实际网址测试成功后，还需在站点地图报告核对上次读取时间和发现页数。不要反复提交。</p>
          </details>
          <p>在 <a href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer">Google Analytics</a> 创建网站数据流。发布后，同意统计并完成一次工具操作，再核对实时报告。</p>
        </div>
        <label class="offer-toggle"><input type="checkbox" data-track="ga4"><span>Google Analytics 4<small>访客同意后统计访问和工具使用情况</small></span></label>
        <div data-track-fields="ga4" hidden><label class="fld"><span>网站数据流的衡量 ID</span><input data-track="measurement" maxlength="22" placeholder="G-XXXXXXXXXX"></label></div>
        <label class="offer-toggle"><input type="checkbox" data-track="gsc"><span>Search Console 网站验证<small>网址前缀资源 · 已通过 DNS 验证可跳过</small></span></label>
        <div data-track-fields="gsc" hidden><label class="fld"><span>HTML 验证标签或其中的 content 值</span><input data-track="verification" maxlength="260" placeholder="粘贴 Google 提供的公开验证标签"></label></div>
        <p class="hint" data-track-error aria-live="polite"></p>
        <p class="hint">静态网站可直接使用。需要后台报表或付费转化率时，在「管理后台与账号」中开启。请勿在此填写密钥。</p>
      </div>
    </details>
    <details class="kit-options builder-admin">
      <summary>管理后台与账号 <small data-admin-summary></small></summary>
      <div class="offer-group">
        <label class="offer-toggle"><input type="checkbox" data-admin="enabled"><span>生成网站管理后台<small>需私有服务端，管理员密码只在服务器设置</small></span></label>
        <div data-admin-options hidden>
          ${[['accounts','用户注册与登录','允许访客注册，登录后可跨设备查看已关联订单'],
             ['members','会员管理','管理账号状态、查看订阅期限、暂停或恢复会员访问'],
             ['orders','订单管理','搜索订单、核验支付、查看交付状态'],
             ['products','商品管理','编辑商品、上下架和新增一次性数字商品'],
             ['revenue','收入统计','按币种、渠道和付款日期统计已核实收款']].map(([key,title,note]) =>
            '<label class="offer-toggle"><input type="checkbox" data-admin="'+key+'"><span>'+title+'<small>'+note+'</small></span></label>').join('')}
          <h4>流量与转化</h4>
          <label class="offer-toggle"><input type="checkbox" data-admin="ga4Sync"><span>同步 GA4 流量和工具使用次数<small>在「流量与搜索」中配置衡量 ID，或沿用已有数据流</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="gscSync"><span>同步 Search Console 搜索词<small>需已验证的站点，在服务器授权只读访问</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="conversion"><span>付费与收入转化率<small>收入统计 · 仅计算同意统计的访问和本站验单成功的订单</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="insights"><span>自动分析优化机会<small>至少开启上面一项 · 排列工具与关键词优先级，给出 SEO 和变现建议</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="tasks"><span>优化任务中心<small>先开启自动分析 · 建立任务、记录上线，对比前后各 28 天的数据</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="planner"><span>任务优先级与每日、每周计划<small>需开启任务中心 · 按预计流量、收入、难度与成本排序，分配时间预算，跟踪上线效果</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="roi"><span>投入产出比与 AI 调整计划<small>需开启任务计划 · 可只在本地计算 ROI，部署后分别授权 AI 调整优先级和日周计划</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="costs"><span>自动记账与 AI 预算分配<small>需开启投入产出比 · 记录工时、AI 费用和其他支出。部署后可单独授权预算分配</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="limits"><span>预算上限、预警与自动止损<small>需开启自动记账 · 设置日、周、月上限，按历史收益暂停或优先安排待办</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="trials"><span>低收益复盘与小额复测<small>需开启预算上限 · 分析原因，限额复测，按实绩恢复或停止投入</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="strategies"><span>优化策略知识库<small>需开启小额复测 · 总结成功与失败经验，优先复用高收益方案，避免重复亏损</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="discovery"><span>AI 策略发现与多站共享<small>需开启优化策略知识库 · 按工具特点匹配经验，生成可审核的新方案。站点间仅交换汇总数据</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="portfolio"><span>多网站统一管理<small>需开启 AI 策略发现与多站共享 · 跨服务器同步、收益对比与 AI 预算分配。部署后逐站授权</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="growth"><span>多站盈利分析与运营报告<small>需开启多网站统一管理 · 逐站授权周趋势、AI 增长评估、动态预算、连续亏损暂停与预警</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="recovery"><span>亏损站点复盘与小额复测<small>需开启多站盈利分析 · AI 改进方案、限额试验、达标恢复与止损。需部署后单独授权</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="playbook"><span>跨网站运营策略知识库<small>需开启亏损站点复盘 · 总结已核实的复测结果，按网站特点推荐高回报方案并拦截重复亏损。部署后逐站授权</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="experiments"><span>跨站新策略试验与推广<small>需开启跨网站运营策略知识库 · AI 根据实际经营数据提出方案，限额试投，达标后逐站推广。各阶段独立授权</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="publishing"><span>从任务生成并发布 SEO 内容<small>需开启任务中心 · 对比草稿、确认发布和回滚版本，仅在部署的 Node 站点生效</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="seoAI"><span>AI 批量生成与审核<small>需开启内容发布 · 在服务器配置兼容 Chat Completions 的 API。选定任务后才发送数据，可能产生费用</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="reports"><span>运营报告与邮件通知<small>需开启任务中心 · 部署后可分别设置日报、周报、月报、任务通知和异常提醒</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="reportAI"><span>AI 运营分析与优化任务<small>需开启运营报告 · 对比相邻周期，部署后分别授权 AI 分析与自动建任务，可独立于 SEO 草稿使用</small></span></label>
          <label class="offer-toggle"><input type="checkbox" data-admin="automation"><span>定时优化与自动复盘<small>需开启任务中心 · 部署后在后台分别启用定时分析、AI 草稿、预约发布和自动回滚</small></span></label>
          <p class="hint" data-insights-hint hidden>建议仅在后台显示。开启转化统计时，经访客同意记录首次成功使用的工具，关联其后发起的订单。不会自动修改页面或开通收费。</p>
          <h4>交易与会员扩展</h4>
          ${[['refunds','订单退款','订单管理 · 确认管理密码后原路全额退款'],
             ['partialRefunds','允许部分退款','订单退款 · 按实付余额分次退回，退清后暂停本期访问'],
             ['cancelAfterRefund','退款后取消订阅','订单退款 · 每次单独勾选，平台确认退款后才停止续费'],
             ['resend','手动补发邮件','订单管理 · 仅发至平台返回的付款邮箱，需配置 Resend'],
             ['coupons','优惠码管理','一次性商品 · 按商品或全站设置折扣及有效期'],
             ['levels','会员等级与权限','会员管理与用户注册登录 · 设置等级、有效期和可领取的商品'],
             ['income','统一收入统计','收入统计 · 录入或批量导入广告、联盟收入，按币种汇总'],
             ['adsenseSync','同步 AdSense 预估收入','统一收入统计 · 按网站域名同步，服务器配置 Google 只读授权'],
             ['awinSync','同步 Awin 佣金','统一收入统计 · 按发布商账号同步已批准佣金，服务器配置令牌']].map(([key,title,note]) =>
            '<label class="offer-toggle"><input type="checkbox" data-admin="'+key+'"><span>'+title+'<small>'+note+'</small></span></label>').join('')}
          <p class="hint" data-ops-hint></p>
          <p class="hint">部署后访问 <code>_store/admin</code>。收款需在「网站变现」中开启 Stripe 或 PayPal 自动验单。外部付款链接不会同步。</p>
        </div>
      </div>
    </details>`;
    const $ = selector => root.querySelector(selector);
    const renderOffers = global.QuestSiteOffers.mount($('.builder-earn'),model,commit,() => settings(model()).offers,esc);
    function renderTracking() {
      const config=model().analytics||{};
      const names=[];
      for (const field of design.querySelectorAll('[data-track]')) {
        const key=field.dataset.track;
        if (field.type==='checkbox') {
          field.checked=config[key]===true;
          $('[data-track-fields="'+key+'"]').hidden=!field.checked;
          if (field.checked) names.push(key==='ga4'?'GA4':'Search Console');
        } else if (field!==document.activeElement) field.value=config[key]||'';
      }
      const error=settings(model()).analytics.error;
      $('[data-analytics-summary]').textContent=error?'待完善':names.length?names.join(' · ')+' · 已填写，发布后验证':'默认关闭';
      $('[data-track-error]').textContent=error;
    }
    $('.builder-analytics').oninput=e=>{
      const f=e.target;
      if (!f.dataset.track) return;
      if (f.dataset.track==='verification') {
        const tag=f.value.trim().match(/^<meta\s+name=["']google-site-verification["']\s+content=["']([\w-]{10,150})["']\s*\/?\s*>$/i);
        if (tag) f.value=tag[1];
      }
      commit({analytics:{...model().analytics,[f.dataset.track]:f.type==='checkbox'?f.checked:f.value}});
      renderTracking();
    };
    function renderAdmin() {
      const spec=model().admin || {};
      const active=spec.enabled===true;
      $('[data-admin-summary]').textContent=active ? (spec.accounts===true ? '后台与注册已开启' : '仅后台') : '默认关闭';
      $('[data-admin-options]').hidden=!active;
      const noRefund=spec.orders===false || spec.refunds!==true;
      const noIncome=spec.revenue===false || spec.income!==true;
      const noReports=spec.ga4Sync!==true && spec.gscSync!==true && (spec.revenue===false || spec.conversion!==true);
      $('[data-insights-hint]').hidden=noReports || spec.insights!==true;
      const noPublishing=noReports || spec.insights!==true || spec.tasks!==true;
      const noTrials=noPublishing || spec.planner!==true || spec.roi!==true || spec.costs!==true || spec.limits!==true;
      const noPlaybook=noTrials || spec.trials!==true || spec.strategies!==true || spec.discovery!==true || spec.portfolio!==true || spec.growth!==true || spec.recovery!==true;
      const depends={experiments:noPlaybook || spec.playbook!==true,playbook:noPlaybook,recovery:noTrials || spec.trials!==true || spec.strategies!==true || spec.discovery!==true || spec.portfolio!==true || spec.growth!==true,growth:noTrials || spec.trials!==true || spec.strategies!==true || spec.discovery!==true || spec.portfolio!==true,portfolio:noTrials || spec.trials!==true || spec.strategies!==true || spec.discovery!==true,discovery:noTrials || spec.trials!==true || spec.strategies!==true,strategies:noTrials || spec.trials!==true,trials:noTrials,limits:noPublishing || spec.planner!==true || spec.roi!==true || spec.costs!==true,costs:noPublishing || spec.planner!==true || spec.roi!==true,roi:noPublishing || spec.planner!==true,planner:noPublishing,reportAI:noPublishing || spec.reports!==true,reports:noPublishing,automation:noPublishing,seoAI:noPublishing || spec.publishing!==true,publishing:noPublishing,tasks:noReports || spec.insights!==true,insights:noReports,conversion:spec.revenue===false,partialRefunds:noRefund,cancelAfterRefund:noRefund,adsenseSync:noIncome,awinSync:noIncome,
        refunds:spec.orders===false,resend:spec.orders===false,levels:spec.members===false || spec.accounts!==true,income:spec.revenue===false};
      for (const field of design.querySelectorAll('[data-admin]')) {
        const key=field.dataset.admin;
        field.disabled=!!depends[key];
        field.checked=!field.disabled && (['orders','products','members','revenue'].includes(key) ? spec[key]!==false : spec[key]===true);
      }
      $('[data-ops-hint]').textContent=Object.values(depends).some(Boolean) ? '灰色选项需先开启说明中对应的模块。关闭依赖会暂停相关功能并保留设置。' : '';
    }
    $('.builder-admin').onchange=e=>{
      const key=e.target.dataset.admin;
      if (!key) return;
      commit({admin:{...model().admin,[key]:e.target.checked}});
      renderAdmin();
    };
    const updateDesign = patch => commit({design:{...model().design,...patch}});
    const readLinks = () => settings(model()).links.map(({label,href}) => ({label,href}));
    function patchLink(i, changes) {
      const links = readLinks();
      links[i] = {...links[i],...changes};
      updateDesign({links});
    }
    function arrows(i,n,name) {
      return '<div class="builder-order">' + ['上移','下移'].map((verb,j) =>
        '<button type="button" class="btn btn-sm" data-move="' + (j ? 1 : -1) + '" aria-label="' + verb + esc(name) + '"' +
        (i === (j ? n-1 : 0) ? ' disabled' : '') + '>' + (j ? '↓' : '↑') + '</button>').join('') + '</div>';
    }
    function sample() {
      const s = settings(model());
      const current = s.multi ? toolbox : known(model().template);
      if (!current) return;
      const brand = s.brand.trim() || current.category;
      $('[data-brand-summary]').textContent = brand;
      $('[data-brand]').textContent = brand;
      $('[data-menu]').textContent = s.links.filter(l => l.valid).map(l => l.label).join('　');
      $('[data-mark]').innerHTML = s.logo ? '<img alt="Logo" src="' + s.logo + '">' : esc(s.brand.trim() ? Array.from(brand)[0] : current.mark);
      $('.brand-sample').style.setProperty('--sample',s.color);
      $('[data-remove-logo]').hidden = !s.logo;
      $('[data-color]').value = s.color;
      design.querySelectorAll('[data-swatch]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.swatch === s.color)));
      $('[data-link-status]').textContent = s.links.some(l => !l.inactive && !l.valid) ? '请补全导航名称和有效的 HTTPS 链接，或删除空项后再下载上线包。'
        : s.links.some(l => l.inactive) ? '未选工具的链接已暂停，重新添加对应工具即可恢复。' : '';
    }
    function editor(tool,c,items) {
      const related = items.filter(item => item.tool !== tool);
      return `<div class="builder-content">
        <label class="fld"><span>使用教程 · 每行一步，留空使用默认说明</span>
          <textarea data-guide rows="4" maxlength="4000" placeholder="${esc(tool.guide)}">${esc(c.guide)}</textarea></label>
        <div class="builder-head"><b>常见问题</b>
          <button class="btn btn-sm" type="button" data-faq-add${c.rows.length >= maxFaq ? ' disabled' : ''}>添加问答</button></div>
        ${c.rows.map((row,i) => `<div class="builder-faq" data-faq-row="${i}">
          <label class="fld"><span>问题 ${i+1}</span><textarea data-faq="question" rows="2" maxlength="200">${esc(row.question)}</textarea></label>
          <button class="btn btn-sm" type="button" data-faq-delete aria-label="删除问答 ${i+1}">删除</button>
          <label class="fld fld-wide"><span>回答 ${i+1}</span><textarea data-faq="answer" maxlength="2000" rows="3">${esc(row.answer)}</textarea></label>
        </div>`).join('')}
        <p class="hint" data-faq-error aria-live="polite"></p>
        <p class="hint">最多 ${maxFaq} 条，空白问答不展示。${c.rows.length ? '' : '<button type="button" class="btn btn-sm" data-faq-default>恢复默认问答</button>'}</p>
        ${!related.length ? '' : `<label class="fld"><span>相关工具推荐</span>
          <select data-related-mode>${[['auto','自动推荐 · 最多 3 个'],['manual','手动选择 · 按勾选顺序'],['off','关闭推荐']].map(([v,label]) =>
            '<option value="'+v+'"'+(c.mode === v ? ' selected' : '')+'>'+label+'</option>').join('')}</select></label>
          ${c.mode !== 'manual' ? '' : `<div class="builder-grid">${related.map(({tool:t}) =>
            `<label class="builder-choice"><input type="checkbox" data-related value="${t.id}"${c.chosen.includes(t.id) ? ' checked' : ''}>${t.name}</label>`).join('')}</div>`}
          ${c.mode === 'off' ? '' : '<p class="hint" data-recommendations></p>'}
          ${c.mode === 'manual' && c.chosen.length > c.related.length ? '<p class="hint">未选入本站的工具已暂停推荐，重新加入后恢复。</p>' : ''}`}
      </div>`;
    }
    function editContent(field, patch) {
      const id = field.closest('[data-seo-id]').dataset.seoId;
      const all = model().toolContent || {};
      commit({toolContent:{...all,[id]:{...all[id],...patch}}});
    }
    function currentContent(field) {
      const id = field.closest('[data-seo-id]').dataset.seoId;
      return settings(model()).items.find(item => item.tool.id === id).content;
    }
    function render() {
      const kit = model(), s = settings(kit);
      $('[data-combine]').hidden = !s.multi;
      pick.hidden = !s.items.length;
      design.hidden = !s.multi && !known(kit.template);
      if (design.hidden) return;
      renderOffers();
      renderAdmin();
      renderTracking();
      pick.querySelectorAll('[data-layout]').forEach(b => b.setAttribute('aria-pressed',String((b.dataset.layout === 'multi') === s.paged)));
      $('[data-mode-note]').textContent = s.paged
        ? '生成目录首页和每个工具的独立页面，搜索引擎可分别抓取。跨页时请先保存结果。'
        : '所有工具共用首页和搜索摘要。在同一页切换工具，保留本次输入。';
      $('[data-content-title]').textContent = s.paged ? '独立网址与 SEO · 工具页内容' : '工具页内容';
      $('[data-content-note]').textContent = '展开工具可编辑使用教程、常见问题' + (s.multi ? '和相关工具推荐' : '') +
        '。已有默认内容，可直接预览。' + (s.paged ? '上线后如需改路径，请在托管平台设置旧网址跳转。' : '');
      const expanded = new Set([...pick.querySelectorAll('[data-seo-id][open]')].map(el => el.dataset.seoId));
      $('.builder-pages').innerHTML = s.items.map(({tool,seo,content}) =>
        `<details class="builder-page" data-seo-id="${tool.id}"${expanded.has(tool.id) ? ' open' : ''}>
          <summary><strong>${tool.name}</strong> ${seo ? '<small data-page-path></small>' : ''}<span data-issue></span></summary>
          ${seo ? `
          <div class="form-grid">
            <label class="fld fld-wide"><span>网址路径 · 只填目录名</span><input data-seo="slug" maxlength="64" autocapitalize="none" spellcheck="false" placeholder="${slugs[tool.id]}" value="${esc(seo.input.slug)}"></label>
            <label class="fld fld-wide"><span>SEO 标题</span><input data-seo="title" maxlength="160" value="${esc(seo.input.title)}"></label>
            <label class="fld fld-wide"><span>搜索描述</span><textarea rows="3" data-seo="desc" maxlength="500" placeholder="${esc(tool.intro)}">${esc(seo.input.desc)}</textarea></label>
          </div>
          <div class="seo-sample"><b data-page-title></b><p data-page-desc></p></div>` : ''}
          ${editor(tool,content,s.items)}
        </details>`).join('');
      syncSeo(root,kit);
      $('[data-total]').textContent = '已选 ' + s.ids.length + ' / ' + tools.length;
      $('[data-all]').disabled = s.ids.length === tools.length;
      pick.querySelectorAll('[data-include]').forEach(box => {
        box.checked = s.ids.includes(box.value);
        box.disabled = box.checked && s.ids.length === 1;
      });
      $('.builder-list').innerHTML = (s.multi ? s.items : []).map(({tool},i) =>
        `<div class="builder-row" data-index="${i}"><label class="fld"><span>${i+1} · ${tool.name}</span>
          <input data-tool-label="${tool.id}" maxlength="50" value="${esc(text(kit.toolLabels?.[tool.id],50))}" placeholder="${tool.keyword}"></label>
          ${arrows(i,s.items.length,tool.name)}</div>`).join('');
      $('[data-brand-name]').value = s.brand;
      $('[data-add]').disabled = s.links.length >= 7;
      $('.builder-links').innerHTML = s.links.map((l,i) => {
        const internal = s.targets.some(t => t[0] === l.href);
        const options = s.targets.map(([href,name]) => '<option value="' + href + '"' + (l.href === href ? ' selected' : '') + '>' + name + '</option>').join('');
        return `<div class="builder-link" data-index="${i}">
          <label class="fld"><span>导航名称 ${i+1}</span><input data-label maxlength="40" value="${esc(l.label)}"></label>
          <label class="fld"><span>链接目标</span><select data-destination>${options}
            ${l.inactive ? '<option value="' + esc(l.href) + '" selected>已暂停 · ' + known(l.href.slice(6)).name + '</option>' : ''}
            <option value="external"${internal || l.inactive ? '' : ' selected'}>外部网址</option></select></label>
          ${arrows(i,s.links.length,'导航项'+(i+1))}
          <button class="btn btn-sm" type="button" data-delete aria-label="删除导航项${i+1}">删除</button>
          ${internal || l.inactive ? '' : '<label class="fld fld-wide"><span>HTTPS 网址</span><input data-url type="url" maxlength="1024" placeholder="https://" value="' + esc(l.href) + '"></label>'}
        </div>`;
      }).join('');
      sample();
    }
    function reorder(event, array) {
      const i = Number(event.target.closest('[data-index]').dataset.index);
      const j = i + Number(event.target.dataset.move);
      [array[i],array[j]] = [array[j],array[i]];
      return array;
    }
    pick.onchange = e => {
      const field = e.target;
      if (field.matches('[data-related-mode]')) {
        const id = field.closest('[data-seo-id]').dataset.seoId;
        editContent(field,{mode:field.value});
        render();
        pick.querySelector('[data-seo-id="'+id+'"] [data-related-mode]').focus({preventScroll:true});
        return;
      }
      if (field.matches('[data-related]')) {
        const {chosen} = currentContent(field);
        editContent(field,{chosen:field.checked ? [...chosen,field.value] : chosen.filter(id => id !== field.value)});
        return;
      }
      if (!field.matches('[data-include]')) return;
      const ids = selected(model());
      commit({toolIds:e.target.checked ? [...ids,e.target.value] : ids.filter(id => id !== e.target.value)});
      render();
    };
    pick.onclick = e => {
      const ids = selected(model());
      const field = e.target;
      if (field.matches('[data-faq-add],[data-faq-delete],[data-faq-default]')) {
        const row = field.closest('[data-seo-id]');
        const {rows} = currentContent(field);
        const add = field.matches('[data-faq-add]');
        if (add) rows.push({question:'',answer:''});
        else if (field.matches('[data-faq-delete]')) rows.splice(Number(field.closest('[data-faq-row]').dataset.faqRow),1);
        editContent(field,{faq:field.matches('[data-faq-default]') ? undefined : rows});
        render();
        const updated = pick.querySelector('[data-seo-id="'+row.dataset.seoId+'"]');
        updated.querySelector(add ? '[data-faq-row="'+(rows.length-1)+'"] [data-faq=question]' : '[data-faq-add]').focus();
        return;
      }
      if (e.target.matches('[data-layout]')) commit({pageMode:e.target.dataset.layout});
      else if (e.target.matches('[data-all]')) commit({toolIds:[...new Set(ids.concat(tools.map(t=>t.id)))]});
      else if (e.target.matches('[data-move]')) commit({toolIds:reorder(e,ids)});
      else return;
      render();
    };
    pick.oninput = e => {
      const field = e.target;
      if (field.matches('[data-guide]')) return editContent(field,{guide:field.value});
      if (field.dataset.faq) {
        const {rows} = currentContent(field);
        rows[Number(field.closest('[data-faq-row]').dataset.faqRow)][field.dataset.faq] = field.value;
        return editContent(field,{faq:rows});
      }
      if (e.target.dataset.seo) {
        const id = e.target.closest('[data-seo-id]').dataset.seoId;
        const pages = model().pageSeo || {};
        commit({pageSeo:{...pages,[id]:{...pages[id],[e.target.dataset.seo]:e.target.value}}});
        return;
      }
      const id = e.target.dataset.toolLabel;
      if (id) commit({toolLabels:{...model().toolLabels,[id]:e.target.value}});
    };
    design.oninput = e => {
      const field = e.target;
      if (field.matches('[data-brand-name]')) updateDesign({brand:field.value});
      else if (field.matches('[data-color]')) updateDesign({color:field.value});
      else if (field.matches('[data-url],[data-label]')) patchLink(Number(field.closest('[data-index]').dataset.index),
        field.matches('[data-url]') ? {href:field.value} : {label:field.value});
      else return;
      sample();
    };
    design.onclick = e => {
      const target = e.target;
      if (target.matches('[data-swatch]')) { updateDesign({color:target.dataset.swatch}); sample(); return; }
      if (target.matches('[data-remove-logo]')) {
        upload++;
        $('[data-logo]').value = '';
        $('[data-logo-status]').textContent = '';
        updateDesign({logo:''});
        sample();
        return;
      }
      if (!target.closest('.builder-design')) return;
      const links = readLinks();
      if (target.matches('[data-add]')) {
        const option = settings(model()).targets.find(([href]) => !links.some(l => l.href === href));
        links.push(option ? {href:option[0],label:option[2]} : {href:'',label:''});
      } else if (target.matches('[data-move]')) reorder(e,links);
      else if (target.matches('[data-delete]')) links.splice(Number(target.closest('[data-index]').dataset.index),1);
      else return;
      updateDesign({links});
      render();
    };
    $('.builder-links').onchange = e => {
      if (!e.target.matches('[data-destination]')) return;
      const i = Number(e.target.closest('[data-index]').dataset.index);
      const {targets,links} = settings(model());
      const target = targets.find(t => t[0] === e.target.value);
      const previous = targets.find(t => t[0] === links[i].href);
      const label = links[i].label.trim();
      patchLink(i,{href:target?.[0] || '',label:!label || label === previous?.[2] ? target?.[2] || '' : label});
      render();
    };
    let upload = 0;
    $('[data-logo]').onchange = async e => {
      const file = e.target.files[0], request = ++upload;
      if (!file) return;
      const status = $('[data-logo-status]');
      e.target.value = '';
      if (file.size > 5242880 || !['image/png','image/jpeg','image/webp'].includes(file.type)) {
        status.textContent = '请选择小于 5 MB 的 PNG、JPEG 或 WebP 图片。';
        return;
      }
      const url = URL.createObjectURL(file);
      status.textContent = '正在处理 Logo…';
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        if (!root.isConnected || request !== upload) return;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        const ratio = 96 / Math.max(img.naturalWidth,img.naturalHeight);
        const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
        canvas.getContext('2d').drawImage(img,(96-w)/2,(96-h)/2,w,h);
        const logo = canvas.toDataURL('image/png');
        updateDesign({logo});
        sample();
        status.textContent = 'Logo 已嵌入网站和浏览器图标。';
      } catch {
        if (request === upload) status.textContent = '无法保存 Logo，请检查图片和本机存储空间。';
      } finally { URL.revokeObjectURL(url); }
    };
    render();
    return render;
  }
  global.QuestSiteBuilder = {toolbox,settings,checkPages,syncSeo,mount,publicHost,imageStarter};
})(typeof window !== 'undefined' ? window : globalThis);
