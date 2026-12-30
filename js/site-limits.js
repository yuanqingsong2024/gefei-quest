// Optional private module. Caps are never written by the AI. Ledger amounts use millionths.
(function(global) {
  global.QuestSiteLimits=function limits(ctx) {
    const {db,one,run,all,scope,config,field,number,submit,button,identity,hiddenInput,fail,esc,when,digest,money,
      costs,target,home,site,notify}=ctx;
    const day=86400000,unit=10000;
    const enabled=p=>!!(costs.active(p) && p.limits);
    const date=t=>new Date(t).toISOString().slice(0,10);
    db.exec(`CREATE TABLE IF NOT EXISTS budget_events(scope TEXT,key TEXT,created INTEGER,message TEXT,PRIMARY KEY(scope,key));
      CREATE TABLE IF NOT EXISTS budget_release(scope TEXT,task TEXT,evidence TEXT,PRIMARY KEY(scope,task));
      CREATE INDEX IF NOT EXISTS cost_window ON cost_entries(scope,created);`);
    function configure(p,f) {
      if (!p.roi || f.get('costs')!=='yes' || f.get('limits')!=='yes') return;
      p.limits=true;
      p.weekCap=number(f,'weekCap',0,100000000,true);
      p.monthCap=number(f,'monthCap',0,100000000,true);
      p.warnAt=number(f,'warnAt',1,100);
      p.aiReserve=number(f,'aiReserve',0.01,1000000,true);
      p.minCases=number(f,'minCases',2,20);
      const floor=f.get('roiFloor');
      if (!/^-?\d{1,4}$/.test(floor) || +floor < -100 || +floor>1000) fail(400,'请填写 -100 到 1000 之间的整数回报率。');
      p.roiFloor=+floor;
      for (const k of ['stopLoss','pauseLow','profitFirst']) p[k]=f.get(k)==='yes';
    }
    function settings(p) {
      const check=(k,title)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+(p[k]?'checked':'')+'> '+title+'</label>';
      return `<article><strong>预算上限、预警与自动止损</strong>
        <div class="tiles">${check('limits','启用预算上限与提醒')}${check('stopLoss','到达上限自动止损')}
        ${check('pauseLow','暂停低收益待办')}${check('profitFirst','优先安排高收益待办')}</div>
        <small>需启用任务账本。日上限沿用上方每日总预算。按 UTC 日、周一和自然月核算，填 0 表示不再新增投入。AI 只能在剩余额度内分配。</small>
        <div class="tiles">
          ${field('weekCap','每周上限',p.weekCap==null?Math.round(p.budget*500)/100:p.weekCap/100,0,1e8,.01)}
          ${field('monthCap','每月上限',p.monthCap==null?Math.min(1e8,Math.round(p.budget*2200)/100):p.monthCap/100,0,1e8,.01)}
          ${field('warnAt','预警使用率（%）',p.warnAt??80,1,100)}
          ${field('aiReserve','每次 AI 请求预留',p.aiReserve==null?1:p.aiReserve/100,.01,1e6,.01)}
          ${field('minCases','最少同类样本',p.minCases??3,2,20)}
          ${field('roiFloor','暂停阈值 ROI（%）',p.roiFloor??0,-100,1000)}
        </div>
        <small>达到任一上限后，止损会拦截新开工、继续计时、AI 请求与预约发布。已有计时和实际支出仍记账。预留额不限制服务商最终收费。启用止损时须开启 AI 费用记录才能调用 AI。</small>
        <p>同类净 ROI 中位数低于阈值才暂停待办。可在任务详情恢复。高收益优先按正回报、净收益和任务分数排序。两项都可在本地运行，不会自动授权 AI。</p></article>`;
    }
    function event(key,text) {
      if (run('INSERT OR IGNORE INTO budget_events VALUES(?,?,?,?)',scope,key,Date.now(),text).changes)
        notify?.('budgetAlert',key,text,target);
    }
    function tally(p,periods,since,now,through=now) {
      // A manual total replaces every component of that launch and is booked on the launch day.
      const manual=all(`SELECT r.launched,r.actual FROM planner_results r
        LEFT JOIN cost_books b ON b.scope=r.scope AND b.task=r.task AND b.launched=r.launched
        WHERE r.scope=? AND r.launched BETWEEN ? AND ? AND r.actual IS NOT NULL
        AND (b.id IS NULL OR b.manual=1) AND json_extract(r.estimate,'$.currency')=?`,scope,since,through,p.currency);
      for (const r of manual) for (const x of periods)
        if (r.launched>=x.start) x.spent+=Math.round(r.actual*unit);
      const entries=all(`SELECT e.kind,e.status,e.amount,e.created,e.stop,e.hourly FROM cost_entries e
        JOIN cost_books b ON b.id=e.book AND b.scope=e.scope
        WHERE e.scope=? AND b.currency=? AND b.manual=0 AND e.created<=?
        AND (e.created>=? OR (e.kind='labor' AND (e.stop IS NULL OR e.stop>=?)))`,scope,p.currency,through,since,since);
      for (const r of entries) for (const x of periods) {
        if (r.kind==='labor') {
          const duration=Math.max(0,Math.min(now,x.end,r.stop??now)-Math.max(x.start,r.created));
          x.spent+=Math.round(duration*r.hourly*1000000/3600000);
        } else if (r.created>=x.start) {
          if (r.amount==null || r.status==='estimated') x.held+=Math.max(r.amount||0,p.aiReserve*unit);
          else x.spent+=r.amount;
        }
      }
    }
    function spending(p,start,end) {
      const x={start,end,spent:0,held:0};
      tally(p,[x],start,end,end-1);
      return x.held?null:x.spent/unit;
    }
    function balances(p,id,localOnly=false) {
      const now=Date.now(),d=Math.floor(now/day)*day,t=new Date(d);
      const w=d-((t.getUTCDay()+6)%7)*day,m=Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),1);
      const periods=[['今日',d,d+day,Math.min(Math.round(p.budget*100),localOnly?Infinity:ctx.centralCap?.(p)??Infinity)],['本周',w,w+7*day,p.weekCap],
        ['本月',m,Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,1),p.monthCap]]
        .map(([label,start,end,cap])=>({label,start,end,cap,spent:0,held:0}));
      const since=Math.min(w,m);
      tally(p,periods,since,now);
      const reserved=ctx.trials?.reserved(p,id)||0;
      for (const x of periods) {
        x.held+=reserved;
        const used=x.spent+x.held;
        x.left=Math.max(0,Math.floor((x.cap*unit-used)/unit));
        x.level=used>=x.cap*unit?'到达上限':used*100>=x.cap*unit*p.warnAt?'已达预警线':'正常';
        if (x.level!=='正常') {
          const msg=x.label+'预算'+x.level+' · 已用及预留 '+money(used/unit,p.currency)+' / '+money(x.cap,p.currency);
          event([p.currency,x.label,x.start,x.level].join('/'),msg);
        }
      }
      const exhausted=periods.filter(x=>x.level==='到达上限');
      const [daily,weekly,monthly]=periods;
      return {periods,dayLeft:Math.min(daily.left,weekly.left,monthly.left),weekLeft:Math.min(weekly.left,monthly.left),
        reason:exhausted.length?exhausted.map(x=>x.label).join('、')+'预算已用尽':'',date:d};
    }
    const held=new Map();
    const evidenceOf=(p,s)=>digest(JSON.stringify([p.currency,p.roiFloor,s.group,s.count,s.roiPct,s.actualCost,s.incomeDelta]));
    function decide(p,row,e,s,released) {
      held.delete(row.id);
      if (e.trial) return;
      const lock=ctx.trials?.lock(p,row);
      if (lock) {
        if (s) lock.evidence=evidenceOf(p,s);
        e.hold=lock.reason;
        held.set(row.id,lock);
        return;
      }
      if (row.state!=='todo' || e.mismatch || !s || s.count<p.minCases || s.roiPct==null) return;
      if (p.profitFirst && s.roiPct>0 && s.netGain>0) e.profit=s;
      if (!p.pauseLow || s.roiPct>=p.roiFloor) return;
      const evidence=evidenceOf(p,s);
      if (released===evidence) { e.released=ctx.trials?.restored(row.id)?'自动':'手动'; return; }
      e.hold='同类 '+s.count+' 项的 ROI 中位数 '+s.roiPct+'%，低于 '+p.roiFloor+'%';
      held.set(row.id,{evidence,reason:e.hold,stats:s});
    }
    function recheck(id,p) {
      if (!id || !p.pauseLow) return;
      const row=ctx.task(id);
      if (row.state!=='todo') { held.delete(id); return; }
      const {estimate,stats}=ctx.evaluate(row,p);
      const released=one('SELECT evidence FROM budget_release WHERE scope=? AND task=?',scope,id);
      decide(p,row,estimate,stats,released?.evidence);
    }
    function assess(p,queue,estimates,groups,keyFor,samples) {
      held.clear();
      if (!enabled(p)) return;
      const byGroup=new Map(groups.map(g=>[g.group,g]));
      const groupFor=(row,e)=>byGroup.get(keyFor(JSON.parse(row.seed),e));
      ctx.trials?.settle(p,samples,row=>{
        const s=groupFor(row,estimates.get(row.id));
        return s && evidenceOf(p,s);
      });
      ctx.trials?.strategies?.refresh(p,samples,queue,estimates,keyFor,byGroup);
      const released=new Map(all('SELECT * FROM budget_release WHERE scope=?',scope).map(r=>[r.task,r.evidence]));
      for (const row of queue) {
        const e=estimates.get(row.id);
        if (row.state!=='todo') continue;
        const s=groupFor(row,e);
        decide(p,row,e,s,released.get(row.id));
      }
      ctx.trials?.review(p,held);
    }
    function reason(id,ai=false,localOnly=false) {
      const p=config();
      if (enabled(p)) costs.ingest(p);
      const blockTest=!localOnly && ctx.recoveryBlock?.(p,id);
      if (blockTest) return blockTest;
      if (id && JSON.parse(ctx.task(id).seed).trial) {
        const block=ctx.trials?.block(p,id,ai)??'复测模块已关闭';
        if (block) return block;
      }
      if (!enabled(p)) return '';
      recheck(id,p);
      if (p.pauseLow && held.has(id)) return '待办已暂停 · '+held.get(id).reason;
      if (!p.stopLoss) return '';
      const s=balances(p,id,localOnly);
      if (s.reason) return s.reason+'，已自动止损';
      if (ai && !p.meter) return '止损已开启，请先启用 AI 费用记录';
      if (ai && s.dayLeft<p.aiReserve) return '余额不足以预留一次 AI 请求费用';
      if (ai && id) {
        const book=one('SELECT currency,launched FROM cost_books WHERE scope=? AND task=? ORDER BY cycle DESC LIMIT 1',scope,id);
        if (book && !book.launched && book.currency!==p.currency) return '任务币种与预算不同';
      }
      return '';
    }
    function check(id,ai=false,localOnly=false) {
      const message=reason(id,ai,localOnly);
      if (message) fail(409,message+'。请在优化计划中查看。');
    }
    function planning(p,queue,estimates) {
      if (!enabled(p)) return null;
      const {dayLeft,weekLeft,date,reason}=balances(p);
      // Only reserve the unfinished portion of a task. Its booked costs already reduced the balances.
      const paid=new Map();
      for (const r of all(`SELECT b.task,e.amount,e.kind,e.created,e.hourly,e.status FROM cost_books b
        JOIN cost_entries e ON b.id=e.book AND b.scope=e.scope JOIN optimization_tasks t ON b.task=t.id AND b.scope=t.scope
        WHERE b.scope=? AND b.currency=? AND b.launched IS NULL AND t.state IN ('todo','doing')`,scope,p.currency)) {
        let amount=r.amount;
        if (r.status==='running') amount=Math.round(Math.max(0,Date.now()-r.created)*r.hourly*1000000/3600000);
        else if (amount==null || r.status==='estimated') amount=Math.max(amount||0,p.aiReserve*unit);
        paid.set(r.task,(paid.get(r.task)||0)+amount);
      }
      const remaining=(id,cost)=>Math.max(0,cost-Math.floor((paid.get(id)||0)/unit));
      const stamp=digest(JSON.stringify([p.version,date,dayLeft,weekLeft,reason,queue.map(r=>{
        const e=estimates.get(r.id);
        return [r.id,r.state,e.hold,e.profit?.roiPct,e.profit?.netGain,e.cost,e.minutes,remaining(r.id,e.cost)];
      })]));
      return {dayLeft,weekLeft,stamp,remaining,blocked:!!reason};
    }
    function compare(a,b) {
      return Number(!!a.hold)-Number(!!b.hold) || (b.profit?.roiPct||0)-(a.profit?.roiPct||0) ||
        (b.profit?.netGain||0)-(a.profit?.netGain||0);
    }
    function resume(row,p,f) {
      if (enabled(p)) recheck(row.id,p);
      const h=held.get(row.id);
      if (!enabled(p) || !p.pauseLow || !h || h.locked || row.state!=='todo' || f.get('evidence')!==h.evidence)
        fail(409,'暂停依据已更新，请刷新。');
      run('INSERT OR REPLACE INTO budget_release VALUES(?,?,?)',scope,row.id,h.evidence);
      ctx.trials?.manual(row.id);
      held.delete(row.id);
      return {query:'focus='+row.id+'&saved=1'};
    }
    function details(user,row,p) {
      const h=held.get(row.id);
      if (!enabled(p) || !p.pauseLow || !h || h.locked) return '';
      return submit(user,p,identity(row)+hiddenInput('evidence',h.evidence)+button('恢复此待办','planResume','class="secondary"'))+
        '<small>同一组证据下不再暂停此项。预算止损仍然有效。</small>';
    }
    function info(e) {
      if (e.hold) return '<p><strong>已暂停</strong> · '+esc(e.hold)+'</p>';
      if (e.released) return '<small>已'+e.released+'恢复 · 本轮不再暂停</small>';
      return e.profit?'<p>高收益优先 · 同类 ROI '+e.profit.roiPct+'% · 净收益中位数 '+e.currency+' '+e.profit.netGain+'</p>':'';
    }
    function notice() {
      const p=config();
      if (!enabled(p)) return '';
      const s=balances(p),hit=s.periods.filter(x=>x.level!=='正常');
      if (!hit.length && !held.size) return '';
      const summary=hit.map(x=>x.label+x.level).join(' · ');
      return `<article><strong>${p.stopLoss && s.reason?'自动止损中':'预算与止损'}</strong>
        <p>${summary}${held.size?'　已暂停 '+held.size+' 项低收益待办':''}</p>
        <a href="${target}">查看预算和暂停原因 →</a></article>`;
    }
    function panel(p) {
      if (!enabled(p)) return '';
      const s=balances(p),fmt=n=>money(n,p.currency);
      const history=all('SELECT created,message FROM budget_events WHERE scope=? ORDER BY created DESC,rowid DESC LIMIT 9',scope);
      return `<section data-budget><h2>预算与止损</h2>
        <p>${p.stopLoss?(s.reason?'自动止损中 · '+s.reason:'自动止损已开启'):'仅限制排期，未开启预算止损'} · 低收益暂停 ${held.size} 项
          · 今日可用 ${fmt(s.dayLeft)}</p>
        <div class="tiles">${s.periods.map(x=>`<article><strong>${x.label} · ${x.level}</strong>
          <p>已用 ${fmt(x.spent/unit)} / ${fmt(x.cap)}</p>
          ${x.spent>x.cap*unit?'<strong style="color:#aa450f">超支 '+fmt(x.spent/unit-x.cap)+'</strong>':''}
          <progress style="width:100%;accent-color:${x.level==='正常'?'#126651':'#aa450f'}" max="${x.cap||1}" value="${x.cap?Math.min(x.cap,(x.spent+x.held)/unit):1}"></progress>
          <small>${ctx.trials?'费用与复测预留':'待核对预留'} ${fmt(x.held/unit)} · 剩余 ${fmt(x.left)}<br>${date(x.end)} UTC 重置</small></article>`).join('')}</div>
        <small>按已确认成本和待核对预留判断，${p.warnAt}% 提醒。手动总额在上线日替代本轮明细。${site.admin.reports?'<a href="'+home+'?reports=1">订阅预算邮件 →</a>':''}</small>
        ${held.size?'<details><summary>查看暂停待办与恢复入口</summary>'+[...held].map(([id,h])=>{
          const r=ctx.task(id);
          return '<p>'+ctx.link(r,ctx.name(JSON.parse(r.seed)))+'<small>'+esc(h.reason)+'</small></p>';
        }).join('')+'</details>':''}
        ${history.length?'<details><summary>最近预算预警</summary>'+history.map(h=>'<p>'+when(h.created)+' UTC · '+esc(h.message)+'</p>').join('')+'</details>':''}</section>`;
    }
    return {spending,balances,notice,paused:id=>enabled(config()) && held.has(id),configure,settings,assess,planning,check,reason,enabled,compare,resume,details,info,panel};
  };
})(typeof window!=='undefined'?window:globalThis);
