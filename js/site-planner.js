// Optional private planning module. Estimates are local scenarios, never instructions to publish.
(function(global) {
  global.QuestSitePlanner=function planner(ctx) {
    const {site,db,run,one,all,esc,fail,form,button,hiddenInput,scope,home,task,states}=ctx;
    const day=86400000,midnight=ms=>Math.floor(ms/day)*day,today=()=>midnight(Date.now());
    const monday=t=>t-((new Date(t).getUTCDay()+6)%7)*day;
    const date=t=>new Date(t).toISOString().slice(0,10);
    const target=home+'?plan=1',back={query:'plan=1&saved=1'};
    const defaults={version:0,currency:'USD',hourly:30,minutes:120,budget:100,growth:5,mode:'balanced'};
    const modes={balanced:['均衡',40,40],traffic:['优先流量',60,20],income:['优先收入',20,60]};
    const cycles={weekly:'本周计划',daily:'今日计划'};
    const metrics={clicks:'搜索点击',views:'工具页浏览',sessions:'全站会话',visits:'同意统计的访问'};
    const incomeNames={tool:'关联首单净收款',orders:'全站订单净收款',ad:'全站广告收入',affiliate:'全站联盟收入',total:'全站账本收入'};
    const money=(n,c)=>Number.isFinite(n)?c+' '+(n/100).toFixed(Number.isInteger(n)?2:6):'暂无估算';
    const name=seed=>(seed.kind==='query'?'「'+seed.keyword+'」':seed.label||'全站')+' · '+seed.goal;
    db.exec(`CREATE TABLE IF NOT EXISTS planner_config(scope TEXT PRIMARY KEY,spec TEXT);
      CREATE TABLE IF NOT EXISTS planner_inputs(scope TEXT,task TEXT,revision INTEGER,spec TEXT,PRIMARY KEY(scope,task));
      CREATE TABLE IF NOT EXISTS planner_periods(scope TEXT,cycle TEXT,start INTEGER,created INTEGER,data TEXT,
        PRIMARY KEY(scope,cycle,start));
      CREATE TABLE IF NOT EXISTS planner_results(scope TEXT,task TEXT,launched INTEGER,estimate TEXT,observed INTEGER,
        actual INTEGER,PRIMARY KEY(scope,task,launched));`);
    const config=()=>JSON.parse(one('SELECT spec FROM planner_config WHERE scope=?',scope)?.spec||'null')||defaults;
    const enabled=()=>!!config().enabled;
    const tracking=()=>{ const p=config(); return p.enabled && p.tracking; };
    const inputFor=id=>one('SELECT * FROM planner_inputs WHERE scope=? AND task=?',scope,id);
    const period=(cycle,start)=>one('SELECT * FROM planner_periods WHERE scope=? AND cycle=? AND start=?',scope,cycle,start);
    const result=r=>one('SELECT * FROM planner_results WHERE scope=? AND task=? AND launched=?',scope,r.id,r.launched);
    const launchable=r=>r.state==='todo' || r.state==='doing';
    let queue=[],estimates=new Map(),adjustment='',budget=null;

    function ledger(start,stop=start+28*day) {
      if (!site.admin.revenue) return new Map();
      const sales=ctx.sales(start,stop);
      if (site.admin.income) return ctx.summary(sales,start,stop);
      const totals=new Map();
      for (const s of sales) {
        const item=totals.get(s.currency)||{orders:0};
        item.orders+=s.gross-s.excluded;
        totals.set(s.currency,item);
      }
      return totals;
    }
    function revenue(totals,kind,currency,stop) {
      if (!site.admin.revenue || (!site.admin.income && kind!=='orders')) return null;
      for (const [channel,source] of [['ad','adsense'],['affiliate','awin']]) {
        if ((kind!==channel && kind!=='total') || !site.admin[source+'Sync']) continue;
        const {last,disabled}=ctx.sync.state(source);
        if (disabled || !last?.success || last.success<stop || last.attempt>last.success) return null;
      }
      const v=totals.get(currency);
      if (!v) return 0;
      return kind==='total'?v.orders+v.ad+v.affiliate:v[kind];
    }
    function traffic(m,key) {
      const src=key==='visits'?m.conversion:key==='clicks'?m.gsc:m.ga4;
      return src && !src.syncFailed && Number.isFinite(src[key])?src[key]:null;
    }
    function effort(s) {
      if (s.goal==='改善点击' || s.signal?.rank) return [2,30];
      if (s.goal==='先排查退款' || s.signal?.currency) return [4,90];
      if (s.goal==='改善操作流程' || s.goal==='优化高频操作' || s.signal?.metric==='成功使用') return [3,75];
      if (s.goal==='补充教程') return [2,45];
      return [3,60];
    }
    function estimate(row,p,stats,totals,input) {
      const seed=JSON.parse(row.seed),[level,duration]=effort(seed);
      const edit=input?JSON.parse(input.spec):{};
      const difficulty=edit.difficulty??level,minutes=edit.minutes??Math.min(duration,seed.trialMinutes??duration);
      const manualMoney=edit.currency===p.currency;
      const extra=manualMoney?edit.extra:0,cost=Math.round(minutes*p.hourly*100/60)+extra;
      const search=seed.kind==='query' || seed.seo || seed.signal?.metric==='搜索点击';
      const key=search?'clicks':seed.tool && seed.path!==null && site.admin.ga4Sync?'views':
        site.admin.ga4Sync?'sessions':site.admin.conversion?'visits':'clicks';
      const volume=traffic(stats,key);
      const ctr=key==='clicks' && volume!=null && stats.gsc.impressions>=50 && stats.gsc.ctr<0.03;
      const visits=edit.traffic??(volume==null?null:Math.max(0,Math.round(ctr?stats.gsc.impressions*0.03-volume:volume*p.growth/100)));
      const type=seed.tool?'tool':seed.kind==='query'?null:
        ({'广告收入':'ad','联盟收入':'affiliate','记录总收入':'total'})[seed.signal?.metric]||'orders';
      const sums=stats.conversion?.amounts;
      const base=type==='tool'?(sums?sums[p.currency]??0:null):
        type && (type==='orders' || totals.has(p.currency))?revenue(totals,type,p.currency,today()):null;
      const mismatch=!!seed.signal?.currency && seed.signal.currency!==p.currency;
      const income=manualMoney && edit.income!=null?edit.income:base==null || mismatch?null:Math.max(0,Math.round(base*p.growth/100));
      const [,trafficPoints,incomePoints]=modes[p.mode];
      const impact=(gain,weight,half)=>gain==null?0:weight*gain/(gain+half);
      const score=Number((impact(visits,trafficPoints,10)+impact(income,incomePoints,5000)+
        10*(5-difficulty)/4+10*5000/(5000+cost)).toFixed(1));
      return {trial:!!seed.trial,key,type,volume,base,visits,income,currency:p.currency,difficulty,minutes,extra,cost,score,
        trafficRule:edit.traffic!=null?'手动':ctr?'点击率提升到 3%':p.growth+'% 情景',
        incomeRule:manualMoney && edit.income!=null?'手动':p.growth+'% 情景',mismatch};
    }
    function record(row,now,stats) {
      const p=config();
      if (!p.enabled || !p.tracking) return;
      const estimateAtLaunch=estimate(row,p,stats,ledger(midnight(now)-28*day),inputFor(row.id));
      if (estimateAtLaunch.trial && p.learn && strategies?.discovery) estimateAtLaunch.profile=strategies.discovery.profile(JSON.parse(row.seed).tool);
      const current=estimates.get(row.id);
      if (current?.shift && current.baseScore===estimateAtLaunch.score && current.currency===p.currency && roi?.active(p))
        estimateAtLaunch.score=current.score;
      run('INSERT INTO planner_results(scope,task,launched,estimate) VALUES(?,?,?,?)',
        scope,row.id,now,JSON.stringify(estimateAtLaunch));
    }
    function observe() {
      const due=all(`SELECT r.task,r.launched,r.estimate FROM planner_results r
        JOIN optimization_tasks t ON t.id=r.task AND t.scope=r.scope AND t.launched=r.launched
        WHERE r.scope=? AND t.state IN ('watch','done') AND r.observed IS NULL AND r.launched<?`,scope,today()-28*day);
      const periods=new Map();
      for (const r of due) {
        const e=JSON.parse(r.estimate),start=midnight(r.launched)+day;
        if (!e.type || e.type==='tool' || e.base==null) continue;
        if (!periods.has(start)) periods.set(start,ledger(start));
        const n=revenue(periods.get(start),e.type,e.currency,start+28*day);
        if (n!=null) run('UPDATE planner_results SET observed=? WHERE scope=? AND task=? AND launched=?',n,scope,r.task,r.launched);
      }
    }
    function list(state,size,skip) {
      if (!enabled() || !['active','todo','doing'].includes(state)) return;
      const rows=queue.filter(r=>state==='active' || r.state===state);
      const items=rows.slice(skip,skip+size);
      if (state==='active' && items.length<size)
        items.push(...all("SELECT * FROM optimization_tasks WHERE scope=? AND state='watch' ORDER BY updated DESC,rowid LIMIT ? OFFSET ?",
          scope,size-items.length,Math.max(0,skip-rows.length)));
      return items;
    }
    function refresh(ranked,capture) {
      const p=config();
      estimates=new Map();
      queue=[];
      strategies?.discovery?.retry();
      if (!p.enabled) return;
      costs?.ingest(p);
      if (p.tracking) observe();
      const totals=ledger(today()-28*day);
      queue=all("SELECT * FROM optimization_tasks WHERE scope=? AND state IN ('todo','doing') ORDER BY created,rowid",scope);
      const inputs=new Map(all('SELECT * FROM planner_inputs WHERE scope=?',scope).map(r=>[r.task,r]));
      for (const row of queue) estimates.set(row.id,estimate(row,p,capture(JSON.parse(row.seed)),totals,inputs.get(row.id)));
      queue.sort((a,b)=>estimates.get(b.id).score-estimates.get(a.id).score);
      // Keep the separately authorized draft automation on its original ordering.
      const index=new Map(queue.map((r,i)=>[r.id,i]));
      ranked.sort((a,b)=>(index.get(a)??Infinity)-(index.get(b)??Infinity));
      adjustment=roi?.update(p,queue,estimates)||'';
      // A newly reserved trial is visible immediately but never enters general allocation.
      const id=trials?.pending(p);
      if (id && !estimates.has(id)) {
        const added=task(id);
        if (launchable(added)) {
          queue.push(added);
          estimates.set(id,estimate(added,p,capture(JSON.parse(added.seed)),totals));
        }
      }
      budget=limits?.planning(p,queue,estimates);
      const ids=portfolio?.priority(p)||[];
      if (budget && ids.length) budget.stamp+=':'+ids.join(',');
      if (roi) queue.sort((a,b)=>{
        const x=estimates.get(a.id),y=estimates.get(b.id);
        return compare(a,b,ids) || y.score-x.score;
      });
      if (budget) {
        const only=portfolio?.testTask(p);
        const priority=new Map(queue.map((r,i)=>[r.id,i]));
        for (let i=ranked.length-1;i>=0;i--) {
          if ((only && only!==ranked[i]) || estimates.get(ranked[i])?.hold || (p.stopLoss && budget.blocked)) ranked.splice(i,1);
        }
        if (p.profitFirst) ranked.sort((a,b)=>(priority.get(a)??Infinity)-(priority.get(b)??Infinity));
      }
      if (p.weekly || p.daily) schedule(p,false,ids);
    }

    // Reflow unstarted work only on explicit rebuild or a change of the applied policy.
    function compare(a,b,ids) {
      const rank=id=>ids.includes(id)?ids.indexOf(id):ids.length;
      return rank(a.id)-rank(b.id) || limits?.compare(estimates.get(a.id),estimates.get(b.id));
    }
    function schedule(p,rebuild=false,ids=portfolio?.priority(p)||[]) {
      const now=today(),week=monday(now),only=portfolio?.testTask(p);
      let allowed;
      for (const cycle of ['weekly','daily']) {
        if (!p[cycle]) continue;
        const weekly=cycle==='weekly',start=weekly?week:now;
        const old=period(cycle,start);
        let plan=old && JSON.parse(old.data);
        let reconciled=false;
        if (!budget && costs?.active(p) && p.allocate && plan?.currency===p.currency) {
          for (const job of plan.jobs) {
            const row=task(job.id),record=row.launched && result(row);
            if (!record || JSON.parse(record.estimate).currency!==p.currency) continue;
            job.estimate??=job.cost;
            const amount=record.actual==null?job.estimate:Math.ceil(record.actual);
            if (job.cost!==amount) reconciled=true;
            job.cost=amount;
          }
        }
        const reflow=reconciled || plan?.budgetStamp!==budget?.stamp || (plan?.adjustment||'')!==adjustment;
        if (rebuild || reflow || !plan?.jobs.length) {
          const reserved=(plan?.jobs||[]).filter(j=>{
            const r=task(j.id);
            return r.launched || ((reflow || budget) && r.state==='doing');
          });
          const taken=new Set(reserved.map(j=>j.id));
          if (reserved.length && plan.currency!==p.currency) {
            if (weekly) allowed=new Set(plan.jobs.map(item=>item.id));
            continue;
          }
          const factor=weekly?5:1;
          plan={adjustment,currency:p.currency,minutes:p.minutes*factor,budget:Math.round(p.budget*100)*factor,jobs:[],used:0,cost:0};
          if (budget) {
            plan.budgetStamp=budget.stamp;
            plan.budget=weekly?budget.weekLeft:budget.dayLeft;
          }
          for (const item of reserved) {
            // Confirmed costs were already deducted from the live balance.
            if (budget && task(item.id).launched) {
              item.estimate??=item.cost;
              item.cost=0;
              item.accounted=true;
            } else if (budget) {
              item.estimate??=item.cost;
              item.cost=budget.remaining(item.id,item.estimate);
              delete item.accounted;
            } else if (item.adjustedForSpend) {
              const old=task(item.id),record=p.allocate && old.launched && result(old);
              item.cost=record?.actual!=null?Math.ceil(record.actual):item.estimate;
              delete item.accounted;
              delete item.adjustedForSpend;
            }
            if (budget) item.adjustedForSpend=true;
            plan.jobs.push(item);
            plan.used+=item.minutes;
            plan.cost+=item.cost;
          }
          let allocation;
          const score=e=>adjustment?e.score:e.baseScore??e.score;
          const ordered=queue.slice().sort((a,b)=>Number(b.state==='doing')-Number(a.state==='doing') ||
            compare(a,b,ids) ||
            score(estimates.get(b.id))-score(estimates.get(a.id)));
          for (const r of ordered) {
            if (taken.has(r.id) || (allowed && !allowed.has(r.id))) continue;
            const e=estimates.get(r.id);
            if (e.trial || e.hold || budget?.blocked || (only && only!==r.id)) continue;
            if (r.state==='todo' && allocation===undefined) allocation=roi?.allocate(p,plan,queue,estimates)||null;
            const cost=budget?budget.remaining(r.id,e.cost):e.cost;
            if (plan.used+e.minutes>plan.minutes || plan.cost+cost>plan.budget) continue;
            if (weekly && p.daily && (e.minutes>p.minutes || cost>Math.round(p.budget*100))) continue;
            if (allocation && !allocation({...e,cost})) continue;
            plan.jobs.push({id:r.id,title:name(JSON.parse(r.seed)),score:score(e),minutes:e.minutes,cost,
              ...(budget?{adjustedForSpend:true,estimate:e.cost}:{})});
            plan.used+=e.minutes;
            plan.cost+=cost;
          }
          if (!old || plan.jobs.length || rebuild || reflow) run('INSERT OR REPLACE INTO planner_periods VALUES(?,?,?,?,?)',
            scope,cycle,start,Date.now(),JSON.stringify(plan));
        }
        if (weekly) allowed=new Set(plan.jobs.map(item=>item.id));
      }
    }
    function number(f,key,min,max,decimal=false) {
      const raw=f.get(key)||'';
      const n=Number(raw);
      if (!(decimal?/^\d+(\.\d{1,2})?$/:/^\d+$/).test(raw) || !Number.isFinite(n) || n<min || n>max)
        fail(400,'请按表单范围填写时间、难度和金额。');
      return decimal?Math.round(n*100):n;
    }
    function change(f) {
      const action=f.get('action'),p=config();
      if (f.get('planVersion')!==String(p.version)) fail(409,'计划设置已更新，请刷新后再操作。');
      if (action==='planConfig') {
        const next={version:p.version+1,mode:f.get('mode'),currency:(f.get('currency')||'').trim().toUpperCase(),
          hourly:number(f,'hourly',0,100000),growth:number(f,'growth',1,100),
          minutes:number(f,'minutes',15,1440),budget:number(f,'budget',0,10000000,true)/100};
        if (!Object.hasOwn(modes,next.mode) || !/^[A-Z]{3}$/.test(next.currency)) fail(400,'请选择排序偏好，并填写三位币种代码。');
        for (const k of ['enabled','daily','weekly','tracking']) next[k]=f.get(k)==='yes';
        roi?.configure(next,f);
        limits?.configure(next,f);
        trials?.configure(next,f);
        strategies?.configure(next,f);
        costs?.configure(next,f);
        strategies?.discovery?.withdraw(p,next);
        run('INSERT OR REPLACE INTO planner_config VALUES(?,?)',scope,JSON.stringify(next));
        return back;
      }
      if (!p.enabled) fail(409,'优先级排序已暂停。');
      if (strategies?.discovery && action==='planDiscovery') return strategies.discovery.change(p,f);
      if (action==='planRebuild') {
        ctx.refresh();
        schedule(p,true);
        return back;
      }
      const costAction=['planExpense','planSettle','planTimer','planAutoTotal'].includes(action);
      if (costs && action==='planSettle' && !f.has('id')) return costs.change(null,p,f);
      const row=task(f.get('id'));
      if (String(row.version)!==f.get('version')) fail(409,'任务状态已变化，请刷新。');
      if (strategies && action==='planLesson') return strategies.change(row,p,f);
      if (limits && action==='planResume') return limits.resume(row,p,f);
      if (costs && costAction) return costs.change(row,p,f);
      if (action==='planActual') {
        const old=row.launched && result(row);
        if (!old || !p.tracking || String(old.launched)!==f.get('launched')) fail(409,'没有对应的效果记录。');
        const actual=number(f,'actual',0,100000000,true);
        run('UPDATE planner_results SET actual=? WHERE scope=? AND task=? AND launched=?',actual,scope,row.id,row.launched);
        costs?.manual(row);
      } else {
        if (!launchable(row) || !['planEstimate','planReset'].includes(action)) fail(400,'仅未上线的待办和进行中任务可调整预估。');
        const current=inputFor(row.id),revision=current?.revision||0;
        if (f.get('estimateVersion')!==String(revision)) fail(409,'预估已更新，请刷新。');
        const spec=action==='planReset'?{}:{currency:p.currency,difficulty:number(f,'difficulty',1,5),
          minutes:number(f,'effort',1,10080),extra:number(f,'extra',0,10000000,true),
          traffic:f.get('traffic')?number(f,'traffic',0,100000000):null,
          income:f.get('income')?number(f,'income',0,100000000,true):null};
        run('INSERT OR REPLACE INTO planner_inputs VALUES(?,?,?,?)',scope,row.id,revision+1,JSON.stringify(spec));
      }
      return {query:'focus='+row.id+'&saved=1'};
    }
    const submit=(user,p,content)=>form(user,'admin/tasks',hiddenInput('planVersion',p.version)+content);
    const field=(k,label,val,min,max,step=1,optional=false)=>`<label>${label}<input type="number" name="${k}" min="${min}" max="${max}" step="${step}" value="${val??''}" ${optional?'placeholder="自动估算"':'required'}></label>`;
    const identity=r=>hiddenInput('id',r.id)+hiddenInput('version',r.version);
    const link=(r,label)=>'<a href="'+home+'?focus='+r.id+'">'+esc(label)+' →</a>';
    const costs=ctx.createCosts?.({...ctx,config,submit,identity,field,authorize:(id,ai,central)=>limits?.check(id,ai,central)});
    function evaluate(row,p) {
      const seed=JSON.parse(row.seed),current=estimate(row,p,ctx.capture(seed),ledger(today()-28*day),inputFor(row.id));
      return {estimate:current,stats:roi.match(p,seed,current)};
    }
    const trials=ctx.createTrials?.({...ctx,networkPackets:p=>portfolio?.packets(p)||[],config,costs,submit,identity,target,number,field,money,name,link,metrics,incomeNames,blocked:()=>limits.reason('',true),balance:p=>limits.balances(p)});
    const strategies=trials?.strategies;
    const limits=ctx.createLimits?.({...ctx,centralCap:p=>portfolio?.cap(p),recoveryBlock:(p,id)=>portfolio?.block(p,id),trials,config,submit,identity,number,field,money,target,costs,evaluate,name,link});
    const portfolio=ctx.createPortfolio?.({...ctx,config,limits,costs,discovery:strategies?.discovery,ledger,revenue,field,number,money,name,link,target,
      candidates:()=>queue.flatMap(row=>{
        const e=estimates.get(row.id);
        return row.state==='todo' && !e.trial && !e.hold && !e.mismatch?
          [{id:row.id,cost:e.cost,minutes:e.minutes,metric:e.key,score:e.score}]:[];
      }).slice(0,6)});
    const roi=ctx.createROI?.({...ctx,strategies,config,costs,limits,measure,metrics,incomeNames,name,money,target,link});
    function description(e) {
      return `<small>预计 28 天 · ${metrics[e.key]} ${e.visits==null?'待估':('+'+e.visits)} · 收入 ${e.income==null?'待估':'+'+money(e.income,e.currency)}
        · 难度 ${e.difficulty}/5 · ${e.minutes} 分钟 · 成本 ${money(e.cost,e.currency)}</small>${limits?.info(e)||''}${roi?.info(e)||''}${e.lesson?'<p>策略知识库 · '+esc(e.lesson)+'</p>':''}`;
    }
    function projection(user,row,e,p) {
      const current=inputFor(row.id),edit=JSON.parse(current?.spec||'{}'),same=edit.currency===p.currency;
      return `<strong>优先级 ${e.score} 分</strong>${description(e)}
        <details><summary>查看依据与调整预估</summary>
        <p>${metrics[e.key]}基数 ${e.volume??'暂无数据'} · ${e.trafficRule}<br>
          ${incomeNames[e.type]||'关键词无单独收入'}基数 ${money(e.base,e.currency)} · ${e.incomeRule}</p>
        ${e.mismatch?'<p>原报告币种不同，未自动换算。</p>':''}
        <small>上期为最近可用的完整 28 天。留空使用自动估算，填 0 表示不预期提升。调整后排序更新，已生成的计划可在计划页重新安排。</small>
        ${submit(user,p,identity(row)+hiddenInput('estimateVersion',current?.revision||0)+`<div class="tiles">
          ${field('traffic','预计新增'+metrics[e.key],edit.traffic,0,100000000,1,true)}
          ${field('income','预计新增收入（'+p.currency+'）',same && edit.income!=null?edit.income/100:null,0,100000000,0.01,true)}
          ${field('difficulty','执行难度（1 最易，5 最难）',e.difficulty,1,5)}
          ${field('effort','预计用时（分钟）',e.minutes,1,10080)}
          ${field('extra','额外支出（'+p.currency+'）',e.extra/100,0,10000000,0.01)}
        </div>${button('保存预估','planEstimate')}${button('恢复自动估算','planReset','class="secondary" formnovalidate')}`)}
        </details>`;
    }
    function measure(r,record) {
      const e=JSON.parse(record.estimate),after=JSON.parse(r.result);
      const delta=(x,y)=>Number.isFinite(x) && Number.isFinite(y)?y-x:null;
      const diff=delta(e.volume,traffic(after,e.key));
      const received=e.type==='tool'?after.conversion?.amounts?.[e.currency]??(after.conversion?.amounts?0:null):record.observed;
      return {e,diff,gain:delta(e.base,received)};
    }
    function outcome(r,record,p) {
      const {e,diff,gain}=measure(r,record);
      const display=(n,amount)=>n==null?'暂无可比数据':(n>0?'+':'')+(amount?money(n,e.currency):n);
      const line=(label,predicted,actual,amount=false)=>`<p><b>${label}</b>　预计 ${display(predicted,amount)} · 实际 ${display(actual,amount)}
        ${predicted>0 && actual!=null?' · 达成 '+(100*actual/predicted).toFixed(1)+'%':''}</p>`;
      const left=midnight(r.launched)+day;
      const status=r.state==='archived'?'任务已搁置，结果仅供参考。':
        today()<left+28*day?'最早 '+date(left+28*day)+' 可对比，搜索报表可能更晚。':'缺失数据不计作零。';
      return `<strong>预估与实绩 · 上线时 ${e.score} 分</strong>
        ${line(metrics[e.key],e.visits,diff)}
        ${line(incomeNames[e.type]||'收入',e.income,gain,true)}
        <small>预计成本 ${money(e.cost,e.currency)} · 实际成本 ${record.actual==null?'未登记':money(record.actual,e.currency)}</small>
        ${roi?.localOutcome(r,record,p)||''}
        <small>${status}${e.type && e.type!=='tool'?'账本观察期 '+date(left)+' 至 '+date(left+27*day)+'。':''}变化可能受其他任务和外部因素影响。</small>`;
    }
    function details(user,row) {
      const p=config();
      if (!p.enabled) return '';
      const estimate=estimates.get(row.id);
      let body=estimate?projection(user,row,estimate,p):'';
      const record=p.tracking && row.launched && result(row);
      if (record) {
        const {currency}=JSON.parse(record.estimate);
        body=outcome(row,record,p)+`<details><summary>登记实际成本</summary>
          ${costs?.active(p)?'<small>手动总额会优先于自动明细，可在任务账本中改回。</small>':''}
          ${submit(user,p,identity(row)+hiddenInput('launched',row.launched)+
            field('actual','含工时的实际总成本（'+currency+'）',record.actual==null?'':(record.actual/100).toFixed(2),0,100000000,0.01)+
            button('保存实际成本','planActual'))}</details>`;
      }
      body+=strategies?.details(user,row,p)||'';
      body+=trials?.details(row,p)||'';
      body+=limits?.details(user,row,p)||'';
      body+=costs?.details(user,p,row)||'';
      return body?'<div style="background:#edf6f1;padding:14px;border-radius:12px">'+body+'<a href="'+target+'">查看优化计划 →</a></div>':'';
    }

    function scheduleCard(row,title) {
      const data=JSON.parse(row.data),items=data.jobs.map(j=>({...j,state:task(j.id).state}));
      const count=items.filter(j=>['watch','done'].includes(j.state)).length;
      return `<article><strong>${title}</strong><small>${date(row.start)}${row.cycle==='weekly'?' 至 '+date(row.start+6*day):''} · UTC</small>
        <strong class="big">${count} / ${items.length} 已上线</strong>
        ${data.adjustment?'<small>已按 AI 调整后的优先级排期</small>':''}
        <small>${data.budgetStamp?'剩余额度内安排':'安排'} ${data.used} / ${data.minutes} 分钟 · ${money(data.cost,data.currency)} / ${money(data.budget,data.currency)}</small>
        ${data.cost>data.budget?'<small>已超出当前预算，暂停增加任务。</small>':''}
        ${data.buckets?.map(b=>'<small>'+esc(b.name)+' · 已安排 '+money(b.used,data.currency)+' / '+money(b.limit,data.currency)+'</small>').join('')||''}
        ${items.map((item,i)=>`<p>${i+1}. ${link(item,item.title)}
          <small>${states[item.state]} · ${item.score} 分 · ${item.minutes} 分钟 · ${item.accounted?'已上线，按账本核算':money(item.cost,data.currency)}</small></p>`).join('')||
          '<p>暂无可安排的任务，请检查待办、可用时间和预算。</p>'}</article>`;
    }
    function page(user,url) {
      const p=config();
      const check=(key,text)=>'<label><input type="checkbox" name="'+key+'" value="yes" '+(p[key]?'checked':'')+'> '+text+'</label>';
      const settings=`<details ${p.enabled?'':'open'}><summary>排序与计划设置</summary>
        ${submit(user,p,`<div class="tiles">${check('enabled','启用优先级排序')}${check('daily','自动生成每日计划')}
          ${check('weekly','自动生成每周计划')}${check('tracking','跟踪上线后的实际效果')}</div>
          <div class="tiles"><label>优化目标<select name="mode">${Object.entries(modes).map(([k,[v]])=>'<option value="'+k+'" '+(k===p.mode?'selected':'')+'>'+v+'</option>').join('')}</select></label>
          <label>统一币种<input name="currency" value="${p.currency}" required maxlength="3" pattern="[A-Za-z]{3}"></label>
          ${field('hourly','每小时人力成本',p.hourly,0,100000)}
          ${field('growth','预估增幅（%）',p.growth,1,100)}
          ${field('minutes','每天可用分钟',p.minutes,15,1440)}
          ${field('budget','每日总预算（含工时）',p.budget,0,10000000,.01)}</div>
          <p>排序为总开关。按 UTC 日期和周一生成计划，默认周预算按 5 个工作日计算，启用上限后改用自定周预算。两项同时开启时，今日任务从本周计划中选取。更换币种后请核对预算，原币种的手动金额不换算。</p>
          ${roi?.settings(p)||''}${costs?.settings(p)||''}${limits?.settings(p)||''}${trials?.settings(p)||''}${strategies?.settings(p)||''}
          ${button('保存计划设置','planConfig')}`)}
        </details>`;
      const [,flow,moneyPoints]=modes[p.mode];
      const guide=`<details><summary>如何排序与复盘</summary>
        <p>流量最多 ${flow} 分，收入最多 ${moneyPoints} 分，难度和成本各 10 分。流量分按预计增量 ÷（增量 + 10）计权，收入分按预计增量 ÷（增量 + 50）计权。每增加一级难度扣 2.5 分。成本分为 10 × 50 ÷（50 + 成本）。成本含分钟数折算的人工和额外支出。</p>
        <p>用最近可用的 28 天数据估算。关键词至少 50 次展示且点击率不足 3% 时按达到 3% 估算新增点击，其他流量和收入按设定的 ${p.growth}% 测算。点击、页面浏览和会话口径不同，不合并累计。没有依据的收益不加分。可在任务中修改预估。</p>
        <p>工具收入只计同意统计的访问首次使用工具后产生的关联首单净收款。全站按币种比较账本，不归给具体关键词。广告及联盟可能延迟。预估不保证收益。启用跟踪后，新上线的任务锁定预估，跳过上线日，等待各来源满 28 天。不能把多个任务的全站变化相加。</p>
        <p>计划优先续做进行中的工作，再按分数选择能放进剩余时间和预算的任务。每个周期保留生成时的安排，任务状态实时更新。重新安排会保留已上线任务的时间与成本。已有上线记录的计划若与新币种不一致，保留原安排至当前周期结束。</p></details>`;
      const header=`<a href="${home}">← 返回任务列表</a><h2>任务优先级与优化计划</h2>
        <p>${p.enabled?modes[p.mode][0]+' · 每日 '+p.minutes+' 分钟 · 预算 '+p.currency+' '+p.budget:
          '当前已关闭。可使用现有报告在本地估算，不会调用 AI、自动改页或发布。'}</p>`;
      if (!p.enabled) return header+settings+guide;
      if (roi?.active(p) && url.searchParams.has('returns')) return roi.review(url);
      const planned=['daily','weekly'].filter(k=>p[k]).map(k=>{
        const row=period(k,k==='daily'?today():monday(today()));
        return row?scheduleCard(row,cycles[k]):'';
      }).join('');
      const limit=10,index=Math.max(0,Math.min(Math.ceil(queue.length/limit)-1,parseInt(url.searchParams.get('p'),10)||0));
      const turn=n=>target+'&p='+n;
      const history=all('SELECT * FROM planner_periods WHERE scope=? ORDER BY start DESC,cycle LIMIT 16',scope)
        .filter(r=>r.start!==(r.cycle==='daily'?today():monday(today())));
      const tracked=p.tracking?all(`SELECT t.* FROM planner_results r JOIN optimization_tasks t
        ON r.scope=t.scope AND t.id=r.task AND t.launched=r.launched
        WHERE r.scope=? ORDER BY r.launched DESC LIMIT 12`,scope):[];
      return header+settings+guide+(portfolio?.banner(p)||'')+(limits?.panel(p)||'')+(trials?.panel(p)||'')+(strategies?.panel(p)||'')+(strategies?.discovery?.panel(user,p)||'')+(costs?.panel(user,p)||'')+(roi?.panel(p)||'')+`<div class="tiles">${planned}</div>
        ${planned?submit(user,p,button('重新安排当前计划','planRebuild','class="secondary"')):''}
        ${history.length?'<details><summary>近期计划</summary>'+history.map(r=>scheduleCard(r,r.cycle==='daily'?'日计划':'周计划')).join('')+'</details>':''}
        <h2>优先处理 · ${queue.length} 项</h2>
        ${queue.slice(index*limit,index*limit+limit).map((r,i)=>{
          const seed=JSON.parse(r.seed),e=estimates.get(r.id);
          return `<article data-priority="${r.id}"><small>第 ${index*limit+i+1} 位 · ${states[r.state]} · ${seed.report?'AI 运营建议':'优化建议'}</small>
            <strong>${e.score} 分　${link(r,name(seed))}</strong>${description(e)}</article>`;
        }).join('')||'<p>暂时没有待处理或进行中的任务。</p>'}
        <nav>${index?'<a href="'+turn(index-1)+'">上一页</a>':''}${(index+1)*limit<queue.length?'<a href="'+turn(index+1)+'">下一页</a>':''}</nav>
        ${p.tracking?'<h2>近期效果</h2>'+(tracked.map(r=>'<article>'+link(r,name(JSON.parse(r.seed)))+' · '+states[r.state]+'<br>'+outcome(r,result(r),p)+'</article>').join('')||
          '<p>下一次记录上线时将保存预估。已上线的历史任务仍可在原任务中查看对比。</p>'):''}`;
    }
    return {portfolio,strategies,trials,enabled,tracking,refresh,list,record,details,change,page,roi,costs,limits};
  };
})(typeof window!=='undefined'?window:globalThis);
