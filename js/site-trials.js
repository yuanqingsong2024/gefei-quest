// Opt-in private module. A trial has its own task, cost book and before/after observation.
(function(global) {
  global.QuestSiteTrials=function trials(ctx) {
    const {db,one,run,all,scope,costs,config,field,number,money,name,link,task,hiddenInput,esc,fail,digest}=ctx;
    const {disabled,endpoint,model,key,send}=aiClient(ctx);
    const provider=disabled?'':digest(JSON.stringify([endpoint.href,model]));
    const active=p=>!!(costs.active(p) && p.limits && p.pauseLow && p.reviewLow);
    const testing=p=>active(p) && p.stopLoss && p.autoTrial;
    const authorized=p=>testing(p) && p.meter && provider && p.trialAI===provider;
    const unit=10000;
    db.exec(`CREATE TABLE IF NOT EXISTS task_trials(
      scope TEXT,parent TEXT,round INTEGER,child TEXT UNIQUE,evidence TEXT,currency TEXT,
      cap INTEGER,goal INTEGER,rounds INTEGER,stats TEXT,state TEXT,created INTEGER,
      verdict TEXT DEFAULT '',outcome TEXT,advice TEXT DEFAULT '',PRIMARY KEY(scope,parent,round));
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_trial ON task_trials(scope) WHERE state='active';`);
    const current=()=>one("SELECT * FROM task_trials WHERE scope=? AND state='active'",scope);
    const last=id=>one('SELECT * FROM task_trials WHERE scope=? AND parent=? ORDER BY round DESC LIMIT 1',scope,id);
    const limit=(p,t)=>Math.min(p.trialCap,t.cap);
    const target=(p,t)=>Math.max(p.trialGoal,p.roiFloor,t?.goal||0);
    const remaining=(p,t)=>limit(p,t)*unit-costs.committed(t.child,p.aiReserve);
    const labels={active:'复测中',retry:'等待下一轮',passed:'达标待确认',restored:'已自动恢复',stopped:'已停止投入',manual:'已手动恢复'};
    let previews=[],waiting='';
    function configure(p,f) {
      if (!p.limits || !p.pauseLow || f.get('reviewLow')!=='yes') return;
      p.reviewLow=true;
      p.trialCap=number(f,'trialCap',.01,10000,true);
      p.trialRounds=number(f,'trialRounds',1,5);
      p.trialGoal=number(f,'trialGoal',0,1000);
      p.autoTrial=p.stopLoss && f.get('autoTrial')==='yes';
      p.autoRestore=p.autoTrial && f.get('autoRestore')==='yes';
      if (p.autoTrial && f.get('trialAI')==='yes') {
        if (!provider || f.get('trialProvider')!==provider || f.get('meter')!=='yes')
          fail(400,'请启用 AI 费用记录并核对复测服务商。');
        p.trialAI=provider;
      }
    }
    function settings(p) {
      const check=(k,label,on=p[k],off=false)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+
        (off?'disabled':on?'checked':'')+'> '+label+'</label>';
      return `<article><strong>低收益复盘与小额复测</strong>${hiddenInput('trialProvider',provider)}
        <div class="tiles">${check('reviewLow','自动复盘暂停待办')}${check('autoTrial','自动预留小额预算并建复测任务')}
          ${check('autoRestore','达标后自动恢复原待办')}${check('trialAI','允许 AI 提出复测建议',authorized(p),!!disabled)}</div>
        <small>先开启低收益暂停。仅复盘时使用本地数据。自动复测还需开启到达上限自动止损。每站同时只做一项。</small>
        <div class="tiles">${field('trialCap','每轮预算上限',p.trialCap==null?5:p.trialCap/100,.01,10000,.01)}
          ${field('trialRounds','最多轮数',p.trialRounds??2,1,5)}${field('trialGoal','恢复目标 ROI（%）',p.trialGoal??20,0,1000)}</div>
        <small>恢复目标不低于暂停阈值。每轮计入工时、AI 和其他支出。修改设置只能收紧已分配额度与轮数、提高目标。关闭自动复测可冻结新投入。</small>
        <p>${esc(disabled || endpoint.host+' · '+model)}</p>
        <small>可选 AI 需启用费用记录。每轮建任务时最多请求一次，只发送汇总指标和目标，可能收费。不会自动付款或发布。</small></article>`;
    }
    const catalog={
      traffic:{title:'只改页面标题，写清使用场景，对比搜索点击',links:'只调整相关工具的站内链接位置，对比页面浏览'},
      conversion:{example:'只在结果区增加付费示例，比较首单转化率',checkout:'只简化购买入口的文案，核对净收款'},
      efficiency:{faq:'复用现有模板，只改一个高频问题，记录节省的工时',benefits:'只调整付费服务的权益说明，对比每次访问的净收入'}
    };
    const strategies=ctx.createStrategies?.({...ctx,catalog});
    function diagnose(s,n,selected) {
      const weak=s.trafficDelta<=0,loss=s.incomeDelta<=0;
      const cause=weak?'流量没有增长，入口吸引力可能不足':loss?'流量增长未带来新增收入，可能存在转化阻力':
        s.roiPct<0?'收入增量未覆盖投入，可能是执行成本偏高':'已有正向收入，投入效率仍低于目标';
      const issue=weak?'traffic':loss?'conversion':'efficiency',options=catalog[issue];
      const id=Object.hasOwn(options,selected)?selected:Object.keys(options)[(n-1)%2];
      return {cause,issue,id,plan:options[id]+'。保持其他条件不变，对比前后各 28 天的收入增量与实际成本。'};
    }
    function proposal(p,parent,stats,round) {
      const initial=diagnose(stats,round);
      const choice=strategies?.choose(p,parent,stats.group,initial);
      if (!choice) return initial;
      if (choice.action) return {...initial,id:choice.id,choice,plan:choice.action+'。'+(choice.step?choice.step+'。':'')+'只改这一项，对比前后各 28 天的收入增量与实际成本。'};
      return {...diagnose(stats,round,choice.id),choice};
    }
    function reserved(p,id) {
      if (!testing(p)) return 0;
      const t=current();
      if (!t || t.child===id || t.currency!==p.currency || !['todo','doing'].includes(task(t.child).state)) return 0;
      return Math.max(0,remaining(p,t));
    }
    function block(p,id,ai) {
      const t=current();
      if (!testing(p) || !t || t.child!==id || t.currency!==p.currency || task(t.parent).state!=='todo')
        return '复测已暂停或结束，请检查开关、币种及原待办';
      if (!['todo','doing'].includes(task(id).state)) return '复测已进入观察或结束';
      const left=remaining(p,t);
      return left<=0?'本轮复测预算已用尽':ai && left<p.aiReserve*unit?'本轮复测余额不足以预留 AI 费用':'';
    }
    function restored(id) {
      return last(id)?.state==='restored';
    }
    function lock(p,row) {
      if (!active(p) || row.state!=='todo') return;
      const t=last(row.id);
      if (!t || t.state==='manual' || t.state==='restored') return;
      return {reason:labels[t.state]+' · '+(t.verdict||'请查看复测记录'),evidence:t.evidence,locked:t.state==='active'};
    }
    function manual(id) {
      run("UPDATE task_trials SET state='manual' WHERE scope=? AND parent=? AND round=?",scope,id,last(id)?.round??0);
    }

    function transaction(fn) {
      db.exec('SAVEPOINT trial_change');
      try { fn(); db.exec('RELEASE trial_change'); }
      catch (e) { db.exec('ROLLBACK TO trial_change; RELEASE trial_change'); throw e; }
    }
    function settle(p,samples,evidenceFor) {
      if (!active(p)) return;
      const t=current();
      if (!t) return;
      const child=task(t.child),parent=task(t.parent);
      const save=(state,verdict,outcome=null)=>state===t.state && verdict===t.verdict?null:run(`UPDATE task_trials SET state=?,verdict=?,outcome=?
        WHERE scope=? AND child=? AND state='active'`,state,verdict,outcome && JSON.stringify(outcome),scope,t.child);
      if (parent.state!=='todo' || child.state==='archived') return save('stopped','原待办已移出队列或复测已搁置');
      if (!testing(p) || p.currency!==t.currency) return;
      const o=samples.find(r=>r.row.id===t.child);
      if (o?.cost>limit(p,t) || remaining(p,t)<0) return save('stopped','本轮支出及预留已超过限额');
      if (!child.launched) return;
      if (!o) return save('stopped','未能记录独立上线基线，请人工核对');
      if (!o.mature) return save('active','等待上线后完整的 28 天');
      if (o.conflict) return save('stopped','同期改动重叠，无法单独归因');
      if (o.e.currency!==t.currency || o.roi==null || o.diff==null || o.cost<=0)
        return save('active','等待可比流量、收入和已核实的正成本');
      const stats={group:o.group,goal:target(p,t),flow:ctx.metrics[o.e.key],trafficDelta:o.diff,incomeDelta:o.gain/100,
        actualCost:o.cost/100,roiPct:Math.round(o.roi*100)/100,count:1};
      const pass=o.gain*100>=o.cost*(100+stats.goal),retry=t.round<Math.min(t.rounds,p.trialRounds);
      transaction(()=>{
        if (pass && p.autoRestore) {
          run('INSERT OR REPLACE INTO budget_release VALUES(?,?,?)',scope,t.parent,evidenceFor(parent)||t.evidence);
          save('restored','本轮达标，原待办已恢复排期资格',stats);
        } else if (pass) save('passed','本轮达标，请在原待办手动恢复',stats);
        else save(retry?'retry':'stopped',retry?'未达标，改用另一项调整':'已达轮数上限，未达标',stats);
      });
    }

    async function advise(p,id,stats,goal,round,experience) {
      let advice='';
      try {
        const res=await send('根据汇总数据给出一条可验证的亏损或低收益假设、一个低成本单变量改进和验证指标。'+
          '金额是主币单位，ROI 是百分比。不能断言因果或保证收益。'+
          (experience?'围绕 experience.selected 的既定方案细化验证方法，避开 avoid 中的做法。只返回 JSON {"id":"选定策略的 id","advice":"160 字内纯文本"}。':'只返回 JSON {"advice":"160 字内纯文本"}。'),
          {trial:true,stats,currency:p.currency,goal,round,experience},id);
        if (!res.ok) return;
        const result=JSON.parse((await res.json()).choices[0].message.content);
        if (experience && result.id!==experience.selected.id) return;
        const value=result.advice;
        if (typeof value==='string' && value.trim() && value.length<=160 && !/[<>\x00-\x1f]|https?:|www\./i.test(value)
            && !value.includes(key)) advice=value.trim();
      } catch { /* The local plan remains available and the ledger retains unknown fees. */ }
      finally {
        const now=config();
        if (now.version===p.version && authorized(now))
          run("UPDATE task_trials SET advice=? WHERE scope=? AND child=? AND state='active'",advice||'未获取有效建议，沿用本地方案。',scope,id);
      }
    }
    function create(p,parent,stats,evidence,previous,proposal) {
      const round=(previous?.round||0)+1,cap=previous?limit(p,previous):p.trialCap;
      const rounds=Math.min(p.trialRounds,previous?.rounds??5),goal=target(p,previous);
      if (ctx.balance(p).dayLeft<cap) {
        waiting='日、周或月余额不足以预留整轮预算，暂缓分配。';
        return;
      }
      const now=Date.now(),id=digest(JSON.stringify([scope,'trial',parent,round]));
      const seed=JSON.parse(task(parent).seed),{cause,plan,choice,id:strategy}=proposal;
      seed.strategy=strategy;
      seed.strategyIssue=proposal.issue;
      if (choice?.reason) seed.strategyReason=choice.reason;
      seed.trial=parent;
      seed.trialMinutes=p.hourly?Math.max(1,Math.floor(cap*60/(p.hourly*100))):15;
      seed.goal='第 '+round+' 轮复测 · '+seed.goal;
      seed.reason='待验证假设：'+cause+'。';
      seed.action=plan;
      transaction(()=>{
        run(`INSERT INTO task_trials(scope,parent,round,child,evidence,currency,cap,goal,rounds,stats,state,created)
          VALUES(?,?,?,?,?,?,?,?,?,?,'active',?)`,scope,parent,round,id,evidence,p.currency,cap,goal,rounds,JSON.stringify(stats),now);
        run("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated) VALUES(?,?,?,'todo',?,?)",
          id,scope,JSON.stringify(seed),now,now);
      });
      if (authorized(p)) advise(p,id,stats,goal,round,strategies?.forTrial(p,stats.group,proposal)).catch(()=>{});
    }
    function review(p,held) {
      previews=[]; waiting='';
      if (!active(p)) return;
      const candidates=[];
      for (const [id,h] of held) {
        const prev=last(id);
        if (prev?.state==='retry') {
          if (prev.currency===p.currency && prev.round<p.trialRounds)
            candidates.unshift([id,JSON.parse(prev.outcome),prev.evidence,prev]);
          else waiting='上一轮已结束，请核对轮数上限及币种。';
        }
        else if (h.stats) {
          previews.push({id,stats:h.stats});
          if (!prev) candidates.push([id,h.stats,h.evidence]);
        }
      }
      if (!testing(p) || current()) return;
      for (const [parent,stats,evidence,prev] of candidates) {
        const next=proposal(p,parent,stats,(prev?.round||0)+1);
        if (next.choice?.wait) { waiting='正在匹配同类高收益策略。'; return; }
        if (next.choice?.blocked) {
          waiting='已有复测方案均需避开，暂停为这些待办分配预算。';
          continue;
        }
        create(p,parent,stats,evidence,prev,next);
        break;
      }
    }

    function evidence(s,c,current=false) {
      return (current?'本轮实绩':s.count===1?'上轮实绩':'同类 '+s.count+' 项中位数')+' · '+esc(s.flow)+'变化 '+s.trafficDelta+
        ' · 收入增量 '+money(Math.round(s.incomeDelta*100),c)+' · 成本 '+money(Math.round(s.actualCost*1e6)/1e4,c)+' · 净 ROI '+s.roiPct+'%';
    }
    function card(t,p) {
      const stats=JSON.parse(t.stats),child=task(t.child),c=t.currency;
      const seed=JSON.parse(child.seed);
      const {cause}=diagnose(stats,t.round,seed.strategy),plan=esc(seed.action),open=t.state==='active';
      const paused=open && (!testing(p) || c!==p.currency);
      const live=open && !paused;
      return `<article><strong>${paused?'复测冻结':labels[t.state]} · 第 ${t.round} / ${live?Math.min(t.rounds,p.trialRounds):t.rounds} 轮</strong>
        <p>${link(task(t.parent),name(JSON.parse(task(t.parent).seed)))}</p>
        <small>${evidence(stats,c)}</small>
        <p>可能原因 · ${cause}<br>改进方案 · ${plan}</p>
        ${seed.strategyReason?'<p>分配依据 · '+esc(seed.strategyReason)+'</p>':''}
        ${t.advice?'<p>AI 建议 · '+esc(t.advice)+'</p>':''}
        <p>本轮限额 ${money(live?limit(p,t):t.cap,c)} · 恢复目标 ROI ≥ ${live?target(p,t):t.goal}%
        ${live && !child.launched?' · 剩余 '+money(Math.max(0,remaining(p,t))/unit,c):''}</p>
        ${t.outcome?'<p>'+evidence(JSON.parse(t.outcome),c,true)+'</p>':''}
        <small>${esc(paused?'请检查自动复测开关和预算币种':t.verdict||'执行一项改进后记录上线。搁置复测可提前停止。')}</small>
        ${link(child,'查看复测任务 · '+ctx.states[child.state])}</article>`;
    }
    function preview({id,stats},p) {
      const {cause,plan,choice}=proposal(p,id,stats,1);
      return `<article>${link(task(id),name(JSON.parse(task(id).seed)))}<small>${evidence(stats,p.currency)}</small>
        <p>可能原因 · ${cause}<br>${choice?.blocked?'暂缓复测 · 所有候选都需避开':'改进方案 · '+esc(plan)}</p></article>`;
    }
    function details(row,p) {
      if (!active(p)) return JSON.parse(row.seed).trial?'<p>复测已冻结，请在排序与计划设置中核对开关。</p>':'';
      const t=one('SELECT * FROM task_trials WHERE scope=? AND child=?',scope,row.id)||last(row.id);
      const item=previews.find(v=>v.id===row.id);
      return t?card(t,p):item?preview(item,p):'';
    }
    function panel(p) {
      if (!active(p)) return '';
      const records=all("SELECT * FROM task_trials WHERE scope=? ORDER BY (state='active') DESC,created DESC,rowid DESC LIMIT 10",scope);
      const pending=previews.filter(x=>!records.some(t=>t.parent===x.id));
      return `<section data-trials><h2>低收益复盘与小额复测</h2>
        <p>${testing(p)?'自动复测 · 每轮最多 '+money(p.trialCap,p.currency)+' · 最多 '+p.trialRounds+' 轮 · '+(p.autoRestore?'达标自动恢复':'达标后手动恢复'):'仅本地复盘 · 未分配新预算'}</p>
        <small>同类数据用于提出假设。复测单独预留预算，不重复排期。只按本轮净 ROI 判断，缺少可比数据时不恢复。</small>
        ${waiting?'<p>'+waiting+'</p>':''}
        ${records.length?card(records[0],p):''}
        ${pending.map(x=>preview(x,p)).join('')}
        ${!pending.length && !records.length?'<p>暂无符合暂停条件的待办。</p>':''}
        ${records.length>1?'<details><summary>查看近期复测记录</summary>'+records.slice(1).map(t=>card(t,p)).join('')+'</details>':''}</section>`;
    }
    return {strategies,pending:p=>testing(p) && current()?.child,restored,configure,settings,review,settle,manual,lock,reserved,block,details,panel};
  };
})(typeof window!=='undefined'?window:globalThis);
