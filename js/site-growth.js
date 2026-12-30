// Private extension. Financial decisions use the ledger. Model output is limited to ratings and short observations.
(function(global) {
  global.QuestSiteGrowth=function growth(ctx) {
    const {db,one,all,run,ai,hub,id,binding,today,scope,store,site,config,settings,eligible,limits,peers,fmt,roi,esc,fail,check,count,field}=ctx;
    const day=86400000,week=7*day,path=store+'admin/portfolio';
    const date=t=>new Date(t).toISOString().slice(0,10);
    const net=x=>x.cost==null || x.income==null?null:Math.round((x.income-x.cost)*10000)/10000;
    const change=(a,b)=>a!=null && b>0?Math.round((a-b)*1000/b)/10:null;
    const delta=n=>n==null?'—':(n>0?'+':'')+n+'%';
    const asMoney=(x,c)=>fmt(x==null?null:Math.round(x),c);
    db.exec(`CREATE TABLE IF NOT EXISTS growth_traffic(binding TEXT,day INTEGER,data TEXT,PRIMARY KEY(binding,day));
      CREATE TABLE IF NOT EXISTS growth_reviews(scope TEXT,day INTEGER,binding TEXT,state TEXT,data TEXT,PRIMARY KEY(scope,day));
      CREATE TABLE IF NOT EXISTS growth_holds(binding TEXT,source TEXT,currency TEXT,since INTEGER,released INTEGER,reason TEXT,
        PRIMARY KEY(binding,source,currency));
      CREATE TABLE IF NOT EXISTS growth_reports(binding TEXT,day INTEGER,data TEXT,PRIMARY KEY(binding,day));
      CREATE TABLE IF NOT EXISTS growth_events(binding TEXT,day INTEGER,site TEXT,kind TEXT,message TEXT,
        PRIMARY KEY(binding,day,site,kind));`);
    function configure(next,f,p) {
      next.trend=f.get('trend')==='yes';
      next.shareAI=next.trend && !hub && f.get('shareAI')==='yes';
      if (hub) {
        for (const k of ['assess','dynamic','pauseSites','digest','alerts']) next[k]=f.get(k)==='yes';
        if (next.assess && (!eligible(p) || ai.disabled)) fail(409,ai.disabled || '请启用每日计划、效果跟踪、ROI、成本账本、AI 计费、预算上限与止损。');
        if (next.dynamic && (!next.auto || !next.assess)) fail(400,'动态预算需要同时开启 AI 盈利分析和每日 AI 分配。');
        if (next.pauseSites && !next.auto) fail(400,'请先开启中心的每日 AI 分配。');
        if (next.pauseSites) next.floor=ctx.number(f,'floor',0.01,1e7,true);
        if (next.alerts) next.drop=ctx.number(f,'drop',1,100);
      }
    }
    function reset(v) {
      if (!v.pauseSites) run('DELETE FROM growth_holds WHERE binding=?',binding);
      if (site.admin.reports) for (const [flag,kind] of [['digest','growthDigest'],['alerts','growthAlert']])
        if (!v[flag]) run("UPDATE ops_outbox SET state='stopped',body=NULL,due=NULL WHERE scope=? AND kind=? AND state='pending'",scope,kind);
    }
    // Two compact report queries at most once per UTC day, with no raw analytics data retained.
    async function prepare(v,end) {
      if (!v.trend || !site.admin.ga4Sync || !ctx.sync?.period ||
          !run("INSERT OR IGNORE INTO growth_traffic VALUES(?,?,'[]')",binding,end).changes) return;
      const sessions=await Promise.all([0,1].map(async i=>{
        const stop=end-i*week;
        try {
          const data=await ctx.sync.period('ga4',stop-week,stop-day);
          return !data.emptyTraffic && count(data.traffic[1])?data.traffic[1]:null;
        } catch { return null; }
      }));
      if (settings().version===v.version) run('UPDATE growth_traffic SET data=? WHERE binding=? AND day=?',JSON.stringify(sessions),binding,end);
      else run('DELETE FROM growth_traffic WHERE binding=? AND day=?',binding,end);
      run('DELETE FROM growth_traffic WHERE binding=? AND day<?',binding,end-day);
    }
    function share(p,v,end) {
      if (!v.trend) return {};
      const sessions=JSON.parse(one('SELECT data FROM growth_traffic WHERE binding=? AND day=?',binding,end)?.data||'[]');
      const weeks=[0,1].map(i=>{
        const stop=end-i*week,start=stop-week;
        return {income:ctx.revenue(ctx.ledger(start,stop),site.admin.income?'total':'orders',p.currency,stop),
          cost:ctx.costs.active(p)?limits.spending(p,start,stop):null,sessions:sessions[i]??null,
          visits:site.admin.conversion?ctx.analytics.taskConversions(start,stop).get(null)?.visits??null:null};
      });
      return {weeks,shareAI:hub?!!v.assess:!!v.shareAI};
    }
    function clean(r) {
      if (!r.weeks) return {};
      check(Array.isArray(r.weeks) && r.weeks.length===2 && typeof r.shareAI==='boolean');
      const weeks=r.weeks.map(({income,cost,sessions,visits})=>{
        check((income===null || Number.isSafeInteger(income) && Math.abs(income)<=1e12) &&
          (cost===null || Number.isFinite(cost) && cost>=0 && cost<=1e12) && [sessions,visits].every(x=>x===null || count(x)));
        return {income,cost,sessions,visits};
      });
      return {weeks,shareAI:r.shareAI};
    }
    function metrics(r) {
      const [a,b]=r.weeks;
      const traffic=a.sessions!=null && b.sessions!=null?'sessions':'visits';
      return {net:net(a),previousNet:net(b),roi:roi(a),traffic,trafficChange:change(a[traffic],b[traffic]),
        incomeChange:change(a.income,b.income),costChange:change(a.cost,b.cost)};
    }
    function event(v,alias,kind,message) {
      if (v.alerts && run('INSERT OR IGNORE INTO growth_events VALUES(?,?,?,?,?)',binding,today(),alias,kind,message).changes)
        ctx.notify?.('growthAlert',[binding,today(),alias,kind].join('/'),alias+' · '+message,path);
    }
    const record=r=>one('SELECT * FROM growth_holds WHERE binding=? AND source=? AND currency=?',binding,r.source,r.currency);
    const paused=(r,v)=>!!(v.pauseSites && r.grant && r.currency===v.currency && record(r)?.since);
    function watch(r,v) {
      if (!r.weeks) return;
      const m=metrics(r),c=r.currency;
      if (v.pauseSites && r.grant && c===v.currency) {
        const old=record(r);
        if (!old?.since && (!old?.released || today()>=old.released+week) &&
            r.weeks.every(x=>x.cost>=v.floor && net(x)!=null && net(x)<0)) {
          const reason='连续两期亏损，净收益 '+asMoney(m.previousNet,c)+' → '+asMoney(m.net,c)+'，已暂停新增优化投入';
          run('INSERT OR REPLACE INTO growth_holds VALUES(?,?,?,?,NULL,?)',binding,r.source,c,today(),reason);
          event(v,r.id,'pause',reason);
        }
      }
      if (!v.alerts) return;
      if (m.net==null || m.previousNet==null) event(v,r.id,'missing','收入或成本不完整，请核对同步和待核账单。');
      for (const [k,label,value,up] of [
        ['traffic',m.traffic==='sessions'?'GA4 会话':'本站访问',m.trafficChange,false],
        ['income','收入',m.incomeChange,false],['cost','成本',m.costChange,true]]) {
        if (value!=null && (up?value:-value)>=v.drop) event(v,r.id,k,label+'较前 7 日变化 '+delta(value)+'，请核对'+
          (k==='traffic'?'渠道和统计配置。':k==='income'?'订单、退款与推广收入。':'AI 账单、工时和额外支出。'));
      }
    }
    function resume(f,v,list) {
      const r=list.find(x=>x.id===f.get('site') && x.source===f.get('source'));
      if (!hub || !r || !paused(r,v) || String(record(r).since)!==f.get('since')) fail(409,'暂停状态已变化，请刷新重试。');
      run('UPDATE growth_holds SET since=NULL,released=? WHERE binding=? AND source=? AND currency=?',today(),binding,r.source,r.currency);
    }
    const review=()=>one('SELECT state,data FROM growth_reviews WHERE scope=? AND day=? AND binding=?',scope,today(),binding);
    function ratings(v) {
      const row=v.assess && review();
      return new Map(row?.state==='done'?JSON.parse(row.data).map(x=>[x.key,x]):[]);
    }
    const key=r=>r.source+'/'+r.currency;
    async function assess(v,p,list) {
      if (!v.assess || ai.disabled || !eligible(p) || review()) return;
      const end=today(),input=list.filter(r=>r.shareAI && r.weeks &&
        r.weeks.some(x=>[x.income,x.cost,x.sessions,x.visits].some(n=>n!=null && n!==0)));
      if (!input.length || list.length!==peers.size+1) return;
      if (!run("INSERT OR IGNORE INTO growth_reviews VALUES(?,?,?,'pending','[]')",scope,end,binding).changes) return;
      let state='failed',output=[];
      try {
        const sites=input.map((r,site)=>({site,currency:r.currency,income28:r.income,cost28:r.cost,roi28:roi(r),
          latest:r.weeks[0],previous:r.weeks[1],...metrics(r)}));
        const response=await ai.send('分析每个网站的盈利质量与增长潜力。金额为分，latest 和 previous 是相邻七天。按净收益、ROI、流量与成本走势结合样本量评估，避免把相关性当因果。缺数据降低把握，不能编造数值。仅返回 JSON {"reviews":[{"site":0,"growth":0,"why":"盈利与增长依据","action":"下一步验证动作"}]}。逐站返回，growth 为 0 到 100 整数，每段中文限 28 字。',{portfolio:true,assess:true,sites});
        check(response.ok);
        const result=(await response.json()).choices[0];
        check(result.finish_reason==='stop');
        const {reviews}=JSON.parse(result.message.content);
        check(Array.isArray(reviews) && reviews.length===input.length);
        const seen=new Set();
        output=reviews.map(({site,growth,why,action})=>{
          check(count(site) && input[site] && !seen.has(site) && count(growth) && growth<=100);
          check([why,action].every(t=>typeof t==='string' && t.trim() && t.length<=90 && !/[\x00-\x1f]/.test(t)));
          seen.add(site);
          return {key:key(input[site]),growth,why,action};
        });
        state=settings().version===v.version && config().version===p.version && end===today()?'done':'cancelled';
      } catch { /* Reject incomplete ratings together. */ }
      run('UPDATE growth_reviews SET state=?,data=? WHERE scope=? AND day=?',state,JSON.stringify(state==='done'?output:[]),scope,end);
    }

    // Fund a viable first task in return order before sharing the remainder. Never enlarge the approved pool.
    function apportion(v,picks) {
      const scores=ratings(v);
      for (const x of picks) {
        const r=x.row,m=r.weeks && metrics(r);
        const growth=r.shareAI?scores.get(key(r))?.growth:null;
        const trend=m?.net<0?0.6:m?.incomeChange>0 && m.net>0?1.15:1;
        const profit=Math.min(6,1+Math.sqrt(roi(r)/100));
        x.factor=profit*trend*(0.8+(growth??50)/250)*(0.9+x.weight/500);
        x.basis={roi:roi(r),trend,growth:growth??null,weight:x.weight};
        x.cap=0;
      }
      picks.sort((a,b)=>b.factor-a.factor || roi(b.row)-roi(a.row));
      let left=v.budget;
      const funded=picks.filter(x=>{
        const min=Math.max(1,x.row.jobs[x.tasks[0]].cost);
        if (min>left || min>x.row.available) return false;
        x.cap=min;
        left-=min;
        return true;
      });
      let open=funded;
      while (left && open.length) {
        const pool=left,sum=open.reduce((s,x)=>s+x.factor,0);
        for (const x of open) {
          const extra=Math.min(x.row.available-x.cap,left,Math.max(1,Math.floor(pool*x.factor/sum)));
          x.cap+=extra;
          left-=extra;
        }
        open=open.filter(x=>x.cap<x.row.available);
      }
    }
    function basis(plan) {
      if (!plan?.basis) return '';
      const {roi,trend,growth,weight}=plan.basis;
      const previous=one('SELECT data FROM portfolio_days WHERE scope=? AND day=?',scope,today()-day);
      const data=previous && JSON.parse(previous.data);
      const old=data?.binding===binding && data.items?.find(x=>x.source===plan.source && x.currency===plan.currency);
      return '<small>'+(old?'昨日上限 '+fmt(old.cap,plan.currency)+' · ':'')+'分配时 '+(plan.restored?'复测':'28 日')+' ROI '+roi+'% · '+
        (trend<1?'近一周亏损，降低权重':trend>1?'收入增长且盈利，提高权重':'近期表现权重不变')+
        ' · '+(growth==null?'未采用增长评分':'增长评分 '+growth)+' · AI 任务权重 '+weight+'</small>';
    }
    function summarize(r,v,scores,plans) {
      const {id,source,currency,weeks}=r;
      const plan=plans.find(x=>x.source===source && x.grant===r.grant);
      return {id,currency,weeks,paused:paused(r,v),test:!!plan?.test,stage:plan?.test?.stage,cap:plan?.cap??null,
        rating:r.shareAI?scores.get(key(r)):undefined};
    }
    function totals(list) {
      const total=(rows,k)=>rows.every(r=>r[k]!=null)?rows.reduce((s,r)=>s+r[k],0):null;
      return [...new Set(list.map(r=>r.currency))].map(currency=>{
        const group=list.filter(r=>r.currency===currency);
        const weeks=[0,1].map(i=>{
          const period=group.map(r=>r.weeks[i]);
          return {income:total(period,'income'),cost:total(period,'cost'),sessions:total(period,'sessions'),visits:total(period,'visits')};
        });
        return {currency,weeks,id:currency+' · '+group.length+' 站'};
      });
    }
    function line(r) {
      const m=metrics(r),c=r.currency,x=r.weeks[0];
      return r.id+' · 收入 '+asMoney(x.income,c)+'（'+delta(m.incomeChange)+'） · 成本 '+asMoney(x.cost,c)+
        ' · 净收益 '+asMoney(m.net,c)+' · ROI '+(m.roi==null?'—':m.roi+'%')+
        ' · '+(m.traffic==='sessions'?'GA4 会话':'本站访问')+' '+(x[m.traffic]??'—')+'（'+delta(m.trafficChange)+'）';
    }
    function report(v,list,plans,state) {
      if (!v.alerts && !v.digest && !v.assess && !v.pauseSites) return;
      const end=today(),missing=[...peers.keys()].filter(alias=>!list.some(r=>r.id===alias));
      for (const alias of missing) {
        const seen=one('SELECT seen FROM portfolio_peers WHERE binding=? AND id=?',binding,alias)?.seen;
        if (Date.now()-Math.max(seen||0,v.since||0)>=3600000) event(v,alias,'offline','超过一小时未同步，已排除过期数据。');
      }
      if (v.assess && review()?.state==='failed') event(v,id,'review','AI 盈利分析失败，本次不采用模型评分。');
      if (v.auto && state==='failed') event(v,id,'allocate','AI 分配失败，请检查模型和中心余额。');
      for (const table of ['growth_reviews','growth_reports','growth_events'])
        run('DELETE FROM '+table+' WHERE binding=? AND day<?',binding,end-89*day);
      if (!v.digest) return;
      const scores=ratings(v);
      const sites=list.filter(r=>r.weeks).map(r=>summarize(r,v,scores,plans));
      if (!sites.length) return;
      const excluded=missing.concat(list.filter(r=>!r.weeks).map(r=>r.id));
      const data={sites,excluded};
      run('INSERT OR REPLACE INTO growth_reports VALUES(?,?,?)',binding,end,JSON.stringify(data));
      if (!missing.length || Date.now()-end>=3600000) {
        const lines=[date(end-week)+' 至 '+date(end-day)+' · 对比前 7 日',...totals(sites).map(line),
          ...sites.map(s=>line(s)+(s.stage?(s.stage==='trial'?' · 新策略试验':' · 已验证策略推广'):s.test?' · 限额复测':s.paused?' · 已暂停':'')),excluded.length?'未计入 '+excluded.join('、'):''];
        ctx.notify?.('growthDigest',binding+'/'+end,lines.join('\n'),path);
      }
    }
    function settingsForm(v,option) {
      return '<article><strong>盈利与增长</strong>'+option('trend',hub?'纳入中心本站的周趋势':'分享近两期周趋势')+
        '<small>每期 7 个完整 UTC 日，仅分享流量、收入和成本汇总。已接入 GA4 时每天额外读取两期报表。</small>'+
        (hub?option('assess','每天用 AI 分析盈利与增长潜力')+
        '<small>每天最多额外调用一次已配置的模型，发送授权站点的匿名汇总，费用记入中心。分站需另行同意 AI 分析。</small>'+
        option('dynamic','按收益和增长潜力动态调整每日额度')+
        option('pauseSites','连续两期亏损时暂停该站新增优化投入')+
        field('floor','每期最低确认成本 · '+v.currency,(v.floor??100)/100,0.01,1e7,.01)+
        '<small>动态预算需启用 AI 分析和每日分配。暂停仅适用于接受分配的同币种站点，可在中心手动解除。原有收款、交付不变。</small>'+
        option('digest','生成跨站运营日报，保留最近 90 天')+option('alerts','异常预警与暂停提醒')+
        field('drop','流量或收入降幅、成本增幅（%）',v.drop??30,1,100)+
        (site.admin.reports?'<a href="'+ctx.home+'?reports=1">另行订阅跨站邮件 →</a>':'<small>如需邮件，导出时另选运营报告与邮件通知。</small>'):
        option('shareAI','允许中心将本站匿名周趋势交给 AI 评估'))+'</article>';
    }
    function panel(v,list,form,url) {
      if (!hub || !(v.digest || v.alerts || v.assess || v.pauseSites || v.dynamic)) return '';
      const scores=ratings(v);
      const sites=list.filter(r=>r.weeks);
      const status={done:'已分析',failed:'分析失败，回退到实际收益',pending:'分析中或已中断',cancelled:'已取消'};
      const financial=sites.filter(r=>net(r.weeks[0])!=null);
      const tile=(label,n)=>'<article><small>'+label+'</small><strong class="big">'+n+'</strong></article>';
      const summary='<div class="tiles">'+tile('近 7 日盈利',financial.filter(r=>net(r.weeks[0])>0).length+' 站')+
        tile('近 7 日亏损',financial.filter(r=>net(r.weeks[0])<0).length+' 站')+
        tile('收入环比增长',sites.filter(r=>metrics(r).incomeChange>0).length+' 站')+
        tile('暂停常规投入',list.filter(r=>paused(r,v)).length+' 站')+'</div>';
      const insights=list.map(r=>{
        const a=r.shareAI && scores.get(key(r)),hold=paused(r,v) && record(r);
        if (!r.weeks && !hold) return '';
        const m=r.weeks && metrics(r);
        const release=hold?'<p><strong>'+esc(hold.reason)+'</strong></p>'+form(ctx.hiddenInput('source',r.source)+
          ctx.hiddenInput('site',r.id)+ctx.hiddenInput('since',hold.since)+ctx.button('解除暂停，7 天内不重复暂停','resume')):'';
        return '<article><strong>'+r.id+(hold?' · 常规投入已暂停':'')+'</strong>'+
          (m?'<p>净收益 '+asMoney(m.previousNet,r.currency)+' → '+asMoney(m.net,r.currency)+' · 收入 '+delta(m.incomeChange)+
            ' · 成本 '+delta(m.costChange)+' · '+(m.traffic==='sessions'?'GA4 会话':'本站访问')+' '+delta(m.trafficChange)+'</p>':'')+
          (a?'<strong>AI 增长潜力 '+a.growth+' / 100</strong><p>'+esc(a.why)+'</p><small>建议 · '+esc(a.action)+'</small>':
            v.assess?'<small>'+(r.shareAI?'暂无有效评分':'未授权 AI 评估')+'</small>':'')+release+'</article>';
      }).join('');
      const alerts=v.alerts?all('SELECT * FROM growth_events WHERE binding=? ORDER BY day DESC,rowid DESC LIMIT 15',binding):[];
      const history=v.digest?all('SELECT day FROM growth_reports WHERE binding=? ORDER BY day DESC',binding):[];
      const selected=Number(url?.searchParams.get('report'))||history[0]?.day;
      let reportHtml='';
      if (history.length) {
        const end=history.find(x=>x.day===selected)?.day||history[0].day;
        const data=JSON.parse(one('SELECT data FROM growth_reports WHERE binding=? AND day=?',binding,end).data);
        reportHtml=`<details data-growth-report ${url?.searchParams.has('report')?'open':''}><summary>跨站运营日报 · ${date(end-day)} · ${data.sites.length} 站</summary>
          <p>${date(end-week)} 至 ${date(end-day)} · 对比前 7 日</p>
          ${[...totals(data.sites),...data.sites].map(s=>'<article>'+line(s)+(s.test?(s.stage?(s.stage==='trial'?' · 试验额度 ':' · 推广额度 '):' · 复测额度 ')+fmt(s.cap,s.currency):s.paused?' · 暂停投入':s.cap!=null?' · 今日额度 '+fmt(s.cap,s.currency):'')+
            (s.rating?'<small>AI 增长潜力 '+s.rating.growth+' · '+esc(s.rating.action)+'</small>':'')+'</article>').join('')}
          ${data.excluded.length?'<p>未计入 '+data.excluded.join('、')+'</p>':''}
          <details><summary>历史报告</summary><nav>${history.map(h=>'<a href="?report='+h.day+'#growth">'+date(h.day-day)+'</a>').join('')}</nav></details></details>`;
      }
      return `<section id="growth" data-growth><h2>盈利与增长 · ${sites.length} / ${peers.size+1} 站</h2>
        <small>近 7 个完整日对比前 7 日 · 前期基数为零或数据缺失时不计算变化率。${v.assess?'AI · '+(status[review()?.state]||'等待同步和授权'):''}</small>
        ${summary}
        ${v.dynamic?'<p>动态预算已开启 · 优先保障高回报任务，近期亏损降权，剩余额度按收益、AI 评分和本地上限分配。</p>':''}
        ${v.alerts?'<details '+(alerts[0]?.day===today()?'open':'')+'><summary>近期预警 · '+alerts.length+'</summary>'+
          alerts.map(a=>'<p>'+date(a.day)+' · <strong>'+a.site+'</strong>　'+esc(a.message)+'</p>').join('')+'</details>':''}
        ${reportHtml}${insights||'<p>请在参与站点启用周趋势，等待同步。</p>'}</section>`;
    }
    return {event,record,metrics,basis,configure,reset,prepare,share,clean,paused,watch,resume,assess,apportion,report,settingsForm,panel};
  };
})(typeof window!=='undefined'?window:globalThis);
