// Serialized into the private Node package only when the site owner opts in.
(function(global) {
  global.QuestSiteAdmin = async function createAdmin(ctx) {
    const {site,base,root,store,env,db,one,run,order,product,products,price,decimal,verify,
      live,token,digest,esc,fail,html,redirect,limit,readBody}=ctx;
    const {scrypt,timingSafeEqual}=await import('node:crypto');
    const flags=site.admin, home=store+'admin';
    const all=(sql,...args)=>db.prepare(sql).all(...args);
    const labels={portfolio:'多站总览',analytics:'流量与转化',insights:'优化建议',tasks:'优化任务中心',members:'会员管理',orders:'订单管理',products:'商品管理',coupons:'优惠码',levels:'等级与权限',income:'广告与联盟',revenue:'收入统计'};
    const sections=Object.keys(labels).filter(k=>flags[k]);
    const when=t=>t ? new Date(t).toISOString().slice(0,16).replace('T',' ') : '日期未知';
    const reserved='admin';
    const day=86400000;
    db.exec(`CREATE TABLE IF NOT EXISTS accounts(
      owner TEXT PRIMARY KEY,name TEXT UNIQUE,salt TEXT,hash TEXT,created INTEGER,disabled INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY,owner TEXT,expires INTEGER,csrf TEXT);
      CREATE TABLE IF NOT EXISTS backup_codes(owner TEXT PRIMARY KEY,hash TEXT);
      CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner);
      CREATE TABLE IF NOT EXISTS inventory(key TEXT PRIMARY KEY,version TEXT,hidden INTEGER,custom INTEGER);
      CREATE INDEX IF NOT EXISTS receipt_id ON receipts(id);
      DELETE FROM sessions WHERE owner='admin';
      INSERT OR IGNORE INTO receipts(provider,payment,id,confirmed)
        SELECT o.provider,o.payment,o.id,o.paid FROM orders o WHERE o.paid IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM members m WHERE m.id=o.id);
      INSERT OR IGNORE INTO receipts(provider,payment,id,confirmed)
        SELECT t.provider,t.payment,t.id,CASE WHEN t.until_at=min(t.until_at) OVER (PARTITION BY t.id) THEN o.paid END
        FROM periods t JOIN orders o ON o.id=t.id;`);

    let hashing=0;
    async function derive(password,salt) {
      if (++hashing>3) { hashing--; fail(429,'Please try again shortly.'); }
      try {
        return await new Promise((resolve,reject)=>scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},
          (error,key)=>error ? reject(error) : resolve(key)));
      } finally { hashing--; }
    }
    const salt=token(), secret=await derive(env.ADMIN_PASSWORD,salt);
    delete env.ADMIN_PASSWORD;
    const button=(label,action,extra='')=>`<button name="action" value="${action}" ${extra}>${label}</button>`;
    const hiddenInput=(name,val)=>`<input type="hidden" name="${name}" value="${esc(val)}">`;
    function form(user,path,content) {
      return `<form method="post" action="${store}${path}">${hiddenInput('csrf',user.csrf)}${content}</form>`;
    }
    const logout=user=>form(user,'logout',button(user.owner===reserved?'退出管理':'Sign out','logout'));
    const password=(name,auto='current-password')=>`<input name="${name}" type="password" required minlength="12" maxlength="256" autocomplete="${auto}">`;

    function authPage(res,admin,register,guest) {
      const title=admin?'管理员登录':register?'Create account':'Sign in';
      const path=admin?'admin':register?'register':'account';
      const hasGuest=!admin && (one('SELECT 1 FROM orders WHERE owner=? AND remote IS NOT NULL',guest) ||
        one('SELECT 1 FROM access WHERE owner=?',guest));
      html(res,title,`<form method="post" action="${store}${path}">
        ${admin ? '<p>仅限站点管理员</p>' : '<label>Username<input required name="name" autocomplete="username" minlength="3" maxlength="32" pattern="[a-zA-Z0-9_]{3,32}"></label>'}
        ${register?'<small>3–32 letters, digits or underscores. Use a unique password of at least 12 characters. Save it in your password manager.</small>':''}
        <label>${admin?'管理密码':'Password'}${password('password',register?'new-password':'current-password')}</label>
        ${hasGuest?'<p><label><input type="checkbox" style="width:auto" name="claim" value="yes"> Link purchases in this browser to my account</label><br><small>Only link your own orders. Save your recovery codes before signing in if you leave this unchecked.</small></p>':''}
        <button>${title}</button></form>${admin?'':register?'<p><a href="'+store+'account">Sign in</a></p>':'<p><a href="'+store+'register">Create account</a> · <a href="'+store+'reset">Reset password</a></p>'}`);
    }

    async function authenticate(form,admin,register,guest,issue,res) {
      const name=admin?reserved:(form.get('name')||'').trim().toLowerCase();
      const pass=form.get('password')||'';
      if (!admin && (!/^[a-z0-9_]{3,32}$/.test(name) || name===reserved)) fail(400,'Choose a different username.');
      if (pass.length<12 || pass.length>256) fail(400,'Use a password of 12–256 characters.');
      limit('auth:'+guest,12);
      limit('login:'+name,12);
      limit('auth-total',180);
      const account=admin?{owner:reserved,salt,hash:secret}:one('SELECT * FROM accounts WHERE name=?',name);
      const fresh=register?token():account?.salt || salt;
      const hash=await derive(pass,fresh);
      let owner;
      if (register) {
        owner='user:'+token();
        if (!run('INSERT OR IGNORE INTO accounts(owner,name,salt,hash,created) VALUES (?,?,?,?,?)',
          owner,name,fresh,hash.toString('hex'),Date.now()).changes) fail(409,'Choose a different username.');
      } else {
        if (!account || !timingSafeEqual(hash,Buffer.from(account.hash,'hex')) ||
          (!admin && !one('SELECT 1 FROM accounts WHERE owner=? AND disabled=0 AND hash=?',account.owner,account.hash)))
          fail(403,admin?'管理密码有误。':'Sign-in failed. Check your account details.');
        owner=account.owner;
      }
      const sid=token();
      run('DELETE FROM sessions WHERE expires<=? OR sid=?',Date.now(),guest);
      run('INSERT INTO sessions VALUES (?,?,?,?)',digest(sid),owner,Date.now()+(admin?day/3:14*day),token());
      if (!admin && form.get('claim')==='yes') {
        run('UPDATE orders SET owner=? WHERE owner=?',owner,guest);
        run('INSERT OR IGNORE INTO access SELECT ?,id FROM access WHERE owner=?',owner,guest);
        run('DELETE FROM access WHERE owner=?',guest);
      }
      issue(sid);
      redirect(res,admin?home:store+'account');
    }

    function accountPage(user,res) {
      const items=all(`SELECT m.until_at,m.state,o.id,json_extract(p.spec,'$.title') AS title,r.payment AS revoked,h.created AS held
        FROM members m JOIN orders o ON m.id=o.id JOIN products p ON p.version=o.version
        LEFT JOIN revoked r ON o.provider=r.provider AND o.payment=r.payment LEFT JOIN holds h ON h.id=o.id
        WHERE o.owner=? OR o.id IN (SELECT id FROM access WHERE owner=?) ORDER BY o.created DESC LIMIT 50`,user.owner,user.owner);
      const subscriptions=items.map(o=>`<article><a href="${store}order/${o.id}">${esc(o.title)}</a>
        · ${o.held||o.revoked?'Access paused':o.until_at>Date.now()?'Paid through '+when(o.until_at)+' UTC':'No active access'} · ${esc(o.state)}</article>`).join('');
      html(res,'My account',`<p>Signed in as <strong>${esc(user.name)}</strong></p>
        <a class="button" href="${store}purchases">View purchases &amp; restore orders</a>
        ${ops?.account(user.owner)||''}
        ${subscriptions?'<h2>Memberships</h2>'+subscriptions:''}
        <details style="margin:24px 0"><summary>Save a password reset code</summary>
        <p>Generate a single-use backup code before you forget your password. It replaces any previous reset code. Order recovery codes are separate.</p>
        ${form(user,'backup','<label>Current password'+password('current')+'</label>'+button('Generate backup code','backup'))}</details>
        <details style="margin:24px 0"><summary>Change password</summary>
        ${form(user,'password','<label>Current password'+password('current')+'</label><label>New password'+password('password','new-password')+'</label>'+button('Update and sign out','change'))}</details>
        ${logout(user)}`);
    }

    // Overlays never modify the product snapshots referenced by historical orders.
    const providers=[...new Set(site.products.map(p=>p.provider))];
    const off=new Set(), custom=new Set();
    const hidden=key=>off.has(key);
    async function reauth(f,user) {
      limit('refund-password',8);
      const pass=f.get('password')||'';
      if (!pass || pass.length>256 || !timingSafeEqual(await derive(pass,salt),secret) ||
        !one('SELECT 1 FROM sessions WHERE csrf=? AND owner=? AND expires>?',user.csrf,reserved,Date.now()))
        fail(403,'管理密码有误或登录已失效，未提交退款。');
    }
    if (flags.income) db.exec(`CREATE TABLE IF NOT EXISTS synced_income(source TEXT,kind TEXT,reference TEXT,currency TEXT,minor INTEGER,
        earned INTEGER,PRIMARY KEY(source,reference));`);
    const analytics=flags.analytics ? (await import('./analytics.mjs')).default({
      ...ctx,all,form,button,hiddenInput,when
    }) : null;
    const sync=flags.adsenseSync || flags.awinSync || flags.ga4Sync || flags.gscSync ? (await import('./sync.mjs')).default({
      ...ctx,all,form,button,hiddenInput,when,analytics
    }) : null;
    const insights=flags.insights ? (await import('./insights.mjs')).default({...ctx,analytics,sync}) : null;
    const publishing=flags.publishing ? (await import('./publishing.mjs')).default({...ctx,all,form,button,hiddenInput,when}) : null;
    const createAI=flags.seoAI ? (await import('./ai-seo.mjs')).default : null;
    const createAutomation=flags.automation ? (await import('./automation.mjs')).default : null;
    const ops=site.operations ? (await import('./operations.mjs')).default({
      ...ctx,all,form,button,hiddenInput,when,hidden,reauth,sync
    }) : null;
    const createDiscovery=flags.discovery ? (await import('./discovery.mjs')).default : null;
    const createPortfolio=flags.portfolio ? (await import('./portfolio.mjs')).default : null;
    const createGrowth=flags.growth ? (await import('./growth.mjs')).default : null;
    const createRecovery=flags.recovery ? (await import('./recovery.mjs')).default : null;
    const createPlaybook=flags.playbook ? (await import('./playbook.mjs')).default : null;
    const createExperiments=flags.experiments ? (await import('./experiments.mjs')).default : null;
    const createStrategies=flags.strategies ? (await import('./strategies.mjs')).default : null;
    const createTrials=flags.trials ? (await import('./trials.mjs')).default : null;
    const createLimits=flags.limits ? (await import('./limits.mjs')).default : null;
    const createCosts=flags.costs ? (await import('./costs.mjs')).default : null;
    const createROI=flags.roi ? (await import('./roi.mjs')).default : null;
    const createPlanner=flags.planner ? (await import('./planner.mjs')).default : null;
    const createReportAI=flags.reportAI ? (await import('./report-ai.mjs')).default : null;
    const createReports=flags.reports ? (await import('./reports.mjs')).default : null;
    const tasks=flags.tasks ? (await import('./tasks.mjs')).default({...ctx,analytics,sync,insights,all,form,button,hiddenInput,when,publishing,createAI,createAutomation,createReports,createReportAI,createPlanner,createROI,createCosts,createLimits,createTrials,createStrategies,createDiscovery,createPortfolio,createGrowth,createRecovery,createPlaybook,createExperiments,sales,summary:ops?.summary}) : null;
    const fleet=tasks?.planner?.portfolio;
    fleet?.start();
    if (flags.products) {
      for (const row of all('SELECT i.*,p.spec FROM inventory i JOIN products p ON p.version=i.version')) {
        const saved=JSON.parse(row.spec), original=products.get(row.key);
        if (row.custom && !original && providers.includes(saved.provider)) {
          products.set(row.key,{...saved,version:row.version});
          custom.add(row.key);
        } else if (original && !row.custom) {
          // Keep the current package's fulfillment settings and merchant plan credentials.
          const {version,...current}=original;
          const item={...current,title:saved.title,description:saved.description,text:saved.text};
          if (!item.interval && !saved.interval && item.currency===saved.currency) item.minor=saved.minor;
          snapshot(item);
        } else continue;
        if (row.hidden) off.add(row.key);
      }
    }
    function snapshot(item) {
      const spec=JSON.stringify(item), version=digest(spec);
      run('INSERT OR IGNORE INTO products VALUES (?,?)',version,spec);
      products.set(item.key,{...item,version});
    }
    function saveItem(f) {
      const key=f.get('key'), old=products.get(key);
      if (key && (!old || old.version!==f.get('version'))) fail(409,'商品已变动，请刷新后重试。');
      let item;
      if (old) {
        item={...old};
        delete item.version;
      } else {
        const sku=f.get('sku')||'',provider=f.get('provider');
        if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(sku) || !providers.includes(provider)) fail(400,'请核对商品编号和收款平台。');
        const currency=f.get('currency');
        if (!['USD','EUR','GBP','HKD','CAD','AUD'].includes(currency)) fail(400,'请选择可用币种。');
        item={key:provider+'-'+sku,provider,currency,file:null};
        if (products.has(item.key) || one('SELECT 1 FROM inventory WHERE key=?',item.key)) fail(409,'商品编号已存在。');
      }
      if (!item.interval) {
        const amount=f.get('amount')||'';
        if (!/^\d{1,6}(\.\d{1,2})?$/.test(amount) || Number(amount)<1) fail(400,'价格须为 1 至 999999.99，最多两位小数。');
        item.minor=Math.round(Number(amount)*100);
      }
      item.title=(f.get('title')||'').trim();
      item.description=(f.get('description')||'').trim();
      item.text=f.get('text')||'';
      if (!item.title || item.title.length>90 || item.description.length>240 || item.text.length>30000 ||
        (!item.file && !item.asset && !item.text.trim())) fail(400,'请核对标题、介绍和交付内容。');
      snapshot(item);
      if (!old) custom.add(item.key);
      const hide=f.get('listed')!=='yes';
      run(`INSERT INTO inventory VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET
        version=excluded.version,hidden=excluded.hidden,custom=excluded.custom`,
        item.key,products.get(item.key).version,Number(hide),Number(custom.has(item.key)));
      if (hide) off.add(item.key); else off.delete(item.key);
    }
    const display=p=>price(p)+(p.interval?' / '+p.interval:'');
    function render(source,file) {
      if (publishing) source=publishing.render(source,file);
      if (!flags.products) return source;
      return source.replace(/<!--item:([a-z0-9-]+)-->([\s\S]*?)<!--\/item-->/g,(_,key,markup)=>{
        const p=products.get(key);
        if (!p || hidden(key)) return '';
        return markup.replace(/<strong>[\s\S]*?<\/strong>\s*(?:<span>[\s\S]*?<\/span>)?/,()=>
          '<strong>'+esc(p.title)+' · '+display(p)+'</strong>'+(p.description?'<span>'+esc(p.description)+'</span>':''));
      });
    }
    function inventory(user) {
      if (!providers.length) return '<p>请先在生成器的「网站变现」配置至少一个自动交付商品，再部署私有包。</p>';
      function editor(p) {
        const active=p && !hidden(p.key);
        const fields=p?hiddenInput('key',p.key)+hiddenInput('version',p.version)+
          '<p>'+esc(p.key)+' · '+display(p)+'</p>':
          `<p>新增一次性文字商品，保存后在 Shop 展示。附件或订阅商品请在生成器配置。</p>
          <label>收款平台<select name="provider">${providers.map(k=>'<option>'+k+'</option>').join('')}</select></label>
          <label>商品编号<input name="sku" required maxlength="40" placeholder="pro-guide" pattern="[a-z0-9][a-z0-9\\-]{0,39}"></label>
          <label>币种<select name="currency">${['USD','EUR','GBP','HKD','CAD','AUD'].map(k=>'<option>'+k+'</option>').join('')}</select></label>`;
        return `<details><summary>${p ? (active?'在售':'已下架')+' · '+esc(p.title)+' · '+display(p):'＋ 新增文字商品'}</summary>
          ${form(user,'admin/products',fields+`
            <label>公开标题<input name="title" maxlength="90" required value="${esc(p?.title||'')}"></label>
            <label>公开介绍<textarea name="description" maxlength="240">${esc(p?.description||'')}</textarea></label>
            ${p?.interval?'<p>订阅价格和周期已锁定，改价请新增计划。</p>':
              '<label>价格<input name="amount" type="number" step=".01" min="1" max="999999.99" required value="'+(p?decimal(p):'')+'"></label>'}
            <label>付款后交付的正文<textarea rows="5" name="text" maxlength="30000">${esc(p?.text||'')}</textarea></label>
            ${p?.file||p?.asset?'<p>保留附件 '+esc(p.asset || p.file.name)+'</p>':''}
            <label><input type="checkbox" name="listed" value="yes" ${active || !p?'checked':''}> 在售</label>
            <p>${button('保存商品','save')}</p>`)}</details>`;
      }
      return '<p>更新仅影响新订单。下架保留历史订单，不停止续费。</p>'+editor(null)+[...products.values()].map(editor).join('');
    }

    const titles=`SELECT o.id,o.version,o.paid,o.created,o.remote,o.provider,o.payment,m.sub,m.state,m.until_at,
      a.name,h.created AS held,r.payment AS revoked,json_extract(p.spec,'$.title') AS title,
      json_extract(p.spec,'$.minor') AS minor,json_extract(p.spec,'$.currency') AS currency
      FROM orders o JOIN products p ON p.version=o.version LEFT JOIN accounts a ON a.owner=o.owner
      LEFT JOIN members m ON m.id=o.id LEFT JOIN holds h ON h.id=o.id
      LEFT JOIN revoked r ON r.provider=o.provider AND r.payment=o.payment`;
    const state=o=>o.revoked?'退款或争议':o.held?'访问暂停':!o.paid?'待确认':o.sub && o.until_at<=Date.now()?'会员已到期':
      ctx.refunded(o.provider,o.payment)>0?'部分退款':'已付款';
    const modes={all:'全部',paid:'已付款',partial:'部分退款',pending:'待确认',held:'已暂停',revoked:'退款或争议'};
    const filters={all:'1',paid:'o.paid IS NOT NULL AND r.payment IS NULL',partial:`r.payment IS NULL AND EXISTS (
      SELECT 1 FROM refund_entries f WHERE f.provider=o.provider AND f.payment=o.payment AND f.state='complete')`,pending:'o.paid IS NULL',held:'h.id IS NOT NULL',revoked:'r.payment IS NOT NULL'};
    function orderList(user,member,url) {
      const q=(url.searchParams.get('q')||'').trim().slice(0,128);
      const mode=Object.hasOwn(filters,url.searchParams.get('status')) ? url.searchParams.get('status'):'all';
      const offset=Math.max(0,Math.min(10000000,parseInt(url.searchParams.get('start'),10)||0));
      const term='%'+q+'%';
      const rows=all(`${titles} WHERE ${member?'m.sub IS NOT NULL':'1'} AND ${filters[mode]}
        AND (o.id LIKE ? OR o.remote LIKE ? OR o.payment LIKE ? OR m.sub LIKE ? OR a.name LIKE ? OR json_extract(p.spec,'$.title') LIKE ?)
        ORDER BY o.created DESC LIMIT 31 OFFSET ?`,term,term,term,term,term,term,offset);
      const path=member?'admin/members':'admin/orders';
      const link=(label,start)=>'<a href="?'+esc(new URLSearchParams({q,status:mode,start}))+'">'+label+'</a>';
      const actions=(o)=>form(user,path,hiddenInput('id',o.id)+
        (!o.paid || o.sub ? button('重新核验','verify') : '')+(o.paid&&!o.revoked ? button(o.held?'恢复访问':'暂停访问',o.held?'release':'hold','class="secondary"'):''));
      return `<form method="get" class="search"><input name="q" value="${esc(q)}" placeholder="用户名、商品、订单或交易编号">
        <select name="status">${Object.entries(modes).map(([k,v])=>'<option value="'+k+'" '+(k===mode?'selected':'')+'>'+v+'</option>').join('')}</select>
        <button>查询</button></form>
        <p class="muted">暂停访问只限制内容和下载。${flags.refunds?'退款请在订单管理中按交易提交，默认不停止续费。':'退款、停止扣款请在支付平台处理。'}</p>
        ${!rows.length?'<p>暂无符合条件的记录。</p>':''}
        ${rows.slice(0,30).map(o=>{
          const mail=one('SELECT sent,due,attempts FROM mail WHERE id=? ORDER BY created DESC LIMIT 1',o.id);
          return `<details><summary>${esc(o.title)} · ${price(o)} · ${state(o)}<small>${esc(o.name||'访客')} · ${o.provider} · ${when(o.created)} UTC</small></summary>
            <p>订单编号 <code>${o.id}</code></p>
            <p>平台订单 ${esc(o.remote||'未建立')} · 当前交易 ${esc(o.payment||'待确认')}</p>
            ${o.sub?'<p>订阅 '+esc(o.sub)+' · '+esc(o.state)+' · 付费至 '+when(o.until_at)+' UTC</p>':''}
            ${mail?'<p>邮件 '+(mail.sent?'已提交':mail.due?'等待发送':'已停止')+' · 重试 '+mail.attempts+' 次</p>':''}
            ${o.remote?actions(o):''}${!member && ops?ops.orderTools(user,o):''}</details>`;
        }).join('')}
        <nav>${offset?link('上一页',Math.max(0,offset-30)):''}${rows.length>30?link('下一页',offset+30):''}</nav>`;
    }

    function members(user,url) {
      const q=(url.searchParams.get('q')||'').slice(0,128);
      const page=Math.min(100000,Math.max(0,parseInt(url.searchParams.get('users'))||0));
      const users=all(`SELECT a.name,a.owner,a.disabled,a.created,count(o.id) AS orders
        FROM accounts a LEFT JOIN orders o ON o.owner=a.owner WHERE a.name LIKE ?
        GROUP BY a.owner ORDER BY a.created DESC LIMIT 21 OFFSET ?`,'%'+q+'%',page*20);
      const more=(title,n)=>'<a href="?'+esc(new URLSearchParams({q,users:n}))+'">'+title+'</a>';
      return `<h2>用户账号</h2><p>停用账号会立即退出所有会话。若需限制商品领取，请在订单或订阅中暂停访问。</p>
        <form method="get" class="search"><input name="q" value="${esc(q)}" placeholder="查找用户名"><button>查找</button></form>
        ${users.slice(0,20).map(a=>`<article><strong>${esc(a.name)}</strong> · ${a.disabled?'已停用':'正常'} · ${a.orders} 笔订单
        <small>注册于 ${when(a.created)} UTC</small>
        ${ops?.assign(user,a)||''}
        ${form(user,'admin/members',hiddenInput('owner',a.owner)+button(a.disabled?'启用账号':'停用账号',a.disabled?'enable':'disable','class="secondary"'))}</article>`).join('')||'<p>暂无符合条件的账号。</p>'}
        <nav>${page?more('上一页',page-1):''}${users.length>20?more('下一页',page+1):''}</nav>
        <h2>订阅与会员权限</h2>${orderList(user,true,url)}`;
    }
    function sales(start,end=null) {
      return all(`WITH sales AS (
        SELECT t.provider,json_extract(p.spec,'$.currency') AS currency,json_extract(p.spec,'$.minor') AS minor,
          r.payment AS revoked,t.confirmed,
          (SELECT coalesce(sum(f.minor),0) FROM refund_entries f
            WHERE f.provider=t.provider AND f.payment=t.payment AND f.state='complete') AS returned
        FROM receipts t JOIN orders o ON o.id=t.id JOIN products p ON p.version=o.version
        LEFT JOIN revoked r ON r.provider=t.provider AND r.payment=t.payment
        WHERE (? IS NULL OR t.confirmed>=?) AND (? IS NULL OR t.confirmed<?))
        SELECT provider,currency,count(*) AS payments,sum(minor) AS gross,
        count(revoked) AS flagged,sum(CASE WHEN revoked IS NOT NULL THEN minor ELSE 0 END) AS marked,
        sum(CASE WHEN revoked IS NOT NULL THEN minor ELSE returned END) AS excluded,
        sum(CASE WHEN confirmed IS NULL THEN 1 ELSE 0 END) AS missing
        FROM sales GROUP BY currency,provider ORDER BY currency,provider`,start,start,end,end);
    }
    function revenue(url) {
      const days=['7','30','90'].includes(url.searchParams.get('days')) ? Number(url.searchParams.get('days')) : 0;
      const start=days ? Math.floor(Date.now()/day)*day-(days-1)*day : null;
      const result=sales(start);
      const money=(s,n)=>s.currency+' '+(n/100).toFixed(2);
      return `<nav class="tabs">${[0,7,30,90].map(n=>'<a '+(days===n?'aria-current="page"':'')+' href="?days='+n+'">'+(n?'近 '+n+' 天':'全部')+'</a>').join('')}</nav>
        <p>按确认收款时间统计，使用 UTC 日期。每笔续费单独计入，重复通知不重复累计。</p>
        ${ops?.totals(result,start)||''}
        <div class="tiles">${result.map(s=>`<article><small>${s.provider==='stripe'?'Stripe':'PayPal'} · ${s.payments} 笔收款</small>
          <strong class="big">${money(s,s.gross-s.excluded)}</strong>扣除退款和争议后的收款
          <p>确认总额 ${money(s,s.gross)}<br>退款、撤销或争议 ${s.flagged} 笔 · 原金额 ${money(s,s.marked)}<br>部分退款扣减 ${money(s,s.excluded-s.marked)}</p>
          ${s.missing?'<small>'+s.missing+' 笔历史续费缺少确认日期，仅计入全部。</small>':''}</article>`).join('')||'<p>所选时段暂无已核实收款。</p>'}</div>
        <p class="muted">已核实部分退款从原收款期扣除，争议、撤销或金额不明的退款暂扣整笔。${flags.income?'广告与联盟收入含手工及已同步记录。预估收入和批准佣金不代表已到账，各币种不换算。':'不含广告、联盟收入。'}不含外部付款、平台手续费与税费，结算净额请以支付平台账单为准。</p>`;
    }

    async function change(section,f,user) {
      const action=f.get('action');
      if (section==='portfolio') return fleet.change(f);
      if (section==='tasks') return tasks.change(f);
      if (section==='analytics' && action==='sync' && sync) return sync.update(f.get('source'),true);
      if (ops && (['income','levels','coupons'].includes(section) || ['assign','refund','refreshRefund','retryCancel','resend'].includes(action)))
        return ops.change(section,f,user);
      if (section==='products' && action==='save') return saveItem(f);
      if (section==='members' && ['disable','enable'].includes(action)) {
        const owner=f.get('owner');
        if (!run('UPDATE accounts SET disabled=? WHERE owner=?',Number(action==='disable'),owner).changes) fail(404,'账号不存在。');
        run('DELETE FROM sessions WHERE owner=?',owner);
        return;
      }
      if (['orders','members'].includes(section)) {
        const o=order(f.get('id'));
        if (!o || (section==='members' && !o.sub)) fail(404,'找不到相应订单。');
        if (action==='verify') {
          if (o.paid && !o.sub) fail(409,'此订单已确认。退款和争议通过平台通知同步。');
          await verify(o);
          return;
        }
        if (!o.paid || o.revoked) fail(409,'此订单没有可调整的付费权限。');
        if (action==='hold') return run('INSERT OR IGNORE INTO holds VALUES (?,?)',o.id,Date.now());
        if (action==='release') return run('DELETE FROM holds WHERE id=?',o.id);
      }
      fail(400,'无效操作。');
    }
    function dashboard(res,user,section,url) {
      const links=['',...sections].map(k=>`<a href="${home}${k?'/'+k:''}" ${k===section?'aria-current="page"':''}>${labels[k]||'概览'}</a>`).join('');
      function overview() {
        const count=sql=>one(sql).n;
        const cards=[
          ['members','注册用户',()=>count('SELECT count(*) n FROM accounts')],
          ['members','付费期内订阅',()=>one(`SELECT count(*) n FROM members m JOIN orders o ON m.id=o.id
            LEFT JOIN holds h ON h.id=o.id LEFT JOIN revoked r ON r.provider=o.provider AND r.payment=o.payment
            WHERE m.until_at>? AND h.id IS NULL AND r.payment IS NULL`,Date.now()).n],
          ['orders','已创建平台订单',()=>count('SELECT count(*) n FROM orders WHERE remote IS NOT NULL')],
          ['products','在售商品',()=>products.size-off.size]
        ];
        return `${insights?'<p><a href="'+home+'/insights">查看工具优先级、关键词和变现建议 →</a></p>':''}<div class="tiles">${cards.filter(([k])=>flags[k]).map(([k,title,get])=>
          '<a href="'+home+'/'+k+'">'+esc(title)+'<strong class="big">'+get()+'</strong></a>').join('')}</div>
          ${flags.revenue?'<h2>收入概览</h2>'+revenue(url):''}
          ${!providers.length?'<p>尚未配置收款。可在生成器「网站变现」中添加 Stripe 或 PayPal 自动交付商品。</p>':''}`;
      }
      const body=section==='portfolio'?fleet.page(user,url):section==='tasks'?tasks.page(user,url):section==='insights'?insights():section==='analytics'?analytics.page(user,sync):section==='orders'?orderList(user,false,url):section==='products'?inventory(user):
        section==='members'?members(user,url):section==='revenue'?revenue(url):section?ops.page(section,user,url):overview();
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>${labels[section]||'网站概览'} · 管理后台</title>
        <style>*{box-sizing:border-box}body{margin:auto;max-width:1100px;padding:clamp(14px,4vw,42px);font:15px/1.6 system-ui;background:#f5f7fa;color:#192f31;overflow-wrap:anywhere}
        header,nav,form.search{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header{justify-content:space-between}
        nav{margin:18px 0}${tasks?'body>nav{gap:5px}body>nav a{padding:8px 10px}':''}a{color:#125b50;text-decoration:none}nav a,button{font:inherit;border:0;padding:8px 14px;border-radius:9px;cursor:pointer}
        button,nav a[aria-current]{color:white;background:#155b4f}nav a:hover,.secondary{background:#dfede8;color:#125b50}button{margin:4px 6px 4px 0}
        button.danger{background:#963327}h1{font-size:26px}h2{font-size:20px;margin-top:28px}small,.muted{font-size:14px;display:block;color:#536968}
        article,details,.tiles>a{background:white;border:1px solid #dce5e4;border-radius:14px;padding:18px;margin:12px 0;min-width:0}
        summary{font-weight:600;cursor:pointer}summary small{margin-top:6px;font-weight:400}
        .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:14px}.tiles>*{margin:0}
        .big{display:block;font-size:26px;margin:6px 0;font-variant-numeric:tabular-nums}label{display:block;margin:12px 0}
        input:not([type=checkbox]),select,textarea{display:block;width:100%;font:inherit;border:1px solid #b4c8c4;border-radius:8px;background:white;color:inherit;padding:10px}
        form.search input{flex:2 1 220px;min-width:0}form.search select{flex:1 1 120px}input[type=checkbox]{width:18px;height:18px}code{user-select:all}</style>
        </head><body><header><a href="${root}">← ${esc(site.brand||base.host)}</a><strong>管理后台 · ${live?'正式环境':'沙盒环境'}</strong>${logout(user)}</header>
        <nav>${links}</nav><main><h1>${labels[section]||'网站概览'}</h1>${url.searchParams.has('saved') && !(publishing && section==='tasks' && url.searchParams.has('history'))?'<p role="status">已保存</p>':''}${body}</main></body></html>`);
    }

    async function visit({req,res,route,post,read,guest,issue}) {
      const url=new URL(req.url,base);
      const operator=route==='admin' || route.startsWith('admin/');
      const section=route.slice(6);
      const account=['register','account','password','backup','reset'].includes(route);
      const user=one(`SELECT s.owner,s.csrf,a.name FROM sessions s LEFT JOIN accounts a ON a.owner=s.owner
        WHERE s.sid=? AND s.expires>? AND (s.owner='admin' OR (a.disabled=0 AND ?=1))`,guest,Date.now(),Number(flags.accounts));
      if (ops && read && /^benefit(?:-download)?\/[a-z0-9-]+$/.test(route))
        return ops.benefit(user?.owner,route,req,res);
      if (route==='catalog' && read && flags.products) {
        const cards=[...products.values()].filter(p=>!hidden(p.key)).map(p=>
          `<article><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><p>${display(p)} · ${p.interval?'Renews until canceled':'One-time payment'}</p>
            <a class="button" href="${store}product/${p.key}">View product</a></article>`);
        return html(res,'Shop',cards.join('')||'<p>No products available.</p>');
      }
      if (!operator && !account && route!=='logout') return user && user.owner!==reserved ? user.owner : guest;
      if ((!post && !read) || (account && !flags.accounts) || (operator && section && !sections.includes(section)))
        fail(404,'Page not found');
      if (!user) {
        if ((operator && section) || ['logout','password','backup'].includes(route)) fail(403,'Sign in first.');
        if (route==='reset') {
          if (read) return html(res,'Reset password',`<form method="post"><label>Username<input name="name" required maxlength="32" autocomplete="username"></label>
            <label>Single-use password reset code<input name="backup" required maxlength="64" autocomplete="off"></label>
            <label>New password${password('password','new-password')}</label><button>Reset and sign in again</button></form>`);
          const f=new URLSearchParams((await readBody(req)).toString());
          limit('reset:'+guest,6);
          const code=digest((f.get('backup')||'').trim()), pass=f.get('password')||'';
          const a=one('SELECT owner FROM accounts WHERE name=? AND disabled=0 AND owner IN (SELECT owner FROM backup_codes WHERE hash=?)',
            (f.get('name')||'').trim().toLowerCase(),code);
          if (!a || pass.length<12 || pass.length>256) fail(400,'Check your username, password and reset code.');
          const fresh=token(), hash=await derive(pass,fresh);
          if (!run('DELETE FROM backup_codes WHERE owner=? AND hash=?',a.owner,code).changes) fail(409,'Reset code already used.');
          run('UPDATE accounts SET salt=?,hash=? WHERE owner=? AND disabled=0',fresh,hash.toString('hex'),a.owner);
          run('DELETE FROM sessions WHERE owner=?',a.owner);
          return redirect(res,store+'account');
        }
        if (read) return authPage(res,operator,route==='register',guest);
        const f=new URLSearchParams((await readBody(req)).toString());
        return authenticate(f,operator,route==='register',guest,issue,res);
      }
      if (operator && user.owner!==reserved) fail(403,'Administrator access required.');
      if (account && user.owner===reserved) return redirect(res,home);
      if (read) {
        if (operator) return dashboard(res,user,section,url);
        if (account) return accountPage(user,res);
        fail(405,'Use the sign out form.');
      }
      const f=new URLSearchParams((await readBody(req)).toString());
      if (f.get('csrf')!==user.csrf || !one('SELECT 1 FROM sessions WHERE sid=? AND expires>?',guest,Date.now()))
        fail(403,'Reload this page and try again.');
      if (route==='logout') {
        run('DELETE FROM sessions WHERE sid=?',guest);
        issue(token());
        return redirect(res,user.owner===reserved?home:store+'account');
      }
      if (route==='password' || route==='backup') {
        limit('password:'+guest,6);
        const a=one('SELECT * FROM accounts WHERE owner=?',user.owner);
        const next=f.get('password')||'', current=f.get('current')||'';
        if ((route==='password' && (next.length<12 || next.length>256)) || current.length>256 ||
            !timingSafeEqual(await derive(current,a.salt),Buffer.from(a.hash,'hex'))) fail(400,'Check both passwords.');
        if (route==='backup') {
          if (!one('SELECT 1 FROM sessions WHERE sid=?',guest)) fail(403,'Sign in again.');
          const code=token();
          run('INSERT OR REPLACE INTO backup_codes VALUES (?,?)',user.owner,digest(code));
          return html(res,'Password reset code','<p>Store this code privately. It will only be displayed once.</p><code>'+code+'</code><p><a href="'+store+'account">Back to account</a></p>');
        }
        const fresh=token(), hash=await derive(next,fresh);
        if (!run('UPDATE accounts SET salt=?,hash=? WHERE owner=? AND hash=? AND disabled=0',
            fresh,hash.toString('hex'),user.owner,a.hash).changes) fail(409,'Sign in again.');
        run('DELETE FROM sessions WHERE owner=?',user.owner);
        run('DELETE FROM backup_codes WHERE owner=?',user.owner);
        issue(token());
        return redirect(res,store+'account');
      }
      if (!operator || !section) fail(400,'Invalid request.');
      const result=await change(section,f,user);
      if (section==='tasks' && result?.query) return redirect(res,home+'/tasks?'+result.query);
      return redirect(res,home+'/'+section+'?saved=1'+(section==='tasks'?'&state='+result:''));
    }
    return {visit,render,hidden,ops,analytics,fleet};
  };
})(typeof window!=='undefined'?window:globalThis);
