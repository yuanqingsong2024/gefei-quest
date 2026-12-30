// Exported only to the private service. All schedules and mail subscriptions start off.
(function(global) {
  global.QuestSiteReports=function reports(ctx) {
    const {db,one,all,run,env,live,site,base,scope,home,store,analytics,sync,esc,fail,digest,when,form,button,hiddenInput}=ctx;
    const flags=site.admin,day=86400000,minute=60000,link=home+'?reports=1';
    const date=t=>new Date(t).toISOString().slice(0,10);
    const periods={daily:'日报',weekly:'周报',monthly:'月报'};
    const events={digest:'发送自动生成的报告',draft:'AI 草稿待审核',published:'定时发布成功',failure:'定时发布失败或超时',
      rollback:'自动回滚',traffic:'流量异常下降',income:'收入异常下降'};
    if (flags.limits) events.budgetAlert='优化成本预警与止损';
    if (flags.growth) Object.assign(events,{growthAlert:'跨站异常与暂停预警',growthDigest:'跨站运营日报'});
    const available={growthAlert:flags.growth,growthDigest:flags.growth,budgetAlert:flags.limits,digest:true,draft:flags.seoAI,published:flags.automation && flags.publishing,
      failure:flags.automation && flags.publishing,rollback:flags.automation && flags.publishing,traffic:flags.ga4Sync,income:flags.revenue};
    const to=live?env.OPS_EMAIL:env.MAIL_TEST_TO;
    const mailReady=!!(env.RESEND_API_KEY?.trim() && ctx.address(env.MAIL_FROM) && ctx.address(to));
    const route=mailReady?digest(JSON.stringify([env.MAIL_FROM,to])):null;
    const defaults={revision:0,time:'09:00',drop:30,sessions:100,minimum:100};
    db.exec(`CREATE TABLE IF NOT EXISTS ops_config(scope TEXT PRIMARY KEY,spec TEXT,checked INTEGER,note TEXT);
      CREATE TABLE IF NOT EXISTS ops_reports(scope TEXT,kind TEXT,start INTEGER,stop INTEGER,created INTEGER,data TEXT,scheduled INTEGER,
        PRIMARY KEY(scope,kind,start));
      CREATE TABLE IF NOT EXISTS ops_outbox(id TEXT PRIMARY KEY,scope TEXT,kind TEXT,created INTEGER,subject TEXT,body TEXT,
        destination TEXT,state TEXT,due INTEGER,attempts INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS ops_pending ON ops_outbox(scope,state,due);`);
    const config=()=>one('SELECT * FROM ops_config WHERE scope=?',scope);
    const prefs=()=>JSON.parse(config()?.spec||'null')||defaults;
    const subscribed=(p,k)=>mailReady && route===p.route && available[k] && p[k];
    const active=p=>Object.keys(periods).some(k=>p[k]) || subscribed(p,'traffic') || subscribed(p,'income');
    const back={query:'reports=1&saved=1'};
    function notify(kind,key,message,path=link,title=events[kind]) {
      // Enqueue in the caller's transaction. Never contact a mail provider inside a publication.
      try {
        if (!subscribed(prefs(),kind)) return;
        const id=digest(JSON.stringify([scope,kind,key]));
        const now=Date.now(),subject=(live?'':'[沙盒] ')+base.host+' · '+title;
        run(`INSERT OR IGNORE INTO ops_outbox(id,scope,kind,created,subject,body,destination,state,due)
          VALUES(?,?,?,?,?,?,?,'pending',?)`,id,scope,kind,now,subject,message+'\n\n'+base.origin+path+'\n'+when(now)+' UTC',route,now);
      } catch { console.error('Could not enqueue operations email',kind); }
    }
    let sending=false;
    async function deliver() {
      if (sending) return;
      sending=true;
      try {
        const row=one("SELECT * FROM ops_outbox WHERE scope=? AND state='pending' AND due<=? ORDER BY due LIMIT 1",scope,Date.now());
        if (!row) return;
        const finish=state=>run('UPDATE ops_outbox SET state=?,body=NULL,due=NULL WHERE id=?',state,row.id);
        if (!subscribed(prefs(),row.kind) || row.destination!==route) return finish('stopped');
        if (Date.now()-row.created>=23*3600000) return finish('failed');
        try {
          const result=await ctx.api('https://api.resend.com/emails',{Authorization:'Bearer '+env.RESEND_API_KEY,
            'Content-Type':'application/json','Idempotency-Key':row.id},
            JSON.stringify({from:env.MAIL_FROM,to:[to],subject:row.subject,text:row.body}));
          if (!result?.id) throw new Error('Missing email id');
          finish('sent');
        } catch {
          if (row.attempts>=7) return finish('failed');
          run("UPDATE ops_outbox SET due=?,attempts=attempts+1 WHERE id=? AND state='pending'",
            Date.now()+minute*2**row.attempts,row.id);
        }
      } finally { sending=false; }
    }
    // Half-open UTC intervals. Google accepts inclusive date strings in its own reporting time zone.
    function range(kind,today) {
      const cutoff=today-(flags.gscSync?2:0)*day;
      if (kind==='daily') return [cutoff-day,cutoff];
      const d=new Date(cutoff);
      if (kind==='weekly') {
        const stop=cutoff-((d.getUTCDay()+6)%7)*day;
        return [stop-7*day,stop];
      }
      const year=d.getUTCFullYear(),month=d.getUTCMonth();
      return [Date.UTC(year,month-1,1),Date.UTC(year,month,1)];
    }
    const label=(kind,start,stop)=>periods[kind]+' · '+date(start)+(kind==='daily'?'':' 至 '+date(stop-day));
    function reader() {
      const cache=new Map();
      return (key,start,stop)=>{
        const id=[key,start,stop].join('/');
        if (!cache.has(id)) cache.set(id,sync.period(key,start,stop-day).catch(()=>null));
        return cache.get(id);
      };
    }
    const money=n=>(n/100).toFixed(2);
    function orders(sales) {
      const totals=new Map();
      for (const s of sales) totals.set(s.currency,(totals.get(s.currency)||0)+s.gross-s.excluded);
      return totals;
    }
    async function collect(start,stop,read,metrics={}) {
      const [ga,sc]=await Promise.all([flags.ga4Sync && read('ga4',start,stop),flags.gscSync && read('gsc',start,stop)]);
      const cards=[],lines=[],notes=[],queries=[];
      if (ga && !ga.emptyTraffic) {
        metrics.ga=ga;
        const [users,sessions,views]=ga.traffic;
        cards.push(['活跃用户',users],['会话',sessions],['页面浏览',views],['工具使用',ga.uses.reduce((n,r)=>n+r[1],0)]);
        const top=ga.uses.sort((a,b)=>b[1]-a[1]).slice(0,5);
        if (top.length) lines.push('热门工具 · '+top.map(([id,n])=>(site.insightTools.find(t=>t.id===id)?.label||id)+' '+n+' 次').join('、'));
      } else if (flags.ga4Sync) notes.push('GA4 暂无有效数据');
      if (sc?.totals?.[2]) {
        metrics.sc=sc;
        const [,clicks,impressions,ctr,pos]=sc.totals;
        lines.push('自然搜索 · '+clicks+' 次点击 / '+impressions+' 次展示，点击率 '+(100*ctr).toFixed(2)+'%，平均排名 '+pos.toFixed(1));
        for (const [q,c] of sc.queries.sort((a,b)=>b[1]-a[1]).slice(0,5)) queries.push(q.slice(0,120)+'（'+c+' 次点击）');
      } else if (flags.gscSync) notes.push('Search Console 暂无有效数据');
      if (flags.conversion && start<Date.now()-35*day) notes.push('访问明细已超过 35 天保留期，无法重算完整转化率');
      else if (flags.conversion) {
        const {visits,retained}=analytics.taskConversions(start,stop).get(null);
        if (visits) metrics.conversion={visits,retained};
        lines.push('收入转化率 · '+(visits?(retained/visits*100).toFixed(2)+'%（'+retained+' / '+visits+' 次同意统计的访问）':'暂无同意统计的访问'));
      }
      if (flags.revenue) {
        const sales=ctx.sales(start,stop);
        const totals=flags.income?ctx.summary(sales,start,stop):new Map([...orders(sales)].map(([c,n])=>[c,{orders:n,ad:0,affiliate:0}]));
        metrics.totals=totals;
        metrics.sales=sales;
        for (const [c,v] of totals) lines.push('收入 · '+c+' '+money(v.orders+v.ad+v.affiliate)+'（订单净收款 '+money(v.orders)+
          (flags.income?'，广告 '+money(v.ad)+'，联盟 '+money(v.affiliate):'')+'）');
        if (!totals.size) lines.push('收入 · 本期暂无记录');
        for (const [key,name] of [['adsense','AdSense'],['awin','Awin']]) {
          if (!flags[key+'Sync']) continue;
          const {last,disabled}=sync.state(key);
          if (disabled || !last?.success || last.success<stop || last.attempt>last.success) {
            metrics.incomplete=true;
            notes.push(name+' 可能未同步完整');
          }
        }
      }
      const stats=one(`SELECT count(*) n FROM optimization_tasks
        WHERE scope=? AND created>=? AND created<?`,scope,start,stop);
      const launches=one('SELECT count(*) n FROM optimization_tasks WHERE scope=? AND launched>=? AND launched<?',scope,start,stop);
      lines.push('优化任务 · 新增 '+stats.n+' 项，上线 '+launches.n+' 项');
      return {cards,lines,notes,queries};
    }

    const reportLink=(kind,start)=>link+'&kind='+kind+'&start='+start;
    const analysis=ctx.createReportAI?.({...ctx,periods,prefs,reportLink});
    async function generate(kind,today,read,auto) {
      const [start,stop]=range(kind,today);
      const args=[scope,kind,start];
      const existing=one('SELECT scheduled,data FROM ops_reports WHERE scope=? AND kind=? AND start=?',...args);
      if (auto && existing?.scheduled) return;
      const current={},prior={};
      let data=await collect(start,stop,read,current),reused=false;
      if (analysis) {
        const before=analysis.previous(kind,start);
        await collect(before,start,read,prior);
        data.comparison=analysis.compare(start,stop,before,prior,current);
      }
      if (existing) {
        const previous=JSON.parse(existing.data);
        if (analysis && previous.analysis && JSON.stringify(data.comparison)===JSON.stringify(previous.comparison))
          data.analysis=previous.analysis;
        if (data.notes.some(note=>!previous.notes.includes(note)) ||
          (previous.comparison && data.comparison?.notes.some(note=>!previous.comparison.notes.includes(note)))) {
          if (!auto) fail(409,'本次数据不完整，已保留原报告。请核对同步状态和访问明细保留期。');
          reused=true;
          data={...previous,notes:[...previous.notes,'本次数据不完整，沿用已生成的同一期报告。']};
        }
      }
      if (auto && prefs().revision!==auto.revision) return;
      run(`INSERT INTO ops_reports VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(scope,kind,start) DO UPDATE SET data=excluded.data,created=excluded.created,
        scheduled=max(ops_reports.scheduled,excluded.scheduled)`,...args,stop,Date.now(),JSON.stringify(data),auto?1:0);
      if (auto) notify('digest',kind+start,[data.cards.map(([k,v])=>k+' '+v).join(' · '),...data.lines,...data.notes].filter(Boolean).join('\n'),
        reportLink(kind,start),label(kind,start,stop));
      if (auto?.analysis && analysis && !reused) {
        try { await analysis.runAnalysis(kind,start,auto); }
        catch { console.error('Report analysis interrupted'); }
      }
      return {query:reportLink(kind,start).split('?')[1]};
    }
    async function alerts(today,p,read) {
      const current=today-day,previous=current-7*day;
      const comparison=date(previous)+' → '+date(current)+'（上周同日 → 昨日）';
      const lower=(a,b,min)=>a>=min && (a-b)*100>=a*p.drop;
      const change=(a,b)=>'，下降 '+((a-b)*100/a).toFixed(1)+'%';
      const notes=[];
      if (subscribed(p,'income')) {
        const before=orders(ctx.sales(previous,previous+day)),after=orders(ctx.sales(current,today)),lines=[];
        for (const [c,a] of before) {
          const b=after.get(c)||0;
          if (lower(a,b,p.minimum*100)) lines.push(c+' '+money(a)+' → '+money(b)+change(a,b));
        }
        if (lines.length) notify('income',String(current),comparison+'\n订单净收款\n'+lines.join('\n')+'\n请核对付款、退款及平台通知状态。',store+'admin/revenue');
        notes.push(lines.length?'订单收入达到提醒阈值':'订单收入未触发提醒');
      }
      if (subscribed(p,'traffic')) {
        const [before,after]=await Promise.all([read('ga4',previous,previous+day),read('ga4',current,today)]);
        if (prefs().revision!==p.revision) return '';
        if (!before || !after || before.emptyTraffic || after.emptyTraffic) notes.push('GA4 数据不完整，已跳过流量检查');
        else {
          const a=before.traffic[1],b=after.traffic[1];
          if (lower(a,b,p.sessions)) {
            notify('traffic',String(current),comparison+'\nGA4 会话 '+a+' → '+b+change(a,b)+'。请核对渠道来源和统计代码。',store+'admin/analytics');
            notes.push('流量达到提醒阈值');
          } else notes.push('流量未触发提醒');
        }
      }
      return notes.join(' · ');
    }
    let busy=false;
    async function tick(manual) {
      if (busy) {
        if (manual) fail(409,'已有报告正在生成，请稍后重试。');
        return;
      }
      const now=Date.now(),today=Math.floor(now/day)*day,p=prefs();
      if (!manual && (!active(p) || config().checked>=today || new Date(now).toISOString().slice(11,16)<p.time)) return;
      busy=true;
      try {
        const read=reader();
        if (manual) return await generate(manual,today,read,null);
        const note=await alerts(today,p,read);
        for (const kind of Object.keys(periods)) {
          if (prefs().revision!==p.revision) return;
          if (p[kind]) await generate(kind,today,read,p);
        }
        if (prefs().revision===p.revision) run('UPDATE ops_config SET checked=?,note=? WHERE scope=?',now,note,scope);
      } finally { busy=false; }
    }
    function start() {
      const check=()=>tick().catch(()=>console.error('Operations report failed'));
      const send=()=>deliver().catch(()=>console.error('Operations mail queue unavailable'));
      const clean=()=>{
        try {
          run('DELETE FROM ops_reports WHERE scope=? AND created<?',scope,Date.now()-400*day);
          run('DELETE FROM ops_outbox WHERE scope=? AND created<?',scope,Date.now()-45*day);
        } catch { console.error('Operations history cleanup failed'); }
      };
      clean();
      setInterval(clean,day).unref();
      setInterval(check,minute).unref();
      setInterval(send,10000).unref();
      check();
      send();
    }
    function change(f) {
      const action=f.get('action');
      if (analysis && (action==='reportAnalyze' || action==='reportTask')) {
        if (busy) fail(409,'正在处理其他报告，请稍后再试。');
        busy=true;
        return analysis.change(f).finally(()=>{ busy=false; });
      }
      if (action==='reportGenerate' && Object.hasOwn(periods,f.get('kind'))) return tick(f.get('kind'));
      if (action!=='reportConfig') fail(400,'未知报告操作。');
      const old=prefs(),p={time:f.get('time'),revision:old.revision+1};
      if (f.get('revision')!==String(old.revision)) fail(409,'设置已变更，请刷新后重试。');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)) fail(400,'请填写 UTC 时间。');
      for (const key of ['drop','minimum','sessions']) {
        p[key]=Number(f.get(key));
        if (!Number.isInteger(p[key]) || p[key]<1 || p[key]>(key==='drop'?100:100000000)) fail(400,'请检查降幅和最低基数。');
      }
      for (const key of Object.keys(periods)) p[key]=f.get(key)==='yes';
      analysis?.configure(p,f);
      for (const key of Object.keys(events)) {
        p[key]=f.get(key)==='yes';
        if (p[key] && (!available[key] || !mailReady)) fail(400,'请先配置对应功能和邮件服务。');
        if (p[key]) p.route=route;
      }
      if (p.digest && !Object.keys(periods).some(k=>p[k])) fail(400,'请先勾选需要发送的报告周期。');
      run(`INSERT OR REPLACE INTO ops_config(scope,spec) VALUES(?,?)`,scope,JSON.stringify(p));
      for (const k of Object.keys(events)) if (!subscribed(p,k) || !subscribed(old,k)) {
        run("UPDATE ops_outbox SET state='stopped',body=NULL,due=NULL WHERE scope=? AND kind=? AND state='pending'",scope,k);
      }
      return back;
    }
    function history(user,url) {
      const selected=url.searchParams.get('kind'),start=Number(url.searchParams.get('start'));
      const rows=all('SELECT kind,start,stop,created FROM ops_reports WHERE scope=? ORDER BY created DESC,rowid DESC',scope);
      const r=selected?rows.find(v=>v.kind===selected && v.start===start):rows[0];
      if (!r && selected) return '<p>该期报告已过期或不存在。<a href="'+link+'">查看最近报告 →</a></p>';
      if (!r) return '<p class="muted">暂无报告。可先手动生成一份，核对数据后再设置自动发送。</p>';
      const data=JSON.parse(one('SELECT data FROM ops_reports WHERE scope=? AND kind=? AND start=?',scope,r.kind,r.start).data);
      return `<article><strong>${label(r.kind,r.start,r.stop)}</strong><small>生成于 ${when(r.created)} UTC</small>
        <div class="tiles">${data.cards.map(([k,v])=>'<p>'+esc(k)+'<strong class="big">'+esc(String(v))+'</strong></p>').join('')}</div>
        ${data.lines.map(line=>'<p>'+esc(line)+'</p>').join('')}
        ${data.queries.length?'<p>热门搜索词 · '+esc(data.queries.join('、'))+'</p>':''}
        ${data.notes.map(n=>'<small>'+esc(n)+'</small>').join('')}
        <small>Google 按资源时区，本站按 UTC。${flags.income?'广告、佣金按现有记录汇总，含预估值。':''}报告保留生成时的数据。</small></article>
        ${analysis?.panel(user,r,data)||''}
        <details><summary>历史报告（${rows.length}）</summary>${rows.map(row=>'<p><a href="'+reportLink(row.kind,row.start)+'">'+label(row.kind,row.start,row.stop)+'</a></p>').join('')}</details>`;
    }
    function page(user,url) {
      const p=prefs(),last=config();
      const check=(key,title,enabled=true)=>`<label><input type="checkbox" name="${key}" value="yes" ${enabled?(p[key]?'checked':''):'disabled'}> ${title}</label>`;
      const mail=k=>check(k,events[k],mailReady && available[k]);
      const number=(k,title,max=100000000)=>`<label>${title}<input type="number" name="${k}" min="1" max="${max}" required value="${p[k]}"></label>`;
      const submit=body=>form(user,'admin/tasks',body);
      const states={sent:'服务商已接收',failed:'发送失败',pending:'等待发送',stopped:'已停止'};
      const recent=all('SELECT subject,state,attempts,created FROM ops_outbox WHERE scope=? ORDER BY created DESC,rowid DESC LIMIT 20',scope);
      const recipient=live?'OPS_EMAIL':'MAIL_TEST_TO';
      const status=mailReady?(live?'正式':'沙盒')+' · '+esc(to)+(p.route && p.route!==route?' · 邮箱已变更，请重新保存设置':''):
        '邮件未配置。请在服务器填写 RESEND_API_KEY、MAIL_FROM 和 '+recipient+' 后重启。';
      return `<a href="${home}">← 返回任务列表</a><h2>运营报告与邮件通知</h2>
        <nav>${Object.entries(periods).map(([k,v])=>submit(hiddenInput('kind',k)+button('生成'+v,'reportGenerate','class="secondary"'))).join('')}</nav>
        <small>手动生成仅更新最近完整周期，不发送邮件。周一至周日为一周，月报按自然月。数据截至${flags.gscSync?'前三天（等待搜索数据）':'昨天'}。</small>
        ${flags.planner?'<p><a href="'+home+'?plan=1">查看优化任务排序与计划 →</a></p>':''}
        ${history(user,url)}
        <h2>自动生成与提醒</h2>
        <p>${active(p)?'每天 '+p.time+' UTC 检查，重启后补最近一期。':'定时检查已关闭。'}${last?.checked?'上次检查 '+when(last.checked)+' UTC · '+esc(last.note||'已完成'):''}</p>
        ${submit(hiddenInput('revision',p.revision)+`<div class="tiles">
          <article><strong>报告周期</strong>${Object.entries(periods).map(([k,v])=>check(k,v)).join('')}
            <label>检查时间（UTC）<input required type="time" name="time" value="${p.time}"></label>
            <small>可仅在后台查看。Google 报告会使用额外查询配额。</small></article>
          <article><strong>邮件订阅</strong>${['digest','draft','published','failure','rollback'].map(mail).join('')}
            <small>${status}</small><small>未启用的功能不可订阅。</small></article>
          <article><strong>异常邮件</strong>${mail('traffic')}${mail('income')}${flags.limits?mail('budgetAlert'):''}${flags.growth?mail('growthAlert')+mail('growthDigest'):''}
            ${number('drop','最低降幅（%）',100)}${number('sessions','最低会话数')}${number('minimum','最低净收款（每币种）')}</article>
        </div><p class="muted">对比昨日与上周同日，仅在基数和降幅均达到门槛时提醒。流量按 GA4 会话，缺失时跳过。收入仅计已核实订单，扣除退款与争议，按币种分别判断。</p>
        ${analysis?.settings(p)||''}
        ${button('保存报告与通知设置','reportConfig')}`)}
        <h2>最近邮件</h2><small>关闭订阅会停止尚未发送的邮件。服务商接收后，请在 Resend 核对最终送达状态。</small>
        ${recent.map(r=>'<article><strong>'+esc(r.subject)+'</strong><small>'+when(r.created)+' UTC · '+states[r.state]+(r.attempts?' · 曾重试':'')+'</small></article>').join('')||'<p>暂无发送记录。</p>'}`;
    }
    return {page,change,start,notify,tick,deliver};
  };
})(typeof window!=='undefined'?window:globalThis);
