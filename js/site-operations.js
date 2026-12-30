// Only exported when an operator enables one of the advanced store features.
(function(global) {
  global.QuestSiteOperations=function operations(ctx) {
    const {site,db,one,run,all,order,product,products,price,decimal,live,env,store,esc,fail,token,digest,
      stripe,paypal,paymentDetails,download,deliver,address,form,button,hiddenInput,when,hidden,html,reauth,stopRenewal,refunded,sync}=ctx;
    const flags=site.admin;
    const input=hiddenInput;
    const dateText=ms=>new Date(ms).toISOString().slice(0,10);
    const dateValue=s=>{
      const ms=Date.parse(s+'T00:00:00Z');
      if (!/^\d{4}-\d\d-\d\d$/.test(s) || !Number.isFinite(ms) || dateText(ms)!==s) fail(400,'请核对日期。');
      return ms;
    };
    const money=(currency,value)=>currency+' '+(value/100).toFixed(2);
    const enabled=key=>{ if (!flags[key]) fail(404,'Module disabled.'); };
    const options=(list,current)=>list.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(current)?'selected':'')+'>'+esc(v)+'</option>').join('');
    const items=()=>[...products.values()];
    db.exec(`CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,sku TEXT,pct INTEGER,expires INTEGER,active INTEGER);
      CREATE TABLE IF NOT EXISTS levels(rank INTEGER PRIMARY KEY,name TEXT UNIQUE);
      CREATE TABLE IF NOT EXISTS assignments(owner TEXT PRIMARY KEY,rank INTEGER,until_at INTEGER);
      CREATE TABLE IF NOT EXISTS benefits(sku TEXT PRIMARY KEY,rank INTEGER);
      CREATE TABLE IF NOT EXISTS upgrades(sku TEXT PRIMARY KEY,rank INTEGER);
      CREATE TABLE IF NOT EXISTS earnings(id INTEGER PRIMARY KEY,kind TEXT,channel TEXT,reference TEXT,currency TEXT,
        minor INTEGER,earned INTEGER,voided INTEGER);
      CREATE UNIQUE INDEX IF NOT EXISTS active_income ON earnings(kind,channel,reference) WHERE voided IS NULL;
      CREATE INDEX IF NOT EXISTS income_dates ON earnings(earned);`);

    // Keep the old one-refund-per-payment table untouched on upgrades.
    if (one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='refunds'")) {
      db.exec(`INSERT OR IGNORE INTO refund_entries(request,provider,payment,id,ref,minor,state,created)
        SELECT 'legacy:'||r.provider||':'||r.payment,r.provider,r.payment,r.id,r.ref,json_extract(p.spec,'$.minor'),r.state,r.created
        FROM refunds r JOIN orders o ON o.id=r.id JOIN products p ON p.version=o.version`);
    }
    const status={sending:'已发起，请核对平台状态',pending:'平台处理中',complete:'已退款',failed:'平台未完成，需人工核对',unknown:'结果待核对，请勿重复退款'};
    const cancelStatus={waiting:'退款成功后停止续费',working:'正在停止续费',done:'已停止续费',failed:'停止续费未确认，请核对平台状态'};
    const entries=(provider,payment)=>all('SELECT * FROM refund_entries WHERE provider=? AND payment=? ORDER BY rowid',provider,payment);
    const open=row=>!['complete','failed'].includes(row.state);
    const canStop=o=>o.sub && !['ending','expired','canceled'].includes(o.state);
    // Claim only a completed refund. A cancellation failure never resubmits a refund.
    async function cancel(row,retry=false) {
      if (!flags.cancelAfterRefund || !run(`UPDATE refund_entries SET cancellation='working'
        WHERE request=? AND state='complete' AND cancellation=?`,row.request,retry?'failed':'waiting').changes) return;
      try {
        await stopRenewal(order(row.id));
        run("UPDATE refund_entries SET cancellation='done' WHERE request=?",row.request);
      } catch {
        run("UPDATE refund_entries SET cancellation='failed' WHERE request=?",row.request);
      }
    }
    if (flags.cancelAfterRefund) {
      run("UPDATE refund_entries SET cancellation='failed' WHERE cancellation='working'");
      for (const row of all("SELECT * FROM refund_entries WHERE cancellation='waiting' AND state='complete'")) void cancel(row);
    }
    async function settle(row,r) {
      const p=product(order(row.id)), isStripe=row.provider==='stripe';
      if (!r?.id || (row.ref && r.id!==row.ref)) fail(409,'退款编号不一致。');
      const matches=isStripe ? r.payment_intent===row.payment && r.currency===p.currency.toLowerCase() && r.amount===row.minor :
        r.amount?.currency_code===p.currency && Number(r.amount.value)===row.minor/100;
      if (!matches) fail(409,'退款金额或交易不一致，请在平台核对。');
      const state=['succeeded','COMPLETED'].includes(r.status)?'complete':
        ['failed','canceled','CANCELLED','CANCELED','FAILED'].includes(r.status)?'failed':'pending';
      db.exec('BEGIN IMMEDIATE');
      try {
        run(`UPDATE refund_entries SET ref=?,state=? WHERE request=? AND state!='complete'
          AND (ref IS NULL OR ref=?) AND (state!='failed' OR ?='complete')`,r.id,state,row.request,r.id,state);
        if (refunded(row.provider,row.payment)>=p.minor) run('INSERT OR IGNORE INTO revoked VALUES (?,?)',row.provider,row.payment);
        db.exec('COMMIT');
      } catch(e) { db.exec('ROLLBACK'); throw e; }
      if (state==='complete') await cancel(row);
    }
    async function refreshRefund(row) {
      const ref=encodeURIComponent(row.ref);
      const result=row.provider==='stripe'?await stripe('refunds/'+ref):await paypal('/v2/payments/refunds/'+ref);
      return settle(row,result);
    }
    // Recover confirmed requests when the provider webhook is late or was missed.
    if (flags.refunds) {
      let polling=false;
      setInterval(async()=>{
        if (polling) return;
        polling=true;
        try {
          for (const row of all("SELECT * FROM refund_entries WHERE state='pending' AND ref IS NOT NULL")) {
            try { await refreshRefund(row); } catch { /* Retain the reservation for the next check. */ }
          }
        } finally { polling=false; }
      },300000).unref();
    }
    async function refund(f,user) {
      enabled('refunds');
      const id=f.get('id'),payment=f.get('payment'),o=order(id);
      if (!o?.paid || !one('SELECT 1 FROM receipts WHERE provider=? AND payment=? AND id=?',o.provider,payment,id))
        fail(409,'订单与交易不匹配。');
      const provider=o.provider,action=f.get('action');
      if (action!=='refund') {
        const row=entries(provider,payment).find(r=>r.request===f.get('request'));
        if (!row?.ref) fail(409,'请在原支付平台核对结果。');
        if (action==='retryCancel') {
          enabled('cancelAfterRefund');
          await reauth(f,user);
          if (row.state!=='complete' || row.cancellation!=='failed') fail(409,'无需重试。');
          return cancel(row,true);
        }
        return refreshRefund(row);
      }
      if (f.get('confirm')!=='yes') fail(409,'请确认退款。');
      await reauth(f,user);
      // No await between reading the available balance and reserving this request.
      const history=entries(provider,payment);
      if (history.some(open) || one('SELECT 1 FROM revoked WHERE provider=? AND payment=?',provider,payment))
        fail(409,'交易已标记或退款未确认，请核对。');
      const p=product(o), remaining=p.minor-refunded(provider,payment);
      const stop=f.get('stop')==='yes';
      if (stop && (!flags.cancelAfterRefund || !canStop(order(id)))) fail(409,'请核对订阅状态。');
      if ((flags.partialRefunds || history.length) && f.get('revision')!==String(history.length))
        fail(409,'退款记录已更新，请刷新。');
      let minor=remaining;
      if (flags.partialRefunds) {
        const raw=f.get('amount')||'';
        if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw)) fail(400,'金额最多两位小数。');
        const [units,fraction='']=raw.split('.');
        minor=Number(units)*100+Number((fraction+'00').slice(0,2));
      } else if (f.has('amount')) fail(400,'未开启部分退款。');
      if (minor<=0 || minor>remaining) fail(409,'请核对剩余可退金额。');
      const key=digest('refund:'+provider+':'+payment+':'+history.length).slice(0,32);
      if (!run(`INSERT OR IGNORE INTO refund_entries(request,provider,payment,id,minor,state,created,cancellation)
        VALUES (?,?,?,?,?,'sending',?,?)`,key,provider,payment,id,minor,Date.now(),stop?'waiting':null).changes)
        fail(409,'已提交，请刷新查看。');
      try {
        const r=provider==='stripe' ? await stripe('refunds',{payment_intent:payment,amount:minor,'metadata[request]':key},key) :
          await paypal('/v2/payments/captures/'+encodeURIComponent(payment)+'/refund',
            {custom_id:key,amount:{currency_code:p.currency,value:decimal({minor})}},key);
        await settle({id,provider,payment,minor,request:key},r);
      } catch {
        run("UPDATE refund_entries SET state='unknown' WHERE request=? AND state='sending'",key);
        fail(503,'未能确认退款结果。请在支付平台核对，勿重复退款。');
      }
    }
    async function refundEvent(provider,payment,data) {
      if (!payment || !data.id) return false;
      const key=provider==='stripe'?data.metadata?.request:data.custom_id;
      const row=entries(provider,payment).find(r=>r.ref===data.id || (!r.ref && r.request===key));
      if (!row) return false;
      if (provider==='paypal' && !data.amount?.currency_code) {
        // Older sale events use a different money format. Verify the v2 refund directly.
        await refreshRefund({...row,ref:data.id});
      } else await settle(row,data);
      return true;
    }
    const validMail=o=>o?.paid && !o.held && !o.revoked && (!o.sub || o.until_at>Date.now()) &&
      !entries(o.provider,o.payment).some(open);
    async function resend(f) {
      enabled('resend');
      const o=order(f.get('id'));
      if (!validMail(o) || o.payment!==f.get('payment')) fail(409,'仅可补发仍有领取权限的订单。');
      const result=await paymentDetails(o,product(o));
      if (result?.payment!==o.payment || !validMail(order(o.id)) || order(o.id).payment!==o.payment)
        fail(409,'平台交易状态已变化，请重新核验。');
      const to=live?result.email:env.MAIL_TEST_TO;
      if (!address(to)) fail(409,'支付平台没有返回可用的付款邮箱。');
      const last=one('SELECT * FROM mail WHERE id=? AND payment=? ORDER BY created DESC LIMIT 1',o.id,o.payment);
      if ((last?.job||'')!==f.get('previous') || last?.created>Date.now()-60000) fail(409,'请一分钟后刷新订单再试。');
      if (last && !last.sent && last.due && last.created>Date.now()-23*3600000) {
        run('UPDATE mail SET due=?,recipient=? WHERE job=?',Date.now(),to,last.job);
      } else {
        run('INSERT INTO mail(job,id,payment,recipient,created,due) VALUES (?,?,?,?,?,?)',
          token(),o.id,o.payment,to,Date.now(),Date.now());
      }
      void deliver();
    }
    function orderTools(user,o) {
      if (!o.paid) return '';
      const p=product(o);
      const coupon=p.coupon?'<p>优惠码 '+esc(p.coupon)+' · 原价 '+money(p.currency,p.original)+'</p>':'';
      const last=one('SELECT job FROM mail WHERE id=? AND payment=? ORDER BY created DESC LIMIT 1',o.id,o.payment);
      const email=flags.resend && validMail(o) ? form(user,'admin/orders',
        input('id',o.id)+input('payment',o.payment)+input('previous',last?.job||'')+
        button(live?'补发至原付款邮箱':'补发至沙盒测试邮箱','resend','class="secondary"')):'';
      if (!flags.refunds) return coupon+email;
      const receipts=all(`SELECT t.payment,t.confirmed,r.payment AS revoked FROM receipts t
        LEFT JOIN revoked r ON t.payment=r.payment AND t.provider=r.provider WHERE t.id=? ORDER BY confirmed DESC`,o.id);
      return coupon+email+receipts.map(t=>{
        const rows=entries(o.provider,t.payment);
        const fields=input('id',o.id)+input('payment',t.payment);
        const password='<label>管理密码<input type="password" name="password" autocomplete="current-password" required maxlength="256"></label>';
        const header='<p>'+when(t.confirmed)+' UTC · '+esc(t.payment)+' · 实付 '+price(p)+'</p>';
        const history=rows.map(row=>{
          const ids=fields+input('request',row.request);
          const cancelText=row.cancellation && row.state!=='failed'?' · '+cancelStatus[row.cancellation]:'';
          return '<p>'+status[row.state]+' · '+money(p.currency,row.minor)+cancelText+'<small>'+esc(row.ref||row.request)+'</small></p>'+
            (row.ref && open(row)?form(user,'admin/orders',ids+button('查询退款状态','refreshRefund')):'')+
            (flags.cancelAfterRefund && row.cancellation==='failed'?form(user,'admin/orders',ids+password+button('仅重试停止续费','retryCancel')):'');
        }).join('');
        const left=p.minor-refunded(o.provider,t.payment);
        if (t.revoked || left<=0 || rows.some(open)) return header+history+(t.revoked?'已退清、撤销或有争议':'');
        const amount=flags.partialRefunds?`<label>本次退款（${p.currency}）<input type="number" name="amount" required min="0.01" step="0.01" max="${decimal({minor:left})}" placeholder="最多 ${decimal({minor:left})}"></label>`:'';
        const stop=flags.cancelAfterRefund && canStop(o)?
          '<label><input name="stop" value="yes" type="checkbox"> 本次退款成功后停止此订阅续费，包括部分退款</label>':'';
        return `${history}<details><summary>原路退款 · 可退 ${money(p.currency,left)} · ${when(t.confirmed)}</summary>${header}
          ${form(user,'admin/orders',fields+input('revision',rows.length)+amount+password+stop+`
            <label><input name="confirm" value="yes" type="checkbox" required> 确认退回${amount?'所填':'全部剩余'}金额。退清将暂停该笔访问。${canStop(o)?'默认保留续费。':''}</label>
            ${button(live?'确认原路退款':'提交沙盒退款','refund','class="danger"')}`)}</details>`;
      }).join('');
    }

    function coupons(user) {
      const scope=[['','所有一次性商品'],...items().filter(p=>!p.interval).map(p=>[p.key,p.title+' · '+p.key])];
      const rows=all(`SELECT c.*,count(o.paid) AS used FROM coupons c
        LEFT JOIN products p ON json_extract(p.spec,'$.coupon')=c.code
        LEFT JOIN orders o ON o.version=p.version GROUP BY c.code ORDER BY c.rowid DESC`);
      return `<p>仅限一次性付款。支付前由服务器重新核价，折后金额不能低于 1 个货币单位。已创建的结账单保持原价。</p>
        <article>${form(user,'admin/coupons',`<label>优惠码<input name="code" maxlength="32" required placeholder="WELCOME10"></label>
        <label>减免百分比（1 至 90）<input type="number" name="pct" min="1" max="90" required placeholder="10"></label>
        <label>适用范围<select name="sku">${options(scope,'')}</select></label>
        <label>有效至（含当日，UTC，留空不限）<input type="date" name="end"></label>${button('创建优惠码','create')}`)}</article>
        ${rows.map(c=>`<article><strong>${esc(c.code)} · 减免 ${c.pct}%</strong> · ${esc(c.sku||'所有一次性商品')} · 已付款 ${c.used} 笔
          <p>${c.active?'已启用':'已停用'} · ${!c.expires?'长期有效':(c.expires<=Date.now()?'已过期 ':'截至 ')+dateText(c.expires-1)}</p>
          ${form(user,'admin/coupons',input('code',c.code)+button(c.active?'停用':'启用',c.active?'pause':'activate'))}</article>`).join('')}`;
    }
    function editCoupon(f,action) {
      const code=(f.get('code')||'').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,32}$/.test(code)) fail(400,'优惠码使用 3–32 位英文、数字、下划线或中划线。');
      if (action==='pause' || action==='activate') return run('UPDATE coupons SET active=? WHERE code=?',Number(action==='activate'),code);
      const pct=Number(f.get('pct')),sku=f.get('sku')||'';
      const expires=f.get('end')?dateValue(f.get('end'))+86400000:null;
      if (action!=='create' || !Number.isInteger(pct) || pct<1 || pct>90 || (expires && expires<=Date.now()) ||
        (sku && (!products.has(sku) || products.get(sku).interval))) fail(400,'核对适用商品、有效期和减免比例。');
      if (!run('INSERT OR IGNORE INTO coupons VALUES (?,?,?,?,1)',code,sku,pct,expires).changes)
        fail(409,'此优惠码已存在，请使用新编号。');
    }
    function discount(p,code) {
      enabled('coupons');
      const c=one('SELECT * FROM coupons WHERE code=? AND active=1',code);
      if (!c || (c.sku && c.sku!==p.key) || p.interval || (c.expires && c.expires<=Date.now()))
        fail(400,'This coupon is invalid, expired or unavailable for this product.');
      const minor=Math.round(p.minor*(100-c.pct)/100);
      if (minor<100) fail(400,'The discounted total is below the minimum payment.');
      return {...p,coupon:code,original:p.minor,minor};
    }
    function snapshotDiscount(p) {
      const {version,...data}=p;
      const spec=JSON.stringify(data),key=digest(spec);
      run('INSERT OR IGNORE INTO products VALUES (?,?)',key,spec);
      return {...data,version:key};
    }

    const ranks=()=>all('SELECT * FROM levels ORDER BY rank');
    function levels(user) {
      const list=ranks();
      const choices=[[0,'不授予'],...list.map(l=>[l.rank,l.name+' · '+l.rank])];
      return `<p>数值越高等级越高。高等级包含低等级权益。手动等级与本人有效订阅取最高值。订单恢复码不转移账号等级。</p>
        <article>${form(user,'admin/levels',`<label>名称<input name="name" maxlength="32" required placeholder="专业会员"></label>
        <label>级别（1–99，填写现有级别可更名）<input name="rank" type="number" min="1" max="99" required></label>
        ${button('保存等级','level')}`)}<p>${list.map(l=>l.rank+' · '+esc(l.name)).join('　')}</p></article>
        <p>在「会员管理」中可单独分配等级和有效期。订阅商品可自动授予等级，付款过期、暂停或退款将停止对应授权。一次性商品可加入会员权益。</p>
        ${list.length ? items().map(p=>{
          const row=one(p.interval?'SELECT rank FROM upgrades WHERE sku=?':'SELECT rank FROM benefits WHERE sku=?',p.key);
          return `<article><strong>${esc(p.title)}</strong> · ${esc(p.key)}
            ${form(user,'admin/levels',input('sku',p.key)+'<label>'+(p.interval?'有效订阅授予等级':'可直接查看及下载的最低等级')+
              '<select name="rank">'+options(choices,row?.rank||0)+'</select></label>'+button('保存权限','grant'))}</article>`;
        }).join(''):''}`;
    }
    function level(owner) {
      if (!flags.levels || !owner?.startsWith('user:')) return null;
      return one(`SELECT * FROM levels WHERE rank IN (
        SELECT rank FROM assignments WHERE owner=? AND (until_at IS NULL OR until_at>?)
        UNION SELECT u.rank FROM orders o JOIN members m ON m.id=o.id JOIN products p ON p.version=o.version
          JOIN upgrades u ON u.sku=json_extract(p.spec,'$.key')
          LEFT JOIN holds h ON h.id=o.id LEFT JOIN revoked r ON r.provider=o.provider AND r.payment=o.payment
          WHERE o.owner=? AND o.paid IS NOT NULL AND m.until_at>? AND h.id IS NULL AND r.payment IS NULL)
        ORDER BY rank DESC LIMIT 1`,owner,Date.now(),owner,Date.now());
    }
    function assign(user,a) {
      if (!flags.levels) return '';
      const manual=one('SELECT * FROM assignments WHERE owner=?',a.owner);
      const choices=[[0,'不指定'],...ranks().map(l=>[l.rank,l.name])];
      return `<details><summary>当前等级 · ${esc(level(a.owner)?.name||'普通用户')}</summary>
        ${form(user,'admin/members',input('owner',a.owner)+'<label>手动等级<select name="rank">'+options(choices,manual?.rank||0)+
          '</select></label><label>有效至（含当日，UTC，留空不限）<input name="end" type="date" value="'+
          (manual?.until_at?dateText(manual.until_at-1):'')+'"></label>'+button('更新等级','assign'))}</details>`;
    }
    function editLevel(section,f,action) {
      enabled('levels');
      const rank=Number(f.get('rank'));
      if (!Number.isInteger(rank) || rank<0 || rank>99) fail(400,'等级无效。');
      if (section==='levels' && action==='level') {
        const name=(f.get('name')||'').trim();
        if (!name || name.length>32 || !rank || one('SELECT 1 FROM levels WHERE name=? AND rank!=?',name,rank))
          fail(400,'请选择有效级别和唯一名称。');
        return run('INSERT INTO levels VALUES (?,?) ON CONFLICT(rank) DO UPDATE SET name=excluded.name',rank,name);
      }
      if (rank && !one('SELECT 1 FROM levels WHERE rank=?',rank)) fail(400,'等级不存在。');
      if (section==='members' && action==='assign') {
        const owner=f.get('owner');
        if (!one('SELECT 1 FROM accounts WHERE owner=?',owner)) fail(404,'找不到账号。');
        if (!rank) return run('DELETE FROM assignments WHERE owner=?',owner);
        const end=f.get('end')?dateValue(f.get('end'))+86400000:null;
        if (end && end<=Date.now()) fail(400,'请选择有效期限。');
        return run('INSERT OR REPLACE INTO assignments VALUES (?,?,?)',owner,rank,end);
      }
      const p=products.get(f.get('sku'));
      if (section!=='levels' || action!=='grant' || !p) fail(400,'请选择有效商品。');
      const table=p.interval?'upgrades':'benefits';
      if (!rank) return run('DELETE FROM '+table+' WHERE sku=?',p.key);
      run('INSERT OR REPLACE INTO '+table+' VALUES (?,?)',p.key,rank);
    }
    function allowed(owner,p,l=level(owner)) {
      return !!(l && p && !p.interval && !hidden(p.key) && one('SELECT 1 FROM benefits WHERE sku=? AND rank<=?',p.key,l.rank));
    }
    function benefitLink(owner,p) {
      return allowed(owner,p)?'<p><a class="button" href="'+store+'benefit/'+p.key+'">Included in your membership · Open</a></p>':'';
    }
    function account(owner) {
      const l=level(owner);
      if (!l) return '';
      return '<h2>'+esc(l.name)+'</h2>'+items().filter(p=>allowed(owner,p,l)).map(p=>
        '<article><a href="'+store+'benefit/'+p.key+'">'+esc(p.title)+'</a> · Included</article>').join('');
    }
    function benefit(owner,route,req,res) {
      enabled('levels');
      const p=products.get(route.split('/')[1]);
      if (!allowed(owner,p)) fail(403,'An eligible membership is required.');
      if (route.startsWith('benefit-download/')) return download(req,res,p);
      return html(res,p.title,'<p>Included with your membership</p><pre>'+esc(p.text)+'</pre><a class="button" href="'+store+'benefit-download/'+p.key+'">Download</a>');
    }

    const sources={ad:'广告',affiliate:'联盟推广'};
    function income(user,url) {
      const page=Math.max(0,Math.min(100000,parseInt(url.searchParams.get('page'),10)||0));
      const records=all('SELECT * FROM earnings WHERE voided IS NULL ORDER BY earned DESC,id DESC LIMIT 51 OFFSET ?',page*50);
      return `${sync?.panel(user)||''}<p>按实际结算记录填写，每个渠道使用唯一的结算编号。订单由本站自动汇总，请勿重复录入。日期按 UTC 计算。</p>
        <article>${form(user,'admin/income',`<label>来源<select name="kind"><option value="ad">广告</option><option value="affiliate">联盟推广</option></select></label>
        <label>渠道名称<input name="channel" required maxlength="64" placeholder="AdSense"></label>
        <label>结算编号<input name="reference" required maxlength="100" placeholder="2026-12"></label>
        <label>结算日<input type="date" name="date" value="${dateText(Date.now())}" required></label>
        <label>币种<input name="currency" value="USD" maxlength="3" required></label>
        <label>收入金额<input type="number" name="amount" min="0.01" step="0.01" required></label>${button('记入收入','add')}`)}</article>
        <details><summary>批量录入 · 粘贴表格</summary>
        ${form(user,'admin/income',`<label>每行依次填写日期、来源、渠道、结算编号、币种、金额。使用英文逗号或制表符分隔，最多 500 行，不含表头和引号。
        <textarea required rows="6" name="batch" placeholder="2026-12-01,广告,AdSense,AD-001,USD,35.60&#10;2026-12-01,联盟推广,Partner,REF-002,USD,12.00"></textarea></label>${button('批量记入','batch')}`)}</details>
        <h2>有效记录</h2>${records.slice(0,50).map(r=>`<article><strong>${money(r.currency,r.minor)}</strong> · ${sources[r.kind]} · ${esc(r.channel)}
        <small>${dateText(r.earned)} · ${esc(r.reference)}</small>${form(user,'admin/income',input('entry',r.id)+button('撤销记录','void','class="secondary"'))}</article>`).join('')}
        <nav>${page?'<a href="?page='+(page-1)+'">上一页</a>':''}${records.length>50?'<a href="?page='+(page+1)+'">下一页</a>':''}</nav>`;
    }
    function editIncome(f,action) {
      if (action==='void') return run('UPDATE earnings SET voided=? WHERE id=? AND voided IS NULL',Date.now(),f.get('entry'));
      const rows=action==='batch'?(f.get('batch')||'').trim().split(/\r?\n/).map(r=>r.split(r.includes('\t')?'\t':',')):
        [['date','kind','channel','reference','currency','amount'].map(k=>f.get(k)||'')];
      if (!['batch','add'].includes(action) || rows.length>500) fail(400,'请检查导入行数。');
      db.exec('BEGIN IMMEDIATE');
      try {
        rows.forEach((fields,i)=>{
          const [date,type,channel,ref,currency,amount]=fields.map(s=>s.trim());
          const kind=type==='广告'?'ad':type==='联盟推广'?'affiliate':type;
          if (fields.length!==6 || !Object.hasOwn(sources,kind) || !channel || channel.length>64 || !ref || ref.length>100 ||
            !/^[a-zA-Z]{3}$/.test(currency) || !/^\d{1,9}(\.\d{1,2})?$/.test(amount) || Number(amount)<=0 || dateValue(date)>Date.now())
            fail(400,'第 '+(i+1)+' 行数据有误。本批未导入。');
          const added=run('INSERT OR IGNORE INTO earnings(kind,channel,reference,currency,minor,earned) VALUES (?,?,?,?,?,?)',
            kind,channel,ref,currency.toUpperCase(),Math.round(Number(amount)*100),dateValue(date));
          if (!added.changes) fail(409,'第 '+(i+1)+' 行的渠道和结算编号已存在。本批未导入。');
        });
        db.exec('COMMIT');
      } catch(e) { db.exec('ROLLBACK'); throw e; }
    }
    function summary(sales,start,end=null) {
      const external=flags.income ? all(`SELECT currency,kind,sum(minor) AS total FROM earnings
        WHERE voided IS NULL AND (? IS NULL OR earned>=?) AND (? IS NULL OR earned<?) GROUP BY currency,kind
        UNION ALL SELECT currency,kind,sum(minor) FROM synced_income WHERE (? IS NULL OR earned>=?) AND (? IS NULL OR earned<?) GROUP BY currency,kind`,start,start,end,end,start,start,end,end) : [];
      const sums=new Map();
      function row(currency) {
        if (!sums.has(currency)) sums.set(currency,{orders:0,ad:0,affiliate:0});
        return sums.get(currency);
      }
      for (const s of sales) row(s.currency).orders+=s.gross-s.excluded;
      for (const s of external) row(s.currency)[s.kind]+=s.total;
      return sums;
    }
    function totals(sales,start) {
      if (!flags.income) return '';
      const sums=summary(sales,start);
      return '<h2>各币种合计</h2><div class="tiles">'+([...sums].map(([c,v])=>`<article><small>${c} · 汇总收入</small>
        <strong class="big">${money(c,v.orders+v.ad+v.affiliate)}</strong>付费订单 ${money(c,v.orders)}<br>广告 ${money(c,v.ad)}<br>联盟推广 ${money(c,v.affiliate)}</article>`).join('')||'<p>本期暂无收入。</p>')+
        '</div><p><a href="'+store+'admin/income">录入广告和联盟收入 →</a></p><h2>付费订单明细</h2>';
    }
    function page(section,user,url) {
      if (section==='income') return income(user,url);
      if (section==='levels') return levels(user);
      if (section==='coupons') return coupons(user);
      fail(404,'Page not found');
    }
    async function change(section,f,user) {
      const action=f.get('action');
      if (section==='orders' && ['refund','refreshRefund','retryCancel'].includes(action)) return refund(f,user);
      if (section==='orders' && action==='resend') return resend(f);
      if (section==='coupons') return editCoupon(f,action);
      if (section==='income' && action==='sync' && sync) return sync.update(f.get('source'));
      if (section==='income') return editIncome(f,action);
      if (section==='levels' || (section==='members' && action==='assign')) return editLevel(section,f,action);
      fail(400,'无效操作。');
    }
    return {orderTools,assign,totals,summary,page,change,account,benefit,benefitLink,discount,snapshotDiscount,refundEvent};
  };
})(typeof window!=='undefined'?window:globalThis);
