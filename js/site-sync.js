// Serialized into private service exports only. No report credentials in the generator.
(function(global) {
  global.QuestSiteSync=function incomeSync(ctx) {
    const {site,env,live,one,run,db,all,when,form,button,hiddenInput,fail,esc}=ctx;
    const day=86400000;
    const date=ms=>new Date(ms).toISOString().slice(0,10);
    const check=ok=>{ if (!ok) throw new Error('report'); };
    const sources=new Map(ctx.analytics?.sources);
    const busy=new Set();
    const account=env.ADSENSE_ACCOUNT, domain=env.ADSENSE_DOMAIN, publisher=env.AWIN_PUBLISHER_ID;
    if (site.admin.adsenseSync) sources.set('adsense',{
      title:'AdSense · 预估收入',scope:domain,kind:'ad',load:google,
      ready:/^pub-\d{16}$/.test(account) && !!domain && /^[a-z0-9.-]+$/i.test(domain) &&
        env.ADSENSE_CLIENT_ID && env.ADSENSE_CLIENT_SECRET && env.ADSENSE_REFRESH_TOKEN
    });
    if (site.admin.awinSync) sources.set('awin',{
      title:'Awin · 已批准佣金',scope:'发布商 '+(publisher||''),kind:'affiliate',load:awin,
      ready:/^\d+$/.test(publisher) && env.AWIN_TOKEN
    });
    db.exec(`CREATE TABLE IF NOT EXISTS sync_status(source TEXT PRIMARY KEY,attempt INTEGER,success INTEGER,message TEXT);`);
    async function request(url,options) {
      const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
      if (!res.ok) throw new Error([401,403].includes(res.status)?'auth':'network');
      return res.json();
    }
    function entry(id,dateString,currency,value,start,end) {
      const time=Date.parse(dateString+'T00:00:00Z');
      check(time>=start && time<=end && date(time)===dateString && /^[A-Z]{3}$/.test(currency) &&
        /^-?\d{1,10}(\.\d+)?$/.test(String(value)));
      // Round provider decimals to cents without floating point multiplication.
      const [units,fraction='']=String(value).replace(/^-/,'').split('.');
      const cents=Number(units)*100+Number((fraction+'00').slice(0,2))+(Number(fraction[2])>=5?1:0);
      return [String(id),currency,Number(value)<0?-cents:cents,time];
    }
    async function authorize(prefix) {
      const token=await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
        grant_type:'refresh_token',client_id:env[prefix+"_CLIENT_ID"],client_secret:env[prefix+"_CLIENT_SECRET"],
        refresh_token:env[prefix+"_REFRESH_TOKEN"]
      })});
      check(token.access_token);
      return {Authorization:'Bearer '+token.access_token};
    }
    async function google(start,end) {
      const headers=await authorize('ADSENSE');
      const query=new URLSearchParams({dateRange:'CUSTOM',dimensions:'DATE',metrics:'ESTIMATED_EARNINGS',
        filters:'OWNED_SITE_DOMAIN_NAME=='+domain,reportingTimeZone:'ACCOUNT_TIME_ZONE'});
      for (const [key,time] of [['startDate',start],['endDate',end]]) {
        date(time).split('-').forEach((v,i)=>query.set(key+'.'+['year','month','day'][i],String(Number(v))));
      }
      const report=await request('https://adsense.googleapis.com/v2/accounts/'+account+'/reports:generate?'+query,
        {headers});
      const stamp=d=>Date.UTC(d.year,d.month-1,d.day);
      const rows=report.rows??[], header=report.headers?.[1];
      check(Array.isArray(rows) && !report.warnings?.length && Number(report.totalMatchedRows??0)===rows.length &&
        stamp(report.startDate)===start && stamp(report.endDate)===end && report.headers[0].name==='DATE' &&
        header.name==='ESTIMATED_EARNINGS' && header.type==='METRIC_CURRENCY' && header.currencyCode);
      return rows.map(({cells})=>entry(cells[0].value,cells[0].value,header.currencyCode,cells[1].value,start,end));
    }
    async function awin(start,end) {
      const query=new URLSearchParams({dateType:'validation',status:'approved',timezone:'UTC',
        startDate:date(start)+'T00:00:00',endDate:date(end)+'T23:59:59'});
      const rows=await request('https://api.awin.com/publishers/'+publisher+'/transactions/?'+query,
        {headers:{Authorization:'Bearer '+env.AWIN_TOKEN}});
      check(Array.isArray(rows));
      return rows.map(r=>{
        check(/^\d+$/.test(r.id) && (typeof r.id==='string' || Number.isSafeInteger(r.id)) &&
          (!r.publisherId || String(r.publisherId)===publisher) && r.commissionStatus==='approved');
        return entry(r.id,r.validationDate.slice(0,10),r.commissionAmount.currency,r.commissionAmount.amount,start,end);
      });
    }
    const status=key=>one('SELECT * FROM sync_status WHERE source=?',key);
    const blocked=s=>!live && env.SYNC_IN_SANDBOX!=='true'?'沙盒已暂停读取真实报表':
      !s.ready?'请按部署说明配置服务器环境变量并重启':'';
    function state(key) {
      const s=sources.get(key);
      return {busy:busy.has(key),disabled:blocked(s)||(busy.has(key)?'正在同步，请稍后刷新':''),last:status(key)};
    }
    async function period(key,start,end,compact=true) {
      const s=sources.get(key);
      if (!s?.report || blocked(s)) throw new Error('Report unavailable');
      const headers={...await authorize('REPORT'),'Content-Type':'application/json'};
      const post=(url,body)=>request(url,{method:'POST',headers,body:JSON.stringify(body)});
      return s.report(post,date(start),date(end),compact);
    }
    async function update(key,manual=false) {
      const s=sources.get(key);
      if (!s) fail(404,'未开启该渠道。');
      if (busy.has(key) || blocked(s)) {
        if (manual) fail(409,'正在同步或尚未完成配置。');
        return;
      }
      const now=Date.now(), last=status(key);
      if (!manual && (last?.attempt>now-3600000 || last?.success>now-day)) return;
      busy.add(key);
      try {
        run(`INSERT INTO sync_status(source,attempt) VALUES (?,?) ON CONFLICT(source) DO UPDATE SET attempt=excluded.attempt`,key,now);
        const end=(Math.floor(now/day)-(s.lag||1))*day, start=end-((s.days||30)-1)*day;
        let rows,report;
        if (s.report) report=await period(key,start,end,false);
        else rows=await s.load(start,end);
        db.exec('BEGIN IMMEDIATE');
        try {
          if (s.report) {
            run('INSERT OR REPLACE INTO google_reports VALUES (?,?,?,?,?)',key,s.signature,start,end,JSON.stringify(report));
          } else {
            run('DELETE FROM synced_income WHERE source=? AND earned BETWEEN ? AND ?',key,start,end);
            const insert=db.prepare('INSERT INTO synced_income(source,kind,reference,currency,minor,earned) VALUES (?,?,?,?,?,?)');
            for (const row of rows) insert.run(key,s.kind,...row);
          }
          run('UPDATE sync_status SET success=?,message=? WHERE source=?',now,
            s.report?'同步成功':date(start)+' 至 '+date(end)+' · '+rows.length+' 条',key);
          db.exec('COMMIT');
        } catch(e) { db.exec('ROLLBACK'); throw e; }
      } catch(e) {
        const why=e.message==='auth'?'授权失败，请核对令牌与账号权限':'报表请求失败或数据不完整，请核对配置和平台状态';
        run('UPDATE sync_status SET message=? WHERE source=?',why+'，保留原记录。',key);
      } finally { busy.delete(key); }
    }
    function tick() {
      for (const key of sources.keys()) update(key).catch(()=>console.error('Income database unavailable',key));
    }
    setInterval(tick,15*60000).unref();
    tick();
    function panel(user) {
      return '<h2>自动同步</h2><p>每天更新截至昨日的 30 天数据。手工账单另计，请勿重复录入。</p><div class="tiles">'+
        [...sources].filter(([,s])=>s.kind).map(([key,s])=>{
          const last=status(key), disabled=blocked(s) || (busy.has(key)?'正在同步，请稍后刷新':'');
          const totals=all('SELECT currency,sum(minor) AS total FROM synced_income WHERE source=? GROUP BY currency',key);
          return `<article><strong>${s.title}</strong><small>${esc(s.ready?s.scope:'')}</small>
            <p>${esc(disabled || last?.message || '等待同步')}</p>
            ${totals.length?'累计 ':''}${totals.map(t=>t.currency+' '+(t.total/100).toFixed(2)).join(' · ')}
            <small>上次成功 ${last?.success?when(last.success)+' UTC':'暂无'}</small>
            ${disabled?'':form(user,'admin/income',hiddenInput('source',key)+button('立即同步','sync','class="secondary"'))}</article>`;
        }).join('')+'</div><h2>手动记账</h2>';
    }
    return {panel,state,period,update:(key,report=false)=>{
      const source=sources.get(key);
      if (!source || !!source.report!==report) fail(404,'未开启该报表。');
      return update(key,true);
    }};
  };
})(typeof window!=='undefined'?window:globalThis);
