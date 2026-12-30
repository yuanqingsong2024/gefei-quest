/* Opt-in, site-local placements. Export only validated links, never the draft settings. */
(function (global) {
  const types = [
    {key:'stripe', name:'Stripe 在线收款', note:'付款链接或自动交付', label:'Stripe checkout', action:'Pay with Stripe', position:'bottom', max:3,
      checkout:'https://buy.stripe.com/…', docs:'https://docs.stripe.com/payment-links/create'},
    {key:'paypal', name:'PayPal 在线收款', note:'付款链接、PayPal.Me 或自动交付', label:'PayPal checkout', action:'Pay with PayPal', position:'bottom', max:3,
      checkout:'https://www.paypal.com/ncp/payment/…', docs:'https://developer.paypal.com/studio/checkout/payment-links-and-buttons'},
    {key:'ad', name:'自定义广告位', note:'文字或图文直投', label:'Advertisement', action:'Learn more', position:'middle', max:3},
    {key:'affiliate', name:'联盟推广链接', note:'自动标注佣金关系', label:'Affiliate link', action:'View offer', position:'bottom', max:6},
    {key:'sponsor', name:'赞助入口', note:'链接到你的赞助页', label:'Support this site', action:'Support us', position:'bottom', max:1},
    {key:'service', name:'付费服务入口', note:'链接到预约或结账页', label:'Paid service', action:'View service', position:'bottom', max:3}
  ];
  const positions = [['top','介绍下方'],['middle','工具或目录下方'],['bottom','正文末尾']];
  const limits = {title:90,description:240,url:2048,action:40,price:40};
  function adsConfig(spec,validLink) {
    const enabled = spec?.enabled === true;
    const publisher = typeof spec?.publisher === 'string' ? spec.publisher : '';
    const id = publisher.trim().match(/^(?:ca-)?pub-(\d{16})$/)?.[1];
    const valid = !!id && id !== '0000000000000000';
    const privacy = typeof spec?.privacy === 'string' ? spec.privacy : '';
    const policy = privacy.trim();
    const error = !enabled ? '' : !valid ? '请填写 pub- 或 ca-pub- 开头的 16 位发布商 ID。'
      : policy && (policy.length > limits.url || !validLink(policy) || privateValue(policy)) ? '请核对隐私政策的公开 HTTPS 地址，或留空。' : '';
    return {enabled,publisher,privacy,error,field:valid?'privacy':'publisher',verifyOnly:spec?.verifyOnly === true,
      client:enabled && !error ? 'ca-pub-'+id : ''};
  }

  // Only reusable, hosted checkout pages. A session URL can expire before the site is published.
  function checkoutError(type,url) {
    const {hostname,pathname,port,searchParams} = new URL(url);
    if (port || /@/.test(url.split('/')[2])) return '请使用平台提供的原始收款链接。';
    if (type.key === 'stripe') {
      if (hostname === 'buy.stripe.com' && /^\/test_/i.test(pathname)) return '这是 Stripe 测试链接，请切换到正式模式后复制收款链接。';
      return hostname === 'buy.stripe.com' && /^\/[a-zA-Z0-9]{8,}\/?$/.test(pathname)
        ? '' : '请从 Stripe 复制 buy.stripe.com 的正式 Payment Link。';
    }
    const paypal = hostname === 'www.paypal.com' || hostname === 'paypal.com';
    if (paypal && /^\/ncp\/payment\/[A-Za-z0-9_-]{6,}\/?$/.test(pathname)) return '';
    if (paypal && /^\/donate\/?$/.test(pathname) && /^[A-Za-z0-9]{6,}$/.test(searchParams.get('hosted_button_id') || '')) return '';
    const me = hostname === 'paypal.me' || hostname === 'www.paypal.me' ? pathname :
      paypal && pathname.startsWith('/paypalme/') ? pathname.slice('/paypalme'.length) : '';
    return /^\/[a-zA-Z0-9]{1,20}(?:\/\d+(?:\.\d{1,2})?(?:[A-Za-z]{3})?)?\/?$/.test(me)
      ? '' : '请使用 PayPal 正式付款链接、PayPal.Me 或托管捐款链接。';
  }

  function privateValue(value) {
    return /(?:[sr]k_(?:live|test)_|whsec_|-----BEGIN |(?:^|[?&])(?:api_key|access_token|client_secret|secret|password)=)/i.test(value);
  }

  function read(kit, items, validLink) {
    const scopes = [['all','全站'],['tools','所有工具页'],...items.map(({tool}) => [tool.id,'仅'+tool.name])];
    if (kit.template === 'toolbox') scopes.splice(1,0,['home','仅工具箱首页']);
    const active = new Set(scopes.map(([value]) => value));
    const adsense = adsConfig(kit.monetization?.adsense,validLink);
    const published = [], errors = adsense.error ? ['Google AdSense'] : [];
    const keys = new Set();
    let paused = 0;
    const groups = types.map(type => {
      const spec = kit.monetization?.[type.key];
      const enabled = spec?.enabled === true;
      const entries = Array.isArray(spec?.entries) && spec.entries.length ? spec.entries.slice(0,type.max) : [{}];
      const rows = entries.map((source,index) => {
        const data = {};
        for (const [key,limit] of Object.entries(limits)) {
          const value = typeof source?.[key] === 'string' ? source[key] : '';
          // A truncated campaign or checkout URL may point at the wrong destination.
          data[key] = key === 'url' ? value : value.slice(0,limit);
        }
        if (type.checkout) Object.assign(data,global.QuestDelivery.read(source));
        data.position = positions.some(([pos]) => pos === source?.position) ? source.position : type.position;
        data.scope = typeof source?.scope === 'string' ? source.scope : 'all';
        data.image = type.key === 'ad' && typeof source?.image === 'string' && source.image.length <= 65536 &&
          /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(source.image) ? source.image : '';
        const inactive = !active.has(data.scope);
        const url = data.url.trim();
        const key = type.key+'-'+data.sku;
        const delivery=data.auto && enabled && !inactive
          ? keys.has(key) ? {field:'sku',error:'该平台已有相同的商品编号。'} : global.QuestDelivery.validation(data)
          : null;
        const error = !enabled || inactive ? '' : !data.title.trim() ? '请填写公开标题。'
          : data.auto ? delivery.error
          : url.length > limits.url ? '链接超过 2048 个字符，请使用平台提供的短链接。'
          : !validLink(url) || privateValue(url) ? '请填写公开的 HTTPS 链接，不能包含登录信息或示例域名。'
          : type.checkout ? checkoutError(type,url) : '';
        if (enabled && !inactive && data.auto) keys.add(key);
        if (enabled && inactive) paused++;
        if (error) errors.push(type.name + (entries.length > 1 ? ' '+(index+1) : ''));
        if (enabled && !inactive && !error) {
          const entry = {...data,url,checkout:!!type.checkout,kind:type.key,label:type.label,action:data.action.trim() || type.action};
          if (data.auto) {
            entry.key = key;
            entry.minor = Math.round(Number(data.amount)*100);
            entry.price = data.currency+' '+(entry.minor/100).toFixed(2);
            if (data.membership) entry.price += ' / '+data.interval;
            entry.url = '';
          } else {
            delete entry.text;
            delete entry.file;
          }
          published.push(entry);
        }
        return {data,inactive,error,field:delivery?.field};
      });
      return {type,enabled,rows};
    });
    const spec=kit.admin;
    const analytics=spec?.ga4Sync===true || spec?.gscSync===true || (spec?.revenue!==false && spec?.conversion===true);
    const planner=analytics && spec.insights===true && spec.tasks===true && spec.planner===true;
    const costs=planner && spec.roi===true && spec.costs===true;
    const reports=analytics && spec.insights===true && spec.tasks===true && spec.reports===true;
    const publishing=analytics && spec.insights===true && spec.tasks===true && spec.publishing===true;
    const playbook=costs && spec.limits===true && spec.trials===true && spec.strategies===true && spec.discovery===true && spec.portfolio===true && spec.growth===true && spec.recovery===true && spec.playbook===true;
    const admin=spec?.enabled===true ? {accounts:spec.accounts===true,members:spec.members!==false,
      orders:spec.orders!==false,products:spec.products!==false,revenue:spec.revenue!==false,
      ga4Sync:spec.ga4Sync===true,gscSync:spec.gscSync===true,conversion:spec.revenue!==false && spec.conversion===true,
      analytics,insights:analytics && spec.insights===true,tasks:analytics && spec.insights===true && spec.tasks===true,
      planner,roi:planner && spec.roi===true,costs,limits:costs && spec.limits===true,trials:costs && spec.limits===true && spec.trials===true,
      strategies:costs && spec.limits===true && spec.trials===true && spec.strategies===true,
      discovery:costs && spec.limits===true && spec.trials===true && spec.strategies===true && spec.discovery===true,
      portfolio:costs && spec.limits===true && spec.trials===true && spec.strategies===true && spec.discovery===true && spec.portfolio===true,
      growth:costs && spec.limits===true && spec.trials===true && spec.strategies===true && spec.discovery===true && spec.portfolio===true && spec.growth===true,
      recovery:costs && spec.limits===true && spec.trials===true && spec.strategies===true && spec.discovery===true && spec.portfolio===true && spec.growth===true && spec.recovery===true,
      playbook,experiments:playbook && spec.experiments===true,
      reports,reportAI:reports && spec.reportAI===true,
      automation:analytics && spec.insights===true && spec.tasks===true && spec.automation===true,
      publishing,seoAI:publishing && spec.seoAI===true,
      refunds:spec.orders!==false && spec.refunds===true,resend:spec.orders!==false && spec.resend===true,
      coupons:spec.coupons===true,levels:spec.accounts===true && spec.members!==false && spec.levels===true,
      partialRefunds:spec.orders!==false && spec.refunds===true && spec.partialRefunds===true,
      cancelAfterRefund:spec.orders!==false && spec.refunds===true && spec.cancelAfterRefund===true,
      adsenseSync:spec.revenue!==false && spec.income===true && spec.adsenseSync===true,
      awinSync:spec.revenue!==false && spec.income===true && spec.awinSync===true,
      income:spec.revenue!==false && spec.income===true} : null;
    return {groups,scopes,published,errors,paused,adsense,admin,server:keys.size > 0 || !!admin};
  }

  async function thumbnail(file) {
    if (file.size > 5242880 || !['image/png','image/jpeg','image/webp'].includes(file.type))
      throw new Error('请选择 5 MB 以内的 PNG、JPEG 或 WebP 图片。');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1,360/img.naturalWidth,240/img.naturalHeight);
      canvas.width = Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const image = canvas.toDataURL('image/jpeg',0.8);
      return image.length <= 65536 ? image : canvas.toDataURL('image/jpeg',0.45);
    } finally { URL.revokeObjectURL(url); }
  }

  function mount(panel,model,commit,getOffers,esc) {
    panel.innerHTML = `<summary>网站变现 <small data-offer-summary></small></summary>
      <p class="hint">按需开启，关闭后保留设置。只填可公开的链接，请勿粘贴密钥或脚本。默认使用付款链接。销售数字商品时，可对每个收款项单独开启自动交付。</p>
      <div data-offer-groups></div>
      <p class="hint">预览只看布局。请用「检查目标页」核对商品、价格和收款人。<a href="#guide-monetize-playbook">变现手册</a> · <a href="#pm">平台变现</a></p>`;
    function adsHTML(ads) {
      return `<div class="offer-group" data-offer="adsense">
        <label class="offer-toggle"><input type="checkbox" data-ads-enable${ads.enabled ? ' checked' : ''}>
          <span>Google AdSense<small>自动广告与站点验证</small></span></label>
        ${ads.enabled ? `<div class="offer-entry">
          <div class="form-grid">
            <label class="fld"><span>发布商 ID</span><input data-publisher autocomplete="off" spellcheck="false" placeholder="ca-pub- 后接 16 位数字" value="${esc(ads.publisher)}"></label>
            <label class="fld"><span>接入方式</span><select data-ads-mode><option value="auto">全站自动广告</option>
              <option value="verify"${ads.verifyOnly ? ' selected' : ''}>仅验证站点，暂不投放</option></select></label>
            <label class="fld fld-wide"><span>完整隐私政策网址（选填）</span><input type="url" data-ads-privacy spellcheck="false" placeholder="https://" value="${esc(ads.privacy)}"></label>
          </div>
          <div class="offer-result"><span data-ads-status aria-live="polite"></span></div>
          <p class="hint">上线包包含验证标签和 ads.txt。请将授权行合并到域名根目录的 ads.txt。预览和本地文件不请求广告。</p>
          <p class="hint">请在 <a href="https://support.google.com/adsense/answer/9261307" target="_blank" rel="noopener noreferrer">AdSense 后台</a>通过站点审核并打开自动广告。投放前完善隐私说明，按访客地区配置<a href="https://support.google.com/adsense/answer/13554116" target="_blank" rel="noopener noreferrer">认证同意管理平台（CMP）</a>。</p>
        </div>` : ''}
      </div>`;
    }
    const groups = panel.querySelector('[data-offer-groups]');
    function rowHTML(group,row,i,scopes) {
      const {type,rows} = group, d = row.data;
      function input(key,label,placeholder,wide=false) {
        return `<label class="fld${wide ? ' fld-wide' : ''}"><span>${label}</span>
          <input type="${key === 'url' ? 'url' : 'text'}" data-offer-field="${key}" ${key === 'url' ? 'spellcheck="false"' : 'maxlength="'+limits[key]+'"'} placeholder="${placeholder}" value="${esc(d[key])}"></label>`;
      }
      function select(key,label,options) {
        return `<label class="fld"><span>${label}</span><select data-offer-field="${key}">${options.map(([value,name]) =>
          '<option value="'+esc(value)+'"'+(d[key] === value ? ' selected' : '')+'>'+esc(name)+'</option>').join('')}</select></label>`;
      }
      return `<div class="offer-entry" data-offer-index="${i}">
        ${rows.length > 1 ? '<div class="builder-head"><b>'+type.name+' '+(i+1)+'</b><button type="button" class="btn btn-sm" data-offer-delete>移除</button></div>' : ''}
        <div class="form-grid">
          ${input('title','公开标题',type.label)}
          ${input('action','按钮文字（选填）',type.action)}
          ${input('description','简短介绍（选填）','',true)}
          ${type.checkout ? '<label class="offer-toggle fld-wide"><input type="checkbox" data-auto-delivery'+(d.auto ? ' checked' : '')+'><span>自动验单与交付<small>付款后解锁正文和下载</small></span></label>' : ''}
          ${d.auto ? global.QuestDelivery.fields(d,esc,type.key) : `
          ${type.key === 'service' || type.checkout ? input('price','价格说明（选填）','例如 From $49',true) : ''}
          ${input('url',type.checkout ? '正式收款链接 · HTTPS' : '目标网址 · HTTPS',type.checkout || 'https://',true)}
          ${type.checkout ? '<p class="hint fld-wide"><a href="'+type.docs+'" target="_blank" rel="noopener noreferrer">创建收款链接 ↗</a>　金额和币种以平台结账页为准。测试或沙盒链接请勿上线。</p>' : ''}`}
          ${select('scope','展示页面',scopes.some(([key]) => key === d.scope) ? scopes : [...scopes,[d.scope,d.scope === 'home' ? '已暂停 · 工具箱首页' : '已暂停 · 未选工具']])}
          ${select('position','展示位置',positions)}
          ${type.key === 'ad' ? `<div class="fld fld-wide">
            <label class="fld"><span>广告配图（选填，5 MB 以内，自动缩小并嵌入）</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" data-offer-upload></label>
            ${d.image ? '<div class="offer-photo"><img alt="广告配图" src="'+d.image+'"><button type="button" class="btn btn-sm" data-offer-clear>移除配图</button></div>' : ''}
            <small data-image-status aria-live="polite"></small></div>` : ''}
        </div>
        <div class="offer-result"><span data-offer-status aria-live="polite"></span>
          <a data-offer-test target="_blank" rel="noopener noreferrer" hidden>检查目标页 ↗</a></div>
      </div>`;
    }
    function sync(settings) {
      const {groups:specs,errors,paused,published,adsense} = settings;
      const count = published.length + Number(!!adsense.client);
      if (adsense.enabled) {
        const status = groups.querySelector('[data-ads-status]');
        status.classList.toggle('needs-edit',!!adsense.error);
        status.textContent = adsense.error || (adsense.verifyOnly ? '仅生成验证信息，不加载广告脚本。' : '仅在填写的 HTTPS 站点加载自动广告。');
      }
      panel.querySelector('[data-offer-summary]').textContent =
        [count && '已启用 '+count+' 项',errors.length && errors.length+' 项待完善',paused && paused+' 项暂停'].filter(Boolean).join(' · ') || '全部关闭';
      for (const {type,rows,enabled} of specs) {
        if (!enabled) continue;
        const block = groups.querySelector('[data-offer="'+type.key+'"]');
        rows.forEach(({data,error,inactive},i) => {
          const entry = block.querySelector('[data-offer-index="'+i+'"]');
          const status = entry.querySelector('[data-offer-status]');
          const test = entry.querySelector('[data-offer-test]');
          status.textContent = inactive ? '当前没有对应页面，入口已暂停。' : error || (data.auto ? '自动交付 · 需部署私有服务端' : new URL(data.url).hostname);
          status.classList.toggle('needs-edit',!!error);
          test.hidden = !!error || inactive || !!data.auto;
          if (test.hidden) test.removeAttribute('href');
          else test.href = data.url.trim();
        });
      }
    }
    function render() {
      const settings = getOffers();
      groups.innerHTML = adsHTML(settings.adsense) + settings.groups.map(group => {
        const {type,rows,enabled} = group;
        return `<div class="offer-group" data-offer="${type.key}">
          <label class="offer-toggle"><input type="checkbox" data-offer-enable${enabled ? ' checked' : ''}>
            <span>${type.name}<small>${type.note}</small></span></label>
          ${!enabled ? '' : rows.map((row,i) => rowHTML(group,row,i,settings.scopes)).join('') +
            (rows.length < type.max ? '<button type="button" class="btn btn-sm" data-offer-add>再添加一个'+(type.checkout ? '收款项' : type.name)+'</button>' : '')}
        </div>`;
      }).join('');
      sync(settings);
    }
    function update(field,edit,redraw) {
      const key = field.closest('[data-offer]').dataset.offer;
      const index = Number(field.closest('[data-offer-index]')?.dataset.offerIndex);
      const group = getOffers().groups.find(g => g.type.key === key);
      const spec = {enabled:group.enabled,entries:group.rows.map(row => row.data)};
      edit(spec,index);
      commit({monetization:{...model().monetization,[key]:spec}});
      if (redraw) render();
      else sync(getOffers());
    }
    function updateAds(patch) {
      const current = model().monetization || {};
      commit({monetization:{...current,adsense:{...current.adsense,...patch}}});
      if ('enabled' in patch) render();
      else sync(getOffers());
    }
    groups.oninput = event => {
      const f = event.target;
      if (f.matches('[data-publisher],[data-ads-privacy]') || f.dataset.offerField) {
        if (privateValue(f.value) || f.dataset.offerField !== 'text' && /<script[\s>]/i.test(f.value)) {
          f.value = '';
          global.QuestModal?.showToast('请只填写公开信息，已忽略疑似密钥或脚本。');
        }
      }
      if (f.matches('[data-ads-privacy]')) updateAds({privacy:f.value});
      if (f.matches('[data-publisher]')) updateAds({publisher:f.value});
      if (f.matches('[data-ads-mode]')) updateAds({verifyOnly:f.value === 'verify'});
      if (f.dataset.offerField) update(f,(spec,i) => { spec.entries[i][f.dataset.offerField] = f.value; });
    };
    groups.onchange = async event => {
      const f = event.target;
      if (f.matches('[data-auto-delivery],[data-delivery-option]')) {
        const key = f.closest('[data-offer]').dataset.offer;
        const i = f.closest('[data-offer-index]').dataset.offerIndex;
        const field = f.dataset.deliveryOption || 'auto';
        const selector = field === 'auto' ? '[data-auto-delivery]' : '[data-delivery-option="'+field+'"]';
        update(f,(spec,index) => { spec.entries[index][field] = f.checked; },true);
        groups.querySelector('[data-offer="'+key+'"] [data-offer-index="'+i+'"] '+selector).focus({preventScroll:true});
      } else if (f.matches('[data-delivery-file]') && f.files[0]) {
        const status = f.closest('[data-offer-index]').querySelector('[data-file-status]');
        f.disabled = true;
        status.textContent = '正在保存附件…';
        try {
          const file = await global.QuestDelivery.upload(f.files[0]);
          if (f.isConnected) update(f,(spec,i) => { spec.entries[i].file = file; },true);
        } catch (e) {
          status.textContent = e.name === 'Error' ? e.message : '保存失败，请检查本机存储空间。';
        } finally { f.disabled = false; f.value = ''; }
      } else if (f.matches('[data-ads-enable]')) {
        updateAds({enabled:f.checked});
        groups.querySelector('[data-ads-enable]').focus({preventScroll:true});
      } else if (f.matches('[data-offer-enable]')) {
        const key = f.closest('[data-offer]').dataset.offer;
        update(f,spec => { spec.enabled = f.checked; },true);
        groups.querySelector('[data-offer="'+key+'"] [data-offer-enable]').focus({preventScroll:true});
      } else if (f.matches('[data-offer-upload]') && f.files[0]) {
        const status = f.closest('[data-offer-index]').querySelector('[data-image-status]');
        status.textContent = '正在处理配图…';
        f.disabled = true;
        try {
          const image = await thumbnail(f.files[0]);
          if (!f.isConnected) return;
          if (image.length > 65536) throw new Error('请换用更小的图片。');
          update(f,(spec,i) => { spec.entries[i].image = image; },true);
        } catch (err) {
          status.textContent = err.name === 'Error' ? err.message : '无法保存配图，请检查图片和本机存储空间。';
        } finally { f.disabled = false; f.value = ''; }
      }
    };
    groups.onclick = event => {
      const f = event.target;
      if (f.matches('[data-offer-add]')) update(f,spec => spec.entries.push({}),true);
      if (f.matches('[data-offer-delete]')) update(f,(spec,i) => spec.entries.splice(i,1),true);
      if (f.matches('[data-delivery-clear]')) update(f,(spec,i) => { spec.entries[i].file = null; },true);
      if (f.matches('[data-offer-clear]')) update(f,(spec,i) => { spec.entries[i].image = ''; },true);
    };
    return render;
  }
  global.QuestSiteOffers = {read,mount};
})(typeof window !== 'undefined' ? window : globalThis);
