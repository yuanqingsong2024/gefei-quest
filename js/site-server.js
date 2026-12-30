// The generator serializes this function into server.mjs. Only the deployed Node process runs it.
(function (global) {
  global.QuestOrderServer = async function serve() {
    const {createServer} = await import('node:http');
    const {readFileSync,mkdirSync,openSync,closeSync,fstatSync,createReadStream,constants} = await import('node:fs');
    const {join} = await import('node:path');
    const {DatabaseSync} = await import('node:sqlite');
    const {randomBytes,createHash,createHmac,timingSafeEqual} = await import('node:crypto');
    const env = process.env;
    const checking=process.argv.includes('--check');
    let site,base;
    try {
      site=JSON.parse(readFileSync('private/catalog.json','utf8'));
      base=new URL(site.base);
      if (!Array.isArray(site.products) || !Array.isArray(site.files) || !site.files.includes('index.html')) throw Error();
    } catch {
      throw new Error('请在解压后的根目录运行，检查 private/catalog.json 是否完整。');
    }
    const issues=[];
    const address = value => typeof value === 'string' && value.length <= 254 && /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(value);
    const root = base.pathname, store = root+'_store/';
    const live = env.PAYMENT_MODE === 'live';
    const providers = new Set(site.products.map(p => p.provider));
    const required = ['PAYMENT_MODE','DATA_DIR'];
    const emailOn=!!site.admin?.resend || site.products.some(p=>p.emailDelivery);
    if (emailOn) required.push('RESEND_API_KEY','MAIL_FROM',...(live?[]:['MAIL_TEST_TO']));
    if (site.products.some(p=>p.asset)) required.push('DOWNLOAD_DIR');
    for (const p of site.products) if (p.planEnv) {
      p.plan=env[p.planEnv];
      if (!/^P-[A-Z0-9]{24}$/.test(p.plan)) issues.push('请核对订阅计划 '+p.planEnv);
    }
    if (providers.has('stripe')) required.push('STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET');
    if (providers.has('paypal')) required.push('PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET','PAYPAL_MERCHANT_ID','PAYPAL_WEBHOOK_ID');
    if (site.admin) required.push('ADMIN_PASSWORD');
    for (const key of required) if (!env[key]?.trim()) issues.push('缺少 '+key);
    if (env.PAYMENT_MODE && !['sandbox','live'].includes(env.PAYMENT_MODE)) issues.push('PAYMENT_MODE 应为 sandbox 或 live');
    if (base.protocol!=='https:' || root.startsWith('//') || !root.endsWith('/') || base.username || base.password || base.search || base.hash)
      issues.push('请核对部署网址，重新导出包含 HTTPS 目录的站点');
    if (providers.has('stripe') && env.STRIPE_SECRET_KEY && !env.STRIPE_SECRET_KEY.startsWith(live?'sk_live_':'sk_test_'))
      issues.push('STRIPE_SECRET_KEY 与 PAYMENT_MODE 不匹配');
    if (site.admin && env.ADMIN_PASSWORD && (env.ADMIN_PASSWORD.trim().length<16 || env.ADMIN_PASSWORD.length>256))
      issues.push('ADMIN_PASSWORD 需使用 16 到 256 位独立密码');
    if (emailOn) for (const key of live?['MAIL_FROM']:['MAIL_FROM','MAIL_TEST_TO'])
      if (env[key] && !address(env[key])) issues.push('请核对 '+key+' 邮箱格式');
    if (env.PORT!=null && (!/^\d+$/.test(env.PORT) || Number(env.PORT)>65535)) issues.push('PORT 应为 0 到 65535 的整数');
    if (checking) {
      // No database open, server startup, background jobs or service calls in this branch.
      const {statSync,lstatSync,accessSync}=await import('node:fs');
      const {dirname,resolve}=await import('node:path');
      const readable=(path,label)=>{
        try {
          const info=lstatSync(path);
          if (!info.isFile() || !info.size) throw Error();
          accessSync(path,constants.R_OK);
        } catch { issues.push('缺少或无法读取非空文件 '+label); }
      };
      for (const name of site.modules||[]) readable(name,name);
      for (const file of site.files) readable(join('public',file),'public/'+file);
      if (env.DOWNLOAD_DIR) for (const item of site.products) if (item.asset)
        readable(join(env.DOWNLOAD_DIR,item.asset),'DOWNLOAD_DIR/'+item.asset);
      if (env.DATA_DIR) {
        try {
          let folder=resolve(env.DATA_DIR);
          while (!statSync(folder,{throwIfNoEntry:false})) {
            const parent=dirname(folder);
            if (parent===folder) throw Error();
            folder=parent;
          }
          if (!statSync(folder).isDirectory()) throw Error();
          accessSync(folder,constants.W_OK|constants.X_OK);
          const file=join(env.DATA_DIR,env.PAYMENT_MODE+'.sqlite');
          if (['sandbox','live'].includes(env.PAYMENT_MODE) && statSync(file,{throwIfNoEntry:false})) {
            if (!statSync(file).isFile()) throw Error();
            accessSync(file,constants.R_OK|constants.W_OK);
          }
        } catch { issues.push('请检查 DATA_DIR 目录及数据库的读写权限'); }
      }
      if (issues.length) {
        console.error('启动检查未通过，请修复以下项目后重试。\n'+issues.map(x=>'• '+x).join('\n'));
        process.exitCode=1;
      } else {
        console.log('本机启动检查通过 · '+(live?'正式配置':'沙盒配置')+' · '+site.files.length+' 个站点文件 · '+site.products.length+' 个商品');
        console.log('未启动服务或连接外部平台。请另行核对持久磁盘、HTTPS 和实际业务流程。');
        if (site.admin) console.log('后台入口 '+base.href+'_store/admin');
        if (providers.size) console.log('请在沙盒核对商户、回调、交付和退款。');
        if (emailOn && !live) console.log('启动服务后，沙盒邮件仍会使用真实邮件服务，请核实 MAIL_TEST_TO。');
      }
      return;
    }
    if (issues.length) throw new Error(issues.join(' / '));
    const pp = live ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
    const token = () => randomBytes(32).toString('hex');
    const digest = s => createHash('sha256').update(s).digest('hex');
    const cookieName = '__Host-orders-'+digest(site.base+env.PAYMENT_MODE).slice(0,12);
    const dbPath = join(env.DATA_DIR, env.PAYMENT_MODE+'.sqlite');
    mkdirSync(env.DATA_DIR,{recursive:true,mode:0o700});
    const db = new DatabaseSync(dbPath);
    db.exec(`PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS products(version TEXT PRIMARY KEY, spec TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS orders(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, version TEXT NOT NULL, provider TEXT NOT NULL,
        remote TEXT, payment TEXT, paid INTEGER, recovery TEXT UNIQUE, created INTEGER NOT NULL,
        UNIQUE(provider,remote), UNIQUE(provider,payment));
      CREATE INDEX IF NOT EXISTS purchases ON orders(owner,created);
      CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,provider TEXT,sub TEXT,state TEXT,checked INTEGER,
        until_at INTEGER,UNIQUE(provider,sub));
      CREATE TABLE IF NOT EXISTS periods(provider TEXT,payment TEXT,id TEXT,until_at INTEGER,PRIMARY KEY(provider,payment));
      CREATE TABLE IF NOT EXISTS mail(job TEXT PRIMARY KEY,id TEXT,payment TEXT,recipient TEXT,
        created INTEGER,due INTEGER,sent INTEGER,attempts INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS mail_due ON mail(due) WHERE sent IS NULL;
      CREATE TABLE IF NOT EXISTS refund_entries(
        request TEXT PRIMARY KEY,provider TEXT,payment TEXT,id TEXT,ref TEXT,minor INTEGER,state TEXT,created INTEGER,
        cancellation TEXT,UNIQUE(provider,ref));
      CREATE INDEX IF NOT EXISTS refund_payment ON refund_entries(provider,payment,state);
      CREATE TABLE IF NOT EXISTS revoked(provider TEXT, payment TEXT, PRIMARY KEY(provider,payment));
      CREATE TABLE IF NOT EXISTS receipts(provider TEXT,payment TEXT,id TEXT,confirmed INTEGER,PRIMARY KEY(provider,payment));
      CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY,created INTEGER);
      CREATE TABLE IF NOT EXISTS access(owner TEXT, id TEXT, PRIMARY KEY(owner,id));`);
    const one = (sql,...args) => db.prepare(sql).get(...args);
    const run = (sql,...args) => db.prepare(sql).run(...args);
    // An updated catalog may stop selling a plan while earlier members still renew.
    for (const {provider} of db.prepare('SELECT DISTINCT provider FROM members').all()) {
      if (providers.has(provider)) continue;
      const keys = provider==='stripe' ? ['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET'] :
        ['PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET','PAYPAL_WEBHOOK_ID'];
      if (keys.some(key=>!env[key]?.trim()) || (provider==='stripe' &&
          !env.STRIPE_SECRET_KEY.startsWith(live?'sk_live_':'sk_test_'))) {
        console.error('Existing memberships require their original credentials and webhook:',provider);
      } else providers.add(provider);
    }
    // Snapshot each version once. Reusing a product name cannot change an earlier purchase.
    const products = new Map();
    for (const item of site.products) {
      const spec = JSON.stringify(item), version = digest(spec);
      run('INSERT OR IGNORE INTO products VALUES (?,?)',version,spec);
      products.set(item.key,{...item,version});
    }
    const order = id => one(`SELECT o.*,m.sub,m.until_at,m.state,m.checked,h.created AS held,r.payment AS revoked FROM orders o
      LEFT JOIN holds h ON h.id=o.id
      LEFT JOIN members m ON m.id=o.id LEFT JOIN revoked r
      ON o.provider=r.provider AND o.payment=r.payment WHERE o.id=?`,id);
    const refunded=(provider,payment)=>one(`SELECT coalesce(sum(minor),0) AS total FROM refund_entries
      WHERE provider=? AND payment=? AND state='complete'`,provider,payment).total;
    const pendingRefund=(provider,payment)=>one(`SELECT 1 FROM refund_entries
      WHERE provider=? AND payment=? AND state IN ('sending','pending','unknown')`,provider,payment);
    const product = o => JSON.parse(one('SELECT spec FROM products WHERE version=?',o.version).spec);
    const decimal = p => (p.minor/100).toFixed(2);
    const price = p => p.currency+' '+decimal(p);
    const accent = /^#[a-f0-9]{6}$/i.test(site.color) ? site.color : '#165d50';
    const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };
    const requireMatch = ok => { if (!ok) fail(409,'Payment details do not match. Contact the seller with your order number.'); };
    const providerError = () => fail(503,'Payment provider temporarily unavailable. Please check My purchases before retrying.');
    async function api(url,headers,body) {
      const r = await fetch(url,{method:body ? 'POST' : 'GET',headers,body,redirect:'error',signal:AbortSignal.timeout(12000)});
      if (!r.ok) { console.error('Provider response',new URL(url).hostname,r.status); providerError(); }
      return r.status===204 ? null : r.json();
    }
    function stripe(path,params,key) {
      const headers = {Authorization:'Bearer '+env.STRIPE_SECRET_KEY};
      // Pin the invoice shape used to check recurring PaymentIntents.
      if (path.startsWith('subscriptions/')) headers['Stripe-Version']='2024-06-20';
      if (key) headers['Idempotency-Key'] = key;
      return api('https://api.stripe.com/v1/'+path,headers,params && new URLSearchParams(params));
    }
    let authorization,expires = 0;
    async function paypal(path,body,key) {
      if (Date.now() >= expires) {
        const auth = Buffer.from(env.PAYPAL_CLIENT_ID+':'+env.PAYPAL_CLIENT_SECRET).toString('base64');
        const result = await api(pp+'/v1/oauth2/token',{Authorization:'Basic '+auth},new URLSearchParams({grant_type:'client_credentials'}));
        if (!result.access_token) providerError();
        authorization = 'Bearer '+result.access_token;
        expires = Date.now()+Math.max(0,result.expires_in-60)*1000;
      }
      const headers = {Authorization:authorization,'Content-Type':'application/json'};
      if (key) headers['PayPal-Request-Id'] = key;
      if (path.endsWith('/refund')) headers.Prefer='return=representation';
      return api(pp+path,headers,typeof body === 'string' ? body : JSON.stringify(body));
    }

    async function checkout(id,p) {
      const receipt = base.origin+store+'order/'+id;
      const cancel = base.origin+store+'purchases';
      if (p.provider === 'stripe') {
        const session = await stripe('checkout/sessions',{
          mode:p.interval?'subscription':'payment',client_reference_id:id,'metadata[order]':id,'adaptive_pricing[enabled]':'false',
          ...(p.interval ? {'line_items[0][price_data][recurring][interval]':p.interval,'subscription_data[metadata][order]':id} : {}),
          'line_items[0][price_data][currency]':p.currency.toLowerCase(),
          'line_items[0][price_data][unit_amount]':p.minor,'line_items[0][price_data][product_data][name]':p.title,
          'line_items[0][quantity]':1,success_url:receipt,cancel_url:cancel
        },id);
        if (!session.id || !session.url || session.livemode !== live) providerError();
        return {id:session.id,url:session.url};
      }
      if (p.interval) return subscribePayPal(id,p,receipt,cancel);
      const result = await paypal('/v2/checkout/orders',{
        intent:'CAPTURE',purchase_units:[{reference_id:id,custom_id:id,description:p.title,
          amount:{currency_code:p.currency,value:decimal(p)}}],
        payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',
          return_url:receipt,cancel_url:cancel}}}
      },id);
      const link = result.links?.find(l => ['payer-action','approve'].includes(l.rel));
      if (!result.id || !link) providerError();
      return {id:result.id,url:link.href};
    }

    async function stripePayment(o,p) {
      const s = await stripe('checkout/sessions/'+encodeURIComponent(o.remote)+'?expand[]=payment_intent.latest_charge');
      requireMatch(s.id === o.remote && s.client_reference_id === o.id && s.metadata?.order === o.id &&
        s.livemode === live && s.mode === 'payment' && s.currency === p.currency.toLowerCase() && s.amount_total === p.minor);
      if (s.status !== 'complete' || s.payment_status !== 'paid') return;
      const pi = s.payment_intent, charge = pi?.latest_charge;
      requireMatch(pi?.id && pi.status === 'succeeded' && pi.currency === s.currency && pi.amount_received === p.minor &&
        charge?.paid === true && charge.captured === true && charge.amount_refunded === refunded(o.provider,pi.id) && charge.amount_refunded<p.minor && charge.disputed === false);
      return {payment:pi.id,email:s.customer_details?.email};
    }
    async function paypalPayment(o,p) {
      const path = '/v2/checkout/orders/'+encodeURIComponent(o.remote);
      const matches = amount => amount?.currency_code === p.currency && amount.value === decimal(p);
      function check(result) {
        const unit = result.purchase_units?.[0];
        requireMatch(result.id === o.remote && result.intent === 'CAPTURE' && result.purchase_units?.length === 1 &&
          unit?.custom_id === o.id && unit.reference_id === o.id && unit.payee?.merchant_id === env.PAYPAL_MERCHANT_ID && matches(unit.amount));
        return unit;
      }
      let result = await paypal(path);
      let unit = check(result);
      if (result.status === 'APPROVED' && !o.paid) {
        await paypal(path+'/capture',{},'cap-'+o.id);
        result = await paypal(path);
        unit = check(result);
      }
      if (result.status !== 'COMPLETED') return;
      const captures = unit.payments?.captures || [];
      if (captures.length !== 1) return;
      const capture = captures[0];
      const returned=refunded(o.provider,capture.id);
      if (capture.status!=='COMPLETED' && !(capture.status==='PARTIALLY_REFUNDED' && returned>0 && returned<p.minor)) return;
      requireMatch(capture.id && matches(capture.amount) && (returned || !unit.payments?.refunds?.length));
      return {payment:capture.id,email:result.payer?.email_address || result.payment_source?.paypal?.email_address};
    }

    // Private assets live on a separate volume. Do not open arbitrary paths or buffer files.
    function openAsset(name) {
      if (!env.DOWNLOAD_DIR || !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,119}$/u.test(name)) fail(503,'Download unavailable.');
      const fd = openSync(join(env.DOWNLOAD_DIR,name),constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || !stat.size) fail(503,'Download unavailable.');
        return {fd,size:stat.size,mtime:stat.mtimeMs};
      } catch (e) { closeSync(fd); throw e; }
    }
    for (const item of site.products) if (item.asset) closeSync(openAsset(item.asset).fd);
    function sendAsset(req,res,name) {
      const {fd,size,mtime} = openAsset(name);
      let start=0,end=size-1;
      const tag='"'+digest(name+':'+size+':'+mtime)+'"';
      res.setHeader('ETag',tag);
      res.setHeader('Accept-Ranges','bytes');
      const range=req.headers.range;
      if (range && (!req.headers['if-range'] || req.headers['if-range']===tag)) {
        const m=/^bytes=(\d*)-(\d*)$/.exec(range);
        if (m?.[1]) { start=Number(m[1]); if (m[2]) end=Math.min(end,Number(m[2])); }
        else if (m?.[2]) start=Math.max(0,size-Number(m[2]));
        else start=size;
        if (start>end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
          closeSync(fd);
          res.writeHead(416,{'Content-Range':'bytes */'+size});
          return res.end();
        }
        res.statusCode=206;
        res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
      }
      res.setHeader('Content-Length',end-start+1);
      if (req.method==='HEAD') { closeSync(fd); return res.end(); }
      const stream=createReadStream(null,{fd,start,end});
      stream.on('error',()=>res.destroy());
      res.on('close',()=>stream.destroy());
      stream.pipe(res);
    }

    // Commit a delivery job with the entitlement. Resend deduplicates retries for 24 hours.
    function enqueue(o,p,result) {
      if (!p.emailDelivery) return;
      const to=live ? result.email : env.MAIL_TEST_TO;
      const job=digest(base.href+env.PAYMENT_MODE+o.provider+result.payment);
      run('INSERT OR IGNORE INTO mail(job,id,payment,recipient,created,due) VALUES (?,?,?,?,?,?)',
        job,o.id,result.payment,address(to) ? to : null,Date.now(),Date.now());
    }
    let mailing=false;
    async function deliver() {
      if (mailing || !emailOn) return;
      mailing=true;
      try {
        const row=one('SELECT * FROM mail WHERE sent IS NULL AND due<=? ORDER BY due LIMIT 1',Date.now());
        if (!row) return;
        const o=order(row.id);
        if (!o || o.held || o.revoked || o.payment!==row.payment || (o.until_at && o.until_at<=Date.now()) ||
            !row.recipient || Date.now()-row.created>=23*3600000) {
          run('UPDATE mail SET due=NULL WHERE job=?',row.job);
          console.error('Mail stopped, review order',row.id);
          return;
        }
        const p=product(o);
        const body=JSON.stringify({from:env.MAIL_FROM,to:[row.recipient],
          subject:(live?'':'[Sandbox] ')+'Your purchase: '+p.title.replace(/[\r\n]/g,' '),
          text:[p.title,price(p)+(p.interval?' / '+p.interval:''),
            o.until_at?'Access paid through '+new Date(o.until_at).toISOString():'',
            'Open My purchases to view your order and download your purchase:',base.origin+store+'purchases',
            'On another device, enter this private recovery code:',o.recovery,
            'Keep this code private. Anyone with it can access this purchase.',
            p.interval?'To stop automatic renewal, open this order and cancel renewal.':'','Order '+o.id].join('\n')});
        try {
          const result=await api('https://api.resend.com/emails',{Authorization:'Bearer '+env.RESEND_API_KEY,
            'Content-Type':'application/json','Idempotency-Key':row.job},body);
          if (!result.id) throw new Error('Missing email id');
          run('UPDATE mail SET sent=?,recipient=NULL WHERE job=?',Date.now(),row.job);
        } catch {
          run('UPDATE mail SET attempts=attempts+1,due=? WHERE job=?',Date.now()+Math.min(3600000,30000*2**row.attempts),row.job);
          console.error('Mail queued for retry',row.id);
        }
      } catch (e) { console.error('Mail queue',e.name); }
      finally { mailing=false; }
    }

    // PayPal bills a preconfigured plan. Validate the actual terms before requesting approval.
    const ppAmount = (a,p) => a?.currency_code===p.currency && Number(a.value)===p.minor/100;
    async function subscribePayPal(id,p,receipt,cancel) {
      const plan=await paypal('/v1/billing/plans/'+p.plan);
      const cycle=plan.billing_cycles?.[0];
      requireMatch(plan.id===p.plan && plan.status==='ACTIVE' && plan.billing_cycles?.length===1 &&
        cycle.tenure_type==='REGULAR' && cycle.total_cycles===0 && cycle.frequency.interval_count===1 &&
        cycle.frequency.interval_unit===p.interval.toUpperCase() && ppAmount(cycle.pricing_scheme?.fixed_price,p) &&
        !Number(plan.taxes?.percentage) && !Number(plan.payment_preferences?.setup_fee?.value) &&
        !plan.quantity_supported);
      const s=await paypal('/v1/billing/subscriptions',{plan_id:p.plan,custom_id:id,application_context:{
        shipping_preference:'NO_SHIPPING',user_action:'SUBSCRIBE_NOW',return_url:receipt,cancel_url:cancel}},id);
      const link=s.links?.find(l=>l.rel==='approve');
      if (!s.id || !link) providerError();
      return {id:s.id,url:link.href};
    }

    async function stripeMember(o,p) {
      let sub=o.sub,email;
      if (!sub) {
        const session=await stripe('checkout/sessions/'+encodeURIComponent(o.remote));
        requireMatch(session.id===o.remote && session.mode==='subscription' && session.livemode===live &&
          session.metadata?.order===o.id && session.client_reference_id===o.id);
        if (session.status!=='complete' || !session.subscription) return;
        requireMatch(session.currency===p.currency.toLowerCase() && session.amount_total===p.minor);
        sub=session.subscription;
        email=session.customer_details?.email;
      }
      const s=await stripe('subscriptions/'+encodeURIComponent(sub)+'?expand[]=latest_invoice.payment_intent.latest_charge');
      const line=s.items?.data?.[0], item=line?.price;
      requireMatch(s.id===sub && s.livemode===live && s.metadata?.order===o.id && s.items.data.length===1 &&
        line.quantity===1 && item?.unit_amount===p.minor && item.currency===p.currency.toLowerCase() &&
        item.recurring?.interval===p.interval && item.recurring.interval_count===1);
      const state=s.cancel_at_period_end ? 'ending' : s.status;
      const result={sub,state};
      const inv=s.latest_invoice;
      if (inv?.status!=='paid' || !['active','canceled'].includes(s.status)) return result;
      const pi=inv.payment_intent, charge=pi?.latest_charge;
      const returned=pi?.id ? refunded(o.provider,pi.id) : 0;
      if (charge?.disputed || charge?.amount_refunded>=p.minor) return {...result,revoke:pi.id};
      if (charge?.amount_refunded>returned) {
        if (pendingRefund(o.provider,pi.id)) return result;
        return {...result,revoke:pi.id};
      }
      const part=inv.lines?.data?.[0];
      requireMatch(inv.subscription===sub && !inv.paid_out_of_band && inv.amount_paid===p.minor &&
        inv.currency===item.currency && inv.lines?.data?.length===1 && part?.type==='subscription' &&
        part.period?.end>part.period?.start && pi?.id && pi.status==='succeeded' &&
        pi.amount_received===p.minor && pi.currency===item.currency && charge?.captured && charge.paid &&
        charge.amount_refunded===returned && charge.disputed===false);
      return {...result,payment:pi.id,until:part.period.end*1000,email:inv.customer_email || email};
    }
    async function paypalMember(o,p) {
      const path='/v1/billing/subscriptions/'+encodeURIComponent(o.remote);
      const s=await paypal(path);
      requireMatch(s.id===o.remote && s.custom_id===o.id && s.plan_id===p.plan && !s.plan_overridden &&
        (!s.quantity || Number(s.quantity)===1));
      const result={sub:s.id,state:s.status==='CANCELLED' ? 'canceled' : s.status.toLowerCase()};
      const info=s.billing_info, last=info?.last_payment;
      if (!last || !['ACTIVE','CANCELLED','SUSPENDED','EXPIRED'].includes(s.status)) return result;
      requireMatch(ppAmount(last.amount,p));
      const paid=Date.parse(last.time);
      const query=new URLSearchParams({start_time:new Date(paid-86400000).toISOString(),end_time:new Date(Math.min(Date.now(),paid+86400000)).toISOString()});
      const list=await paypal(path+'/transactions?'+query);
      const tx=list.transactions?.find(t=>Math.abs(Date.parse(t.time)-paid)<300000 && ppAmount(t.amount_with_breakdown?.gross_amount,p));
      if (!tx?.id) return result;
      const partial=tx.status==='PARTIALLY_REFUNDED' && refunded(o.provider,tx.id)>0;
      if (!partial && tx.status==='PARTIALLY_REFUNDED' && pendingRefund(o.provider,tx.id)) return result;
      if (!partial && ['REFUNDED','PARTIALLY_REFUNDED'].includes(tx.status)) return {...result,revoke:tx.id};
      if (tx.status!=='COMPLETED' && !partial) return result;
      // Never extend access from a future billing date without another settled transaction.
      const next=Date.parse(info.next_billing_time);
      const end=new Date(paid);
      const day=end.getUTCDate();
      end.setUTCDate(1);
      end.setUTCMonth(end.getUTCMonth()+(p.interval==='year'?12:1));
      end.setUTCDate(Math.min(day,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()));
      const until=next>paid && next<=end.getTime()+3*86400000 ? next : end.getTime();
      return {...result,payment:tx.id,until,email:s.subscriber?.email_address || tx.payer_email};
    }

    function record(o,p,result) {
      db.exec('BEGIN IMMEDIATE');
      try {
        if (result.revoke) run('INSERT OR IGNORE INTO revoked VALUES (?,?)',o.provider,result.revoke);
        if (result.sub) run(`INSERT INTO members(id,provider,sub,state,checked) VALUES (?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET state=excluded.state,checked=excluded.checked`,
          o.id,o.provider,result.sub,result.state,Date.now());
        if (result.payment && (!p.interval || (Number.isSafeInteger(result.until) && result.until>(o.until_at||0) &&
            !one('SELECT 1 FROM periods WHERE provider=? AND payment=?',o.provider,result.payment)))) {
          if (p.interval) {
            run('INSERT INTO periods(provider,payment,id,until_at) VALUES (?,?,?,?)',o.provider,result.payment,o.id,result.until);
            run('UPDATE members SET until_at=? WHERE id=?',result.until,o.id);
          }
          run('UPDATE orders SET payment=?,paid=coalesce(paid,?),recovery=coalesce(recovery,?) WHERE id=?',
            result.payment,Date.now(),token(),o.id);
          run('INSERT OR IGNORE INTO receipts VALUES (?,?,?,?)',o.provider,result.payment,o.id,Date.now());
          enqueue(o,p,result);
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      void deliver();
    }
    async function stopRenewal(o) {
      if (!o.sub || ['canceled','expired','ending'].includes(o.state)) return;
      if (o.provider==='stripe') {
        const updated=await stripe('subscriptions/'+encodeURIComponent(o.sub),{cancel_at_period_end:'true'},'stop-'+o.id);
        requireMatch(updated.id===o.sub && updated.cancel_at_period_end);
      } else {
        await paypal('/v1/billing/subscriptions/'+encodeURIComponent(o.sub)+'/cancel',{reason:'Customer stopped automatic renewal'},'end-'+o.id);
      }
      run('UPDATE members SET state=? WHERE id=?',o.provider==='stripe'?'ending':'canceled',o.id);
    }

    // Redirects and webhook deliveries can race. Only one transition creates the entitlement.
    const running = new Map();
    async function verify(o) {
      if (!o || !o.remote || !providers.has(o.provider) || (o.paid && !o.sub)) return;
      if (running.has(o.id)) return running.get(o.id);
      const task = (async () => {
        const p = product(o);
        const result=await paymentDetails(o,p);
        if (result) record(o,p,result);
      })();
      running.set(o.id,task);
      try { await task; } finally { running.delete(o.id); }
    }

    function stripeEvent(raw,headers) {
      const fields = (headers['stripe-signature'] || '').split(',').map(part => part.trim());
      const t = fields.find(part => part.startsWith('t='))?.slice(2);
      if (!/^\d+$/.test(t) || Math.abs(Date.now()/1000-Number(t)) > 300) fail(400,'Invalid timestamp');
      const expected = createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(t+'.').update(raw).digest();
      if (!fields.some(v => /^v1=[a-f0-9]{64}$/i.test(v) && timingSafeEqual(expected,Buffer.from(v.slice(3),'hex'))))
        fail(400,'Invalid signature');
      const event = JSON.parse(raw);
      if (event.livemode !== live) fail(400,'Wrong mode');
      return event;
    }
    async function paypalEvent(raw,h) {
      const auth = {webhook_id:env.PAYPAL_WEBHOOK_ID,auth_algo:h['paypal-auth-algo'],cert_url:h['paypal-cert-url'],
        transmission_id:h['paypal-transmission-id'],transmission_sig:h['paypal-transmission-sig'],transmission_time:h['paypal-transmission-time']};
      if (Object.values(auth).some(v => !v)) fail(400,'Missing signature');
      const event = JSON.parse(raw);
      const body = JSON.stringify(auth).slice(0,-1)+',"webhook_event":'+raw.toString('utf8')+'}';
      const checked = await paypal('/v1/notifications/verify-webhook-signature',body);
      if (checked.verification_status !== 'SUCCESS') fail(400,'Invalid signature');
      return event;
    }
    async function webhook(provider,raw,h) {
      if (!providers.has(provider)) fail(404,'Disabled');
      const revoke = payment => {
        if (!payment) fail(409,'Missing payment reference');
        run('INSERT OR IGNORE INTO revoked VALUES (?,?)',provider,payment);
      };
      // Replayed notifications still refer to the original ledger when admin modules are turned off.
      const knownRefund=(payment,data)=>payment && data.id && (one(`SELECT 1 FROM refund_entries
        WHERE provider=? AND payment=? AND ref=? AND state='complete'`,provider,payment,data.id) ||
        admin?.ops?.refundEvent(provider,payment,data));
      let remote, subscription, ref, settled, retryPending = false;
      if (provider === 'stripe') {
        const e = stripeEvent(raw,h), data = e.data.object;
        if (['refund.created','refund.updated','refund.failed'].includes(e.type)) {
          if (await knownRefund(data.payment_intent,data)) return;
          if (data.status==='succeeded' && data.payment_intent) revoke(data.payment_intent);
          return;
        }
        if (e.type==='charge.refunded' && data.refunded===false && data.amount_refunded>0 &&
          (refunded(provider,data.payment_intent)>=data.amount_refunded || pendingRefund(provider,data.payment_intent))) return;
        if (['charge.refunded','charge.dispute.created'].includes(e.type)) return revoke(data.payment_intent);
        if (['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(e.type)) remote = data.id;
        if (['invoice.paid','invoice.payment_failed','invoice.payment_succeeded'].includes(e.type)) {
          const details=data.parent?.subscription_details || data.subscription_details;
          subscription=data.subscription || details?.subscription;
          ref=details?.metadata?.order;
          if (e.type!=='invoice.payment_failed') settled=data.payment_intent || true;
        }
        if (['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(e.type)) {
          subscription=data.id;
          ref=data.metadata?.order;
        }
        retryPending = e.type === 'checkout.session.async_payment_succeeded' || data.payment_status === 'paid';
      } else {
        const e = await paypalEvent(raw,h), data = e.resource;
        const related = data.supplementary_data?.related_ids;
        const parent = data.links?.find(l => l.rel === 'up')?.href;
        if (['PAYMENT.SALE.REFUNDED','PAYMENT.SALE.REVERSED'].includes(e.event_type)) {
          const payment=data.sale_id || parent?.match(/\/sale\/([A-Za-z0-9]+)/)?.[1] || data.id;
          if (e.event_type==='PAYMENT.SALE.REFUNDED' && await knownRefund(payment,data)) return;
          return revoke(payment);
        }
        if (e.event_type.startsWith('BILLING.SUBSCRIPTION.')) remote=data.id;
        if (e.event_type==='PAYMENT.SALE.COMPLETED') {
          remote=data.billing_agreement_id;
          settled=data.id;
          if (!remote) return;
        }
        if (e.event_type === 'PAYMENT.CAPTURE.REVERSED') return revoke(related?.capture_id || data.id);
        if (e.event_type === 'PAYMENT.CAPTURE.REFUNDED') {
          const payment=related?.capture_id || parent?.match(/\/captures\/([A-Za-z0-9]+)/)?.[1];
          if (await knownRefund(payment,data)) return;
          return revoke(payment);
        }
        if (e.event_type === 'CUSTOMER.DISPUTE.CREATED') {
          for (const tx of data.disputed_transactions || []) revoke(tx.seller_transaction_id);
          return;
        }
        if (e.event_type === 'CHECKOUT.ORDER.APPROVED') remote = data.id;
        if (e.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
          remote = related?.order_id || parent?.match(/\/orders\/([A-Za-z0-9]+)/)?.[1];
          if (!remote && data.custom_id) remote = order(data.custom_id)?.remote;
          if (!remote) fail(409,'Missing order reference');
        }
        retryPending = e.event_type.startsWith('CHECKOUT.') || e.event_type==='PAYMENT.CAPTURE.COMPLETED';
      }
      if (remote || subscription) {
        const id=remote ? one('SELECT id FROM orders WHERE provider=? AND remote=?',provider,remote)?.id :
          one('SELECT id FROM members WHERE provider=? AND sub=?',provider,subscription)?.id || ref;
        const local = id && order(id);
        if (!local || local.provider!==provider || (subscription && local.sub && local.sub!==subscription)) return;
        if (!local.remote) providerError();
        if (running.has(id) && (subscription || settled || local.sub)) await running.get(id);
        await verify(order(id));
        // A redirect may already be checking an older, pending provider state.
        const updated=order(id);
        if ((retryPending || settled) && !updated.paid) providerError();
        if (typeof settled==='string' && !one('SELECT 1 FROM periods WHERE provider=? AND payment=? AND id=?',provider,settled,id)
            && updated.until_at<=Date.now()) providerError();
      }
    }

    // Reconcile existing memberships after downtime, even when the buyer never returns.
    let syncing=false;
    async function reconcile() {
      if (syncing) return;
      syncing=true;
      try {
        const row=one(`SELECT id FROM members WHERE checked<? AND state NOT IN ('expired','canceled','incomplete_expired')
          ORDER BY checked LIMIT 1`,Date.now()-3600000);
        if (!row) return;
        run('UPDATE members SET checked=? WHERE id=?',Date.now(),row.id);
        await verify(order(row.id));
      } catch (e) { console.error('Membership check failed',e.name); }
      finally { syncing=false; }
    }

    async function readBody(req) {
      const parts = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > 1048576) fail(413,'Body too large');
        parts.push(part);
      }
      return Buffer.concat(parts);
    }
    function html(res,title,body,refresh=false) {
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>${esc(title)}</title>${refresh ? '<meta http-equiv="refresh" content="6">' : ''}
        <style>*{box-sizing:border-box}body{margin:0;background:#f5f7fa;color:#202d38;font:16px/1.6 system-ui;overflow-wrap:anywhere}
        main{margin:7vh auto;width:min(94%,640px);padding:clamp(18px,5vw,40px);background:white;border-radius:18px;border:1px solid #dde4e8}
        main{border-top:5px solid ${accent}}nav{display:flex;gap:18px;flex-wrap:wrap;justify-content:space-between}h1{font-size:1.85rem;line-height:1.2}a{color:#135649}
        article{padding:18px 0;border-top:1px solid #ddd}button,.button{font:inherit;display:inline-block;color:white;background:#165d50;padding:12px 20px;border-radius:10px;text-decoration:none;cursor:pointer;border:0}
        input{width:100%;font:inherit;padding:12px;margin:8px 0}pre{white-space:pre-wrap;font:inherit}small{color:#586572}code{user-select:all;display:block;padding:12px;border-radius:8px;background:#f1f5f5}</style></head>
        <body><main><nav><a href="${esc(root)}">← ${esc(site.brand || 'Back to site')}</a>${site.admin?.accounts ? '<a href="'+esc(store)+'account">My account</a>' : ''}<a href="${esc(store)}purchases">My purchases</a></nav>
        ${live ? '' : '<p><strong>Sandbox · Test payments only</strong></p>'}<h1>${esc(title)}</h1>${body}</main></body></html>`);
    }
    function redirect(res,url) {
      res.writeHead(303,{Location:url});
      res.end();
    }
    const limits = new Map();
    function limit(key,max) {
      if (limits.size > 10000) limits.clear();
      let item = limits.get(key);
      if (!item || item.until < Date.now()) limits.set(key,item={until:Date.now()+60000,count:0});
      if (++item.count > max) fail(429,'Please wait a minute before trying again.');
    }
    function download(req,res,p) {
      const name=p.asset || p.file?.name || p.key+'.txt';
      res.setHeader('Content-Type','application/octet-stream');
      res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/'/g,'%27'));
      if (p.asset) return sendAsset(req,res,p.asset);
      return res.end(p.file ? Buffer.from(p.file.data,'base64') : p.text);
    }
    function paymentDetails(o,p) {
      const fn=p.interval ? (o.provider==='stripe'?stripeMember:paypalMember) :
        (o.provider==='stripe'?stripePayment:paypalPayment);
      return fn(o,p);
    }
    const publicFiles = new Map();
    const admin=site.admin ? await (await import('./admin.mjs')).default({
      site,base,root,store,env,db,one,run,order,product,products,price,decimal,verify,
      live,token,digest,esc,fail,html,redirect,limit,readBody,
      stripe,paypal,paymentDetails,download,deliver,address,api,stopRenewal,refunded
    }) : null;
    if (emailOn) { setInterval(deliver,3000).unref(); void deliver(); }
    if (site.products.some(p=>p.interval) || one('SELECT 1 FROM members LIMIT 1')) {
      setInterval(reconcile,10000).unref();
      void reconcile();
    }
    for (const file of site.files) {
      const name = root+file;
      publicFiles.set(name,file);
      if (file.endsWith('index.html')) publicFiles.set(name.slice(0,-10),file);
    }
    async function handle(req,res) {
      const path = new URL(req.url,base).pathname;
      const post = req.method === 'POST';
      const read = req.method === 'GET' || req.method === 'HEAD';
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Referrer-Policy','same-origin');
      if (read && publicFiles.has(path)) {
        const file = publicFiles.get(path);
        const mime = file.endsWith('.html') ? 'text/html' : file.endsWith('.xml') ? 'application/xml' : 'text/plain';
        res.setHeader('Content-Type',mime+'; charset=utf-8');
        const content=readFileSync(join('public',file));
        return res.end(admin && mime==='text/html' ? admin.render(content.toString(),file) : content);
      }
      if (read && publicFiles.has(path+'/')) return redirect(res,path+'/');
      if (!path.startsWith(store)) fail(404,'Page not found');
      const route = path.slice(store.length);
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://checkout.stripe.com https://*.paypal.com; frame-ancestors 'none'; base-uri 'none'");
      res.setHeader('X-Robots-Tag','noindex, nofollow');
      if (post && route==='portfolio/sync' && admin?.fleet) {
        limit('portfolio:'+req.socket.remoteAddress,120);
        return admin.fleet.receive(req,res);
      }
      if (post && ['hooks/stripe','hooks/paypal'].includes(route)) {
        await webhook(route.split('/')[1],await readBody(req),req.headers);
        res.writeHead(204);
        return res.end();
      }
      if (post && req.headers.origin !== base.origin) fail(403,'Open the original site to continue.');
      if (route==='visit' && post && site.admin?.conversion) {
        limit('visits:'+req.socket.remoteAddress,600);
        return admin.analytics.visit(req,res);
      }
      const resume=read && (route.startsWith('download/') || route.startsWith('benefit-download/')) && req.headers.range &&
        ['same-origin','none'].includes(req.headers['sec-fetch-site']);
      if (!resume && req.headers['sec-fetch-mode'] && req.headers['sec-fetch-mode'] !== 'navigate') fail(403,'Open in a browser.');
      const cookie = (req.headers.cookie || '').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.split('=')[1];
      const browser = /^[a-f0-9]{64}$/.test(cookie) ? cookie : token();
      if (post && cookie !== browser) fail(403,'Enable cookies to access purchases.');
      let owner = digest(browser);
      const issue = value => res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000');
      issue(browser);
      if (admin) {
        owner=await admin.visit({req,res,route,post,read,guest:owner,issue});
        if (res.writableEnded) return;
      }
      if (route === 'restore' && post) {
        limit(owner,15);
        const code = new URLSearchParams((await readBody(req)).toString()).get('code')?.trim();
        const found = code && one('SELECT id FROM orders WHERE recovery=? AND paid IS NOT NULL',code);
        if (!found) fail(404,'Check your recovery code.');
        run('INSERT OR IGNORE INTO access VALUES (?,?)',owner,found.id);
        return redirect(res,store+'order/'+found.id);
      }
      if (route === 'purchases' && read) {
        const rows = db.prepare(`SELECT o.id,o.paid,m.until_at,coalesce(r.payment,h.created) AS revoked,json_extract(p.spec,'$.title') AS title
          FROM orders o JOIN products p ON p.version=o.version LEFT JOIN members m ON m.id=o.id LEFT JOIN revoked r
          ON r.provider=o.provider AND r.payment=o.payment
          LEFT JOIN holds h ON h.id=o.id
          WHERE (o.owner=? OR o.id IN (SELECT id FROM access WHERE owner=?)) AND o.remote IS NOT NULL
          ORDER BY o.created DESC LIMIT 100`).all(owner,owner);
        const links = rows.map(o => '<article><a href="'+store+'order/'+o.id+'">'+esc(o.title)+'</a> · '+
          (o.revoked ? 'Access paused' : o.until_at && o.until_at<=Date.now() ? 'Check membership' : o.paid ? 'Open purchase' : 'Check payment')+'</article>').join('');
        return html(res,'My purchases',(links || '<p>No purchases in this browser yet.</p>')+
          '<form method="post" action="'+store+'restore"><label>Recovery code<input name="code" required autocomplete="off" maxlength="64"></label><button>Restore purchase</button></form>');
      }
      if (route.startsWith('product/') && (read || post)) {
        let p = products.get(route.slice(8));
        if (!p || admin?.hidden(p.key)) fail(404,'Product unavailable.');
        const provider = p.provider === 'stripe' ? 'Stripe' : 'PayPal';
        if (post) limit(owner,12);
        const form=post ? new URLSearchParams((await readBody(req)).toString()) : null;
        const code=(form?.get('coupon')||'').trim().toUpperCase();
        const canApply=site.admin?.coupons && !p.interval;
        if (code && !canApply) fail(409,'Coupons are unavailable.');
        if (code) p=admin.ops.discount(p,code);
        const quote=p.currency+p.minor+(p.interval || '')+(code?':'+code:'');
        if (read || (canApply && form?.get('action')==='apply')) return html(res,p.title,`<p>${esc(p.description)}</p><p><strong>${price(p)}</strong> · ${p.interval ? 'Every '+p.interval+' until canceled' : 'One-time payment'}</p>
          ${admin?.ops?.benefitLink(owner,p)||''}
          ${canApply ? '<form method="post"><label>Coupon code<input name="coupon" maxlength="32" value="'+esc(code)+'"></label><button name="action" value="apply">Apply coupon</button></form>' : ''}
          ${code ? '<p>Applied '+esc(code)+' · Saved '+p.currency+' '+((p.original-p.minor)/100).toFixed(2)+'</p>' : ''}
          ${p.emailDelivery ? '<p>Delivery instructions and a private recovery code will be sent to your payment email via Resend.</p>' : ''}
          <p>Return here in this browser to access your purchase. Keep cookies enabled. Save the recovery code after payment to use another device.</p>
          <form method="post"><input type="hidden" name="request" value="${token()}"><input type="hidden" name="quote" value="${quote}">
          ${code?'<input type="hidden" name="coupon" value="'+esc(code)+'">':''}
          ${p.interval ? '<p><label><input style="width:auto" type="checkbox" name="renew" value="yes" required> I agree to automatic renewal at '+price(p)+' per '+p.interval+'. Cancel in My purchases before the next charge. Access continues until the paid period ends.</label></p>' : ''}
          <button>${p.interval ? 'Subscribe' : 'Pay'} with ${provider}</button></form>`);
        if (form.get('quote') !== quote || (p.interval && form.get('renew')!=='yes')) fail(409,'Review the price and renewal terms on the product page.');
        const nonce = form.get('request');
        if (!/^[a-f0-9]{64}$/.test(nonce)) fail(400,'Reload the product page.');
        if (code) p=admin.ops.snapshotDiscount(p);
        const id = digest(owner+nonce+p.version).slice(0,32);
        const added = run('INSERT OR IGNORE INTO orders(id,owner,version,provider,created) VALUES (?,?,?,?,?)',id,owner,p.version,p.provider,Date.now());
        if (!added.changes) {
          if (!order(id).remote) fail(409,'Checkout not ready. Check My purchases, then reload the product page.');
          return redirect(res,store+'order/'+id);
        }
        if (site.admin?.conversion) admin.analytics.attribute(req,id);
        const remote = await checkout(id,p);
        if (new URL(remote.url).protocol !== 'https:') providerError();
        run('UPDATE orders SET remote=? WHERE id=?',remote.id,id);
        return redirect(res,remote.url);
      }
      const match = route.match(/^(order|download|cancel)\/([a-f0-9]{32})$/);
      if (!match || (match[1]==='cancel' ? !post : !read)) fail(404,'Page not found');
      const [,action,id] = match;
      let o = order(id);
      if (!o || (o.owner !== owner && !one('SELECT 1 FROM access WHERE owner=? AND id=?',owner,id)))
        fail(403,'Use the browser that started checkout or restore your purchase.');
      if (action==='cancel') {
        limit(owner,10);
        if (new URLSearchParams((await readBody(req)).toString()).get('confirm')!=='yes') fail(400,'Confirm cancellation first.');
        if (running.has(id)) await running.get(id);
        await stopRenewal(order(id));
        return redirect(res,store+'order/'+id);
      }
      if (o.remote && ((!o.paid && action==='order') || (o.sub && o.until_at<=Date.now() && o.state!=='canceled' && Date.now()-o.checked>5000))) {
        limit(id,15);
        try { await verify(o); } catch (e) { if (!o.sub) throw e; }
        o = order(id);
      }
      const management=!o.sub ? '' : `<p>Membership · ${esc(o.state)}${o.until_at ? ' · Paid through '+new Date(o.until_at).toUTCString() : ''}</p>`+
        (['ending','canceled','expired','incomplete_expired'].includes(o.state) ? '<p>Automatic renewal is off.</p>' :
        `<details><summary>Cancel automatic renewal</summary><p>Future charges will stop. You keep access for the paid period.</p>
        <form method="post" action="${store}cancel/${id}"><button name="confirm" value="yes">Confirm cancellation</button></form></details>`);
      if (o.held || o.revoked || (o.paid && o.sub && !(o.until_at>Date.now()))) {
        res.statusCode=403;
        return html(res,o.held ? 'Access paused. Contact the seller.' : o.revoked ? 'Access paused after a refund, reversal or dispute.' : 'Membership period ended',management);
      }
      if (!o.paid) {
        if (action === 'download') fail(403,'Payment required.');
        return html(res,'Payment not confirmed',`<p>Your content unlocks once the payment provider confirms payment. If you cancelled, you can return to the site.</p>
          <a href="${store}order/${id}">Check again</a><p>Order ${id}</p>${management}`,Date.now()-o.created < 180000);
      }
      const p = product(o);
      if (action === 'download') return download(req,res,p);
      return html(res,p.title,`<p>Payment confirmed · ${price(p)}</p>
        ${management}
        <article><pre>${esc(p.text)}</pre><a class="button" href="${store}download/${id}">Download ${esc(p.asset || p.file?.name || 'text')}</a></article>
        <p>Save this private recovery code to restore access on another device. Anyone with it can open this purchase.</p>
        <code>${o.recovery}</code><p><small>Order ${id}</small></p>`);
    }
    const server = createServer((req,res) => handle(req,res).catch(error => {
      if (res.headersSent) return res.end();
      res.statusCode = error.status || 500;
      if (!error.status) console.error('Request failed',error.name);
      const message = error.status ? error.message : 'Service unavailable. Check My purchases before retrying.';
      html(res,'Unable to continue','<p>'+esc(message)+'</p>');
    }));
    server.listen(Number(env.PORT ?? 3000),env.HOST || '0.0.0.0',() => console.log('Listening on '+server.address().port));
  };
})(typeof window !== 'undefined' ? window : globalThis);
