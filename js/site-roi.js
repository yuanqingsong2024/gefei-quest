// Optional private extension. The model receives aggregate observations, never tasks or identifiers.
(function(global) {
  global.QuestSiteROI=function returns(ctx) {
    const {db,one,run,all,scope,digest,config,measure,metrics,incomeNames,name,money,target,link,
      fail,esc,hiddenInput,refresh,when}=ctx;
    const {disabled,endpoint,model,key,send}=aiClient(ctx);
    const provider=disabled?'':digest(JSON.stringify([endpoint.href,model]));
    const source=disabled || endpoint.host+' · '+model;
    const day=86400000,today=()=>Math.floor(Date.now()/day)*day;
    const reviewURL=target+'&returns=1';
    const round=n=>Math.round(n*100)/100;
    const signed=n=>(n>0?'+':'')+round(n);
    const allocating=p=>!!(ctx.costs?.active(p) && p.allocate && p.adapt);
    const active=p=>!!(p.enabled && p.tracking && p.roi);
    const authorized=p=>active(p) && !disabled && p.adjust===provider;
    const labels={search:'搜索优化',usage:'工具使用',income:'收入转化',site:'全站流量'};
    const history=()=>all(`SELECT t.id,t.seed,t.result,t.state,r.launched,r.actual,r.observed,r.estimate
      FROM planner_results r JOIN optimization_tasks t ON t.id=r.task AND t.scope=r.scope AND t.launched=r.launched
      WHERE r.scope=? ORDER BY r.launched DESC,t.id`,scope);
    db.exec(`CREATE TABLE IF NOT EXISTS roi_decisions(
      scope TEXT,day INTEGER,stamp TEXT,state TEXT,created INTEGER,policy TEXT,PRIMARY KEY(scope,day));`);
    run("UPDATE roi_decisions SET state='interrupted' WHERE scope=? AND state='pending'",scope);
    const latest=()=>one('SELECT * FROM roi_decisions WHERE scope=? ORDER BY day DESC LIMIT 1',scope);
    let summary=[],samples=[],status='',pending=null;
    function configure(p,f) {
      p.roi=f.get('roi')==='yes';
      if (!p.enabled || !p.tracking) p.roi=false;
      if (f.get('adjust')!=='yes' || !p.roi) return;
      if (disabled || f.get('roiProvider')!==provider) fail(409,'请核对 AI 接口和模型，刷新后再授权。');
      p.adjust=provider;
      p.adapt=f.get('adapt')==='yes' && (p.daily || p.weekly);
    }
    function settings(p) {
      const check=(k,title,on,block=false)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+
        (block?'disabled':on?'checked':'')+'> '+title+'</label>';
      return `<article><strong>历史投入产出与 AI 调整</strong>${hiddenInput('roiProvider',provider)}
        <div class="tiles">${check('roi','本地计算投入产出比',active(p))}
        ${check('adjust','允许 AI 调整待办分数',authorized(p),!!disabled)}
        ${check('adapt','按调整后的分数重排计划',authorized(p) && p.adapt,!!disabled)}</div>
        <small>需先开启排序和效果跟踪。可仅计算 ROI，无需 AI。重排还需勾选 AI 调分和相应的日、周计划。</small>
        <p>${esc(source)}</p>
        <small>授权后发送同类任务的样本数、币种、流量变化、收入增量、实际成本及回报汇总。不会发送任务名、搜索词、备注或订单。每个 UTC 日最多一次，可能收费。</small>
        ${p.adjust && !authorized(p)?'<p>AI 已暂停。请核对服务商和模型，重新授权。</p>':''}</article>`;
    }
    function category(seed,e) {
      if (e.key==='clicks' || seed.seo || seed.signal?.rank) return 'search';
      if (seed.signal?.currency || /退款|付费|收入|变现|转化/.test(seed.goal)) return 'income';
      return seed.tool?'usage':'site';
    }
    const groupKey=(s,e)=>[category(s,e),e.key,e.type && e.base!=null?e.type:'none'].join('/');
    function observation(row,record) {
      const {e,diff,gain}=measure(row,record);
      const cost=record.actual,seed=JSON.parse(row.seed);
      const mature=midnight(record.launched)+29*day<=today();
      const valid=mature && cost>0 && gain!=null && !e.mismatch;
      const ratio=valid?gain/cost:null,roi=valid?100*(gain-cost)/cost:null;
      let reason=!mature?'等待 28 天观察期':cost==null?'请登记实际成本':cost===0?'成本为零，无法计算比率':
        e.mismatch?'币种不符':gain==null?'缺少可比收入':'';
      const unit=mature && cost>0 && diff>0?cost/diff:null;
      return {row,seed,e,diff,gain,cost,roi,ratio,unit,reason,mature,group:groupKey(seed,e)};
    }
    const midnight=t=>Math.floor(t/day)*day;
    function explain(o) {
      const {e,gain,cost,roi,ratio,unit,reason}=o;
      if (!o.mature) return '<p>ROI 待观察期结束后计算。</p>';
      const value=roi==null?'ROI 暂不可算 · '+reason:'ROI '+signed(roi)+'% · 收入增量 / 成本 '+ratio.toFixed(2)+' 倍';
      return `<p><strong>${value}</strong></p>
        <small>${roi!=null?'扣除投入后 '+money(gain-cost,e.currency)+' · ':''}${unit==null?'无可比的正流量增量或成本尚不可用':'每新增一次'+metrics[e.key]+'的成本 '+(unit<1?'低于 '+money(1,e.currency):money(unit,e.currency))}</small>`;
    }
    // Two simultaneous changes can observe the same receipts or visits. Exclude both from learning.
    function overlap(a,b) {
      const type=a.e.type,other=b.e.type;
      if (a.e.key===b.e.key && (a.e.key==='sessions' || a.e.key==='clicks' && a.seed.keyword===b.seed.keyword)) return true;
      if (!type || !other) return !type && !other && a.seed.keyword===b.seed.keyword;
      if (type==='total' || other==='total') return true;
      if (type==='tool' && other==='tool') return a.seed.tool===b.seed.tool;
      return type===other || ['orders','tool'].includes(type) && ['orders','tool'].includes(other);
    }
    const median=values=>{
      const a=values.sort((x,y)=>x-y),i=Math.floor(a.length/2);
      return round(a.length%2?a[i]:(a[i-1]+a[i])/2);
    };
    function dataset(p) {
      const rows=history().map(row=>observation(row,row)),groups=new Map();
      for (let i=0;i<rows.length;i++) {
        const o=rows[i];
        if (o.e.currency!==p.currency) o.skip='不在当前币种';
        else if (o.row.state==='archived') o.skip='已搁置';
        else if (!o.mature || !o.cost || o.e.mismatch || (o.e.type && o.e.base!=null && o.roi==null)) o.skip=o.reason;
        else if (o.diff==null) o.skip='缺少可比流量';
        if (o.e.currency===p.currency) {
          for (let j=i+1;j<rows.length;j++) {
            const other=rows[j];
            if (midnight(o.row.launched)-midnight(other.row.launched)>=28*day) break;
            if (other.e.currency===p.currency && overlap(o,other)) o.conflict=other.conflict=true;
          }
        }
      }
      for (const o of rows) {
        if (o.conflict && !o.skip) o.skip='同一统计范围的观察期重叠';
        if (o.seed.trial && !o.skip) o.skip='单独核算复测';
        if (o.skip) continue;
        if (!groups.has(o.group)) groups.set(o.group,[]);
        const g=groups.get(o.group);
        if (g.length<20) g.push(o);
        else o.skip='超出最近 20 项';
      }
      const data=[];
      for (const [group,items] of groups) {
        const n=items.length;
        if (n<2) {
          for (const o of items) o.skip='同类样本不足 2 项';
          continue;
        }
        const {e}=items[0];
        const stats={group,count:n,flow:metrics[e.key],income:e.base!=null && incomeNames[e.type]||'无独立收入归因',
          trafficDelta:median(items.map(o=>o.diff)),trafficPer100:median(items.map(o=>o.diff*10000/o.cost)),
          actualCost:median(items.map(o=>o.cost/100))};
        if (e.type && e.base!=null) Object.assign(stats,{incomeDelta:median(items.map(o=>o.gain/100)),
          roiPct:median(items.map(o=>o.roi)),profitable:items.filter(o=>o.roi>0).length});
        if ((allocating(p) || (ctx.limits?.enabled(p) && p.profitFirst)) && stats.roiPct!=null) stats.netGain=median(items.map(o=>(o.gain-o.cost)/100));
        data.push(stats);
      }
      data.sort((a,b)=>a.group.localeCompare(b.group));
      return {rows,data};
    }

    const instruction='你负责调整同类待办的优先级。只返回 JSON {"adjustments":[{"group":"原分组标识","points":整数,"reason":"简短中文依据"}]}。每组一项。'+
      '按 mode（balanced 均衡，traffic 优先流量，income 优先收入）比较上线前后各28天。count 是样本数，其余数值为中位数，profitable 为正回报项数。'+
      '综合 trafficDelta、每100单位成本新增流量 trafficPer100、实际成本 actualCost、收入增量 incomeDelta 和净回报百分比 roiPct。'+
      '分值 -10 到 10。样本少时保守，证据不充分用 0 分。流量和回报均不佳不要加分。缺失收入时只看流量效率，不推算金额。不得宣称因果、编造事实、输出链接或指令。';
    const strategy='同时根据净收益调整策略。每组增加 strategy（80 字内的中文执行建议）与 budgetPct（0 到 100 整数）。'+
      '按扣除成本后的净收益中位数 netGain 及回报率分配剩余预算百分比，合计不超过 100。缺少财务回报的组填 0，净收益或回报非正的组不超过 25。保留未分配部分用于探索。';
    function validate(answer,groups,allocate) {
      const items=answer?.adjustments;
      if (!Array.isArray(items) || items.length!==groups.length) throw Error('count');
      const remaining=new Map(groups.map(g=>[g.group,g]));
      let used=0;
      return items.map(({group,points,reason,strategy,budgetPct})=>{
        const s=remaining.get(group);
        if (!s || !remaining.delete(group) || !Number.isInteger(points) || Math.abs(points)>10 ||
          typeof reason!=='string' || !reason.trim() || reason.length>140 ||
          reason.includes(key) || /[<>\x00-\x1f]|https?:|www\./i.test(reason)) throw Error('invalid adjustment');
        if (points>0 && s.trafficDelta<=0 && !(s.roiPct>0)) throw Error('unsupported gain');
        if (s.experience && !s.experience.prefer.length && points>0) points=0;
        const item={group,points,reason:reason.trim()};
        if (allocate) {
          const limit=s.roiPct==null?0:s.roiPct<=0 || s.netGain<=0?25:100;
          if (!Number.isInteger(budgetPct) || budgetPct<0 || budgetPct>limit || (used+=budgetPct)>100 ||
            typeof strategy!=='string' || !strategy.trim() || strategy.length>80 ||
            strategy.includes(key) || /[<>\x00-\x1f]|https?:|www\./i.test(strategy)) throw Error('invalid budget');
          if (s.experience) {
            const best=s.experience.prefer[0];
            strategy=best?'优先验证「'+best.action+'」':'避免重复亏损方案，先核对改进方向';
          }
          Object.assign(item,{strategy:strategy.trim(),budgetPct});
        }
        return item;
      });
    }
    const withLessons=(p,data)=>data.map(s=>{
      const experience=ctx.strategies?.guidance(p,s);
      return experience?{...s,experience}:s;
    });
    const fingerprint=(p,data)=>digest(JSON.stringify([provider,p.currency,p.mode,withLessons(p,data),...(allocating(p)?['budget']:[])]));
    async function analyze(p,groups,stamp,date) {
      let policy=null,state='failed';
      try {
        const evidence=withLessons(p,groups);
        const guide=evidence.some(s=>s.experience)?'按场景参考 experience，优先复用 prefer 中高净收益方案，避开 avoid 中的重复亏损方案。如果只有亏损经验，不加分。不得把复测收益再计入普通任务。':'';
        const res=await send(instruction+(allocating(p)?strategy:'')+guide,{currency:p.currency,mode:p.mode,groups:evidence});
        if (!res.ok) throw Error('provider');
        const choice=(await res.json()).choices?.[0],raw=choice?.message?.content;
        if (choice?.finish_reason!=='stop' || typeof raw!=='string' || raw.length>12000) throw Error('response');
        const parsed=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
        const approved=validate(parsed,evidence,allocating(p));
        const now=config();
        if (!authorized(now) || now.version!==p.version || fingerprint(now,dataset(now).data)!==stamp) state='discarded';
        else {
          state='ready';
          policy=JSON.stringify(approved);
        }
      } catch { /* Never include the provider response in errors or logs. */ }
      run('UPDATE roi_decisions SET state=?,policy=? WHERE scope=? AND day=? AND stamp=?',state,policy,scope,date,stamp);
      refresh();
    }
    function update(p,queue,estimates) {
      summary=[]; samples=[]; status='';
      if (!active(p)) return '';
      ({rows:samples,data:summary}=dataset(p));
      ctx.limits?.assess(p,queue,estimates,summary,groupKey,samples);
      if (!authorized(p)) {
        status='仅本地复盘，未启用 AI 调分。';
        return '';
      }
      const candidates=[];
      for (const r of queue) {
        const e=estimates.get(r.id);
        if (r.state!=='todo' || e.mismatch || e.trial || e.hold) continue;
        const group=groupKey(JSON.parse(r.seed),e);
        if (summary.some(s=>s.group===group)) candidates.push({id:r.id,e,group});
      }
      if (!candidates.length) {
        status=summary.length?'没有可匹配的待办，沿用原排序。':'暂无可比样本，沿用原排序。';
        return '';
      }
      const stamp=fingerprint(p,summary),last=latest(),date=today();
      if (last?.stamp!==stamp || last.state!=='ready') {
        const blocked=ctx.limits?.reason('',true);
        if (blocked) { status=blocked+'，暂用原分数。'; return ''; }
        if (!pending && last?.day!==date &&
          run("INSERT OR IGNORE INTO roi_decisions(scope,day,stamp,state,created) VALUES(?,?,?,'pending',?)",
            scope,date,stamp,Date.now()).changes) {
          pending=analyze(p,summary,stamp,date).catch(()=>{}).finally(()=>{pending=null;});
        }
        const reason={failed:'AI 调整失败',interrupted:'上次分析中断',discarded:'设置或数据变化，已丢弃旧结果'};
        status=pending && latest()?.state==='pending'?'AI 正在分析，暂用原分数。稍后刷新查看。':
          (reason[last?.state]||'汇总或设置已变化')+'，沿用原分数，最早下个 UTC 日重试。';
        return '';
      }
      const policy=new Map(JSON.parse(last.policy).map(item=>[item.group,item]));
      const changed=[];
      for (const {id,e,group} of candidates) {
        const item=policy.get(group);
        e.baseScore=e.score;
        e.score=round(Math.min(100,Math.max(0,e.score+item.points)));
        e.shift=round(e.score-e.baseScore);
        e.evidence=summary.find(s=>s.group===group);
        e.reason=item.reason;
        if (allocating(p)) {
          e.strategy=item.strategy;
          if (e.evidence.roiPct!=null) e.bucket={group,name:labels[group.split('/')[0]]+' · '+e.evidence.income,pct:item.budgetPct};
        }
        if (e.shift) changed.push([id,e.score]);
      }
      status='AI 已调整 '+changed.length+' 项待办 · '+when(last.created)+' · '+
        (p.adapt?'按新分数安排未开始任务。':'计划仍按原分数安排。');
      if (allocating(p) && candidates.some(c=>c.e.bucket))
        return digest(JSON.stringify([stamp,last.day,p.budget,p.minutes,p.daily,p.weekly,queue.map(r=>{
          const e=estimates.get(r.id);
          return [r.id,r.state,e.cost,e.minutes,e.score,e.bucket?.group];
        })]));
      return p.adapt && changed.length?digest(JSON.stringify([stamp,changed])):'';
    }
    // Split only the remaining plan, never initiate a payment or increase the site cap.
    function allocate(p,plan,queue,estimates) {
      if (!allocating(p)) return;
      const groups=new Map();
      for (const r of queue) {
        const b=estimates.get(r.id).bucket;
        if (b) groups.set(b.group,b);
      }
      if (!groups.size) return;
      const available=Math.max(0,plan.budget-plan.cost);
      let rest=available;
      const buckets=new Map();
      for (const {group,name,pct} of groups.values()) {
        const limit=Math.floor(available*pct/100);
        buckets.set(group,{name:name+' '+pct+'%',used:0,limit});
        rest-=limit;
      }
      buckets.set(undefined,{name:'其他与探索',used:0,limit:rest});
      plan.buckets=[...buckets.values()];
      return e=>{
        const bucket=buckets.get(e.bucket?.group);
        if (bucket.used+e.cost>bucket.limit) return false;
        bucket.used+=e.cost;
        return true;
      };
    }
    function info(e) {
      if (!e.evidence) return '';
      return `<p>原分数 ${e.baseScore} · AI ${signed(e.shift)} 分 · 同类 ${e.evidence.count} 项
        <small>${esc(e.reason)}</small>${e.strategy?'<small>建议 · '+esc(e.strategy)+'</small>':''}</p>`;
    }
    function panel(p) {
      if (!active(p)) return '';
      return `<article><strong>历史投入产出</strong><p>${esc(status)}</p>
        <small>${samples.filter(o=>!o.skip).length} / ${samples.length} 项可参与调分 · ${summary.length} 组 · ${p.currency}</small>
        ${summary.map(s=>`<p>${labels[s.group.split('/')[0]]} · ${s.count} 项 · ${s.income}
          <small>中位数 · ${s.flow} ${signed(s.trafficDelta)} · 每 100 ${p.currency} 新增 ${signed(s.trafficPer100)}
          <br>投入 ${p.currency} ${s.actualCost}${s.roiPct==null?'':' · 收入变化 '+p.currency+' '+signed(s.incomeDelta)+' · ROI '+signed(s.roiPct)+'%'}${s.netGain==null?'':' · 净收益 '+p.currency+' '+signed(s.netGain)}</small></p>`).join('')}
        ${allocating(p)?'<small>先扣除已安排的进行中和已上线任务，再按组分配剩余预算。未分配的部分留给其他任务。余额不足时可能留空。</small>':''}
        <a href="${reviewURL}">查看投入产出明细 →</a></article>`;
    }
    function review(url) {
      const limit=12,index=Math.max(0,Math.min(Math.ceil(samples.length/limit)-1,parseInt(url.searchParams.get('p'),10)||0));
      const turn=n=>reviewURL+'&p='+n;
      return `<a href="${target}">← 返回优化计划</a><h2>投入产出明细</h2>
        <p>比较上线前后各 28 天。ROI =（收入增量 − 实际总成本）÷ 实际总成本 × 100%。实际成本含工时和支出，点击任务名可登记。</p>
        <p>变化不代表因果。全站收入不能重复累计。按目标、流量指标与收入来源分组，每组取最近 20 项，至少 2 项。无收入基数的任务只比较流量效率。</p>
        ${samples.slice(index*limit,index*limit+limit).map(o=>`<article><strong>${link(o.row,name(o.seed))}</strong>
          <small>${when(o.row.launched)} · ${o.skip?'未参与 · '+o.skip:'可参与调分'}</small>
          <p>${metrics[o.e.key]} ${o.diff==null?'暂无':signed(o.diff)} · ${incomeNames[o.e.type]||'收入'}增量 ${o.gain==null?'暂无':money(o.gain,o.e.currency)}
          · 实际成本 ${o.cost==null?'未登记':money(o.cost,o.e.currency)}</p>${explain(o)}</article>`).join('')||
          '<p>暂无记录。开启效果跟踪后，记录任务上线并登记实际成本。</p>'}
        <nav>${index?'<a href="'+turn(index-1)+'">上一页</a>':''}${(index+1)*limit<samples.length?'<a href="'+turn(index+1)+'">下一页</a>':''}</nav>`;
    }
    const localOutcome=(r,record,p)=>active(p)?explain(observation(r,record)):'';
    const match=(p,seed,e)=>dataset(p).data.find(s=>s.group===groupKey(seed,e));
    return {match,configure,settings,update,allocate,info,panel,review,localOutcome,active,idle:()=>pending};
  };
})(typeof window!=='undefined'?window:globalThis);
