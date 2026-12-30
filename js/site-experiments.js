// Private controller. One signed task at a time per strategy, with independent consent at the recipient.
(function(global) {
  global.QuestSiteExperiments=function experiments(ctx) {
    const {db,one,run,all,hub,id,scope,binding,ai,eligible,today,settings,config,esc,check,fail,digest,number,
      field,fmt,hiddenInput,button,peers,playbook,growth,recovery}=ctx;
    const {actions,segment,describe,fingerprint}=playbook;
    const day=86400000,date=t=>new Date(t).toISOString().slice(0,10);
    const labels={ready:'待试验',trial:'限额试验',rollout:'限额推广',watch:'观察中',missing:'待核账',passed:'已达标',
      stopped:'未达标，已停投',cancelled:'已撤销',missed:'未确认上线，已停投',blocked:'已拦截',closed:'人工停投'};
    db.exec(`CREATE TABLE IF NOT EXISTS experiment_ideas(binding TEXT,code TEXT,updated INTEGER,data TEXT,PRIMARY KEY(binding,code));
      CREATE TABLE IF NOT EXISTS experiment_runs(scope TEXT,day INTEGER,state TEXT,PRIMARY KEY(scope,day));`);
    const read=row=>row && JSON.parse(row.data);
    const ideas=()=>all('SELECT data FROM experiment_ideas WHERE binding=? ORDER BY updated DESC,rowid DESC',binding).map(read);
    const find=code=>read(one('SELECT data FROM experiment_ideas WHERE binding=? AND code=?',binding,code));
    const save=x=>run('INSERT OR REPLACE INTO experiment_ideas VALUES(?,?,?,?)',binding,x.code,Date.now(),JSON.stringify(x));
    const latest=x=>x.rounds.at(-1);
    const active=x=>['trial','rollout','watch','missing'].includes(x.state);
    const finished=x=>!active(x) && !['ready','passed'].includes(x.state);
    const same=(a,b)=>a.currency===b.currency && segment(a.profile)===segment(b.profile);
    const allowed=(r,stage)=>!!(r?.grant && r.shareAI && r.book?.give && r.book.use && r.joinIdeas &&
      r.testLimit && (stage!=='rollout' || r.joinRollout));
    function configure(v,f) {
      v.joinIdeas=f.get('joinIdeas')==='yes';
      v.joinRollout=f.get('joinRollout')==='yes';
      if (v.joinIdeas && !(v.shareResults && v.useResults)) fail(400,'参与新策略试验需允许贡献复测结果、接收推荐和限额复测。');
      if (v.joinRollout && !v.joinIdeas) fail(400,'请先允许本站参与新策略试验。');
      if (!hub) return;
      for (const k of ['newIdeas','fundIdeas','rollout']) v[k]=f.get(k)==='yes';
      if (v.newIdeas && !v.matchSites) fail(400,'发现新策略需开启跨站知识库、AI 总结和匹配。');
      if (v.fundIdeas && !(v.newIdeas && v.auto && v.pauseSites && v.assess)) fail(400,'试投需开启策略发现、每日分配、AI 盈利分析和连续亏损暂停。');
      if (v.rollout && !v.fundIdeas) fail(400,'请先允许限额试投。');
      if (v.fundIdeas) {
        v.ideaCap=number(f,'ideaCap',.01,100000,true);
        v.ideaPct=number(f,'ideaPct',1,10);
        v.ideaGoal=number(f,'ideaGoal',1,1000);
      }
    }
    function share(v,accept) {
      return accept && v.joinIdeas?{joinIdeas:true,joinRollout:!!v.joinRollout}:{};
    }
    function clean(r) {
      if (r.joinIdeas==null) return {};
      check(r.joinIdeas===true && typeof r.joinRollout==='boolean' && allowed(r,'trial'));
      return {joinIdeas:true,joinRollout:r.joinRollout};
    }
    function transition(x,state) {
      if (active(x)) latest(x).state=state;
      x.state=state;
      save(x);
    }
    function reset() {
      if (hub) for (const x of ideas()) if (active(x)) transition(x,'cancelled');
    }
    function close(f,v) {
      const x=find(f.get('idea'));
      if (!hub || !v.newIdeas || !x || finished(x)) fail(409,'策略状态已变化。');
      transition(x,'closed');
    }
    function update(r,v) {
      if (!v.newIdeas) return;
      for (const x of ideas()) {
        if (x.state==='ready' && x.source===r.source && (!allowed(r,'trial') || today()>=x.created+7*day)) transition(x,'cancelled');
        if (!active(x) || latest(x).source!==r.source) continue;
        const t=latest(x),now=today(),o=r.outcome;
        if (!v.fundIdeas || t.version!==v.version || t.plan!==config().version || !allowed(r,t.stage) ||
            r.grant!==t.grant || r.currency!==x.currency || !r.book.profiles.some(p=>segment(p)===segment(x.profile))) transition(x,'cancelled');
        else if (now===t.day) {
          if (growth.paused(r,v)) transition(x,'blocked');
          continue;
        } else if (!o || o.code!==t.code || !o.launched || now>t.day+28*day) transition(x,'missed');
        else if (now<t.day+8*day) {
          if (x.state!=='watch') transition(x,'watch');
          continue;
        } else if (!(o.actual>0) || o.cost==null || o.cost<o.actual || o.income==null) {
          if (x.state==='missing') continue;
          transition(x,'missing');
        } else {
          const delta=o.income-t.base,net=delta-o.cost;
          t.result={actual:o.actual,income:o.income,cost:o.cost,delta,net,roi:Math.round(net*1000/o.cost)/10};
          transition(x,o.actual<=t.cap && net>0 && net*100>=t.goal*o.cost?'passed':'stopped');
        }
        growth.event(v,r.id,'experiment-'+x.state,'新策略 · '+labels[x.state]+(t.result?'，收入变化扣除成本后 ROI '+t.result.roi+'%':''));
      }
    }
    const busy=r=>ideas().some(x=>active(x) && latest(x).source===r.source);
    const metric=(r,i)=>({ ...r.book.profiles.find(p=>p.tool===r.book.jobs[i]),metric:r.jobs[i].metric });
    const pool=v=>Math.min(v.ideaCap,Math.floor(v.budget*v.ideaPct/100));
    function options(v,list) {
      const groups=playbook.collect(v,list).groups;
      const previous=ideas();
      return list.flatMap(r=>{
        if (!allowed(r,'trial') || r.currency!==v.currency || growth.paused(r,v) || recovery.busy(r) ||
            previous.some(x=>active(x) && latest(x).source===r.source) || !(r.income>r.cost && r.cost>0) ||
            !r.weeks.every(w=>w.income!=null && w.cost!=null && w.income>=0 && (w.sessions>0 || w.visits>0)) ||
            r.weeks[0].income<r.weeks[0].cost) return [];
        const cap=Math.min(v.fundIdeas?pool(v):r.testLimit,r.testLimit,r.available);
        return r.jobs.flatMap((job,i)=>{
          if (job.cost>cap || !cap || job.minutes>r.minutes) return [];
          const {metric:target,...profile}=metric(r,i);
          const candidate={profile,currency:r.currency};
          const history=groups.filter(g=>same(g,candidate));
          const prior=previous.filter(x=>same(x,candidate));
          const used=new Set([...history,...prior].map(x=>x.strategy));
          const available=Object.keys(actions).filter(k=>!used.has(k));
          return [{...candidate,r,job,target,cap,available,prior,history}];
        });
      });
    }
    const short=s=>typeof s==='string' && s.trim().length>=3 && s.length<=120 && !/[\x00-\x1f<>]|https?:|www\./i.test(s);
    async function discover(v,p,list,refresh) {
      if (!v.newIdeas || !eligible(p) || ai.disabled || list.length!==peers.size+1) return;
      const end=today();
      if (one('SELECT 1 FROM experiment_runs WHERE scope=? AND day=?',scope,end)) return;
      const candidatesForDay=options(v,list);
      const input=candidatesForDay.filter(c=>c.available.length && !c.prior.some(x=>active(x) || x.state==='ready' ||
        x.state==='passed' && candidatesForDay.some(next=>same(x,next) && next.target===x.target &&
          !x.rounds.some(t=>t.source===next.r.source))));
      if (!input.length || !run("INSERT OR IGNORE INTO experiment_runs VALUES(?,?,'pending')",scope,end).changes) return;
      let state='failed';
      try {
        const candidates=input.map(({r,job,profile,target,cap,available,history,prior},index)=>({
          index,profile,target,available,cap,score:job.score,cost:job.cost,minutes:job.minutes,
          latest:r.weeks[0],previous:r.weeks[1],...growth.metrics(r),income28:r.income,cost28:r.cost,
          evidence:[...history.map(g=>({strategy:g.strategy,state:g.state,roi:g.roi})),
            ...prior.filter(x=>supports(x,list)).map(x=>({strategy:x.strategy,state:x.state,roi:latest(x)?.result?.roi}))]}));
        const response=await ai.send('结合工具、流量变化、两周收入成本、28天表现和历史经验，选最值得验证的一个新假设。金额为分。仅从对应 available 选新方向。提出可逆、低成本、适用于同类站点的具体新做法和核验指标。禁止编造收益、声称因果、包含网址或要求付款。只返回 JSON {"idea":{"index":0,"strategy":"guide","why":"数据依据与假设","step":"可复用的具体步骤，不含来源站数字","measure":"如何检查"}}，每段中文不超过60字。没有合适方案则返回 {"idea":null}。',
          {portfolio:true,experiments:true,currency:p.currency,actions,candidates});
        check(response.ok);
        const result=(await response.json()).choices[0];
        check(result.finish_reason==='stop');
        const {idea}=JSON.parse(result.message.content);
        if (settings().version!==v.version || config().version!==p.version || today()!==end) state='cancelled';
        else if (idea===null) state='empty';
        else {
          const {index,strategy,why,step,measure}=idea,origin=input[index];
          check(Number.isInteger(index) && origin && origin.available.includes(strategy) && [why,step,measure].every(short));
          const next=refresh();
          const c=options(v,next).find(c=>c.r.source===origin.r.source && c.r.grant===origin.r.grant && c.job.id===origin.job.id && same(c,origin));
          const duplicate=x=>fingerprint(x.step)===fingerprint(step);
          if (next.length!==list.length || !c || !c.available.includes(strategy) || c.prior.some(duplicate) ||
              c.history.some(g=>g.items.some(({x})=>duplicate(x)))) state='blocked';
          else {
            const code=digest(JSON.stringify([c.currency,segment(c.profile),strategy]));
            save({code,created:end,strategy,why,step,measure,profile:c.profile,currency:c.currency,target:c.target,
              source:c.r.source,origin:c.r.id,baseline:c.r.weeks,job:c.job.id,state:'ready',rounds:[]});
            state='done';
          }
        }
      } catch { growth.event(v,id,'experiment-error','新策略发现失败，未创建试验。'); }
      run('UPDATE experiment_runs SET state=? WHERE scope=? AND day=?',state,scope,end);
    }
    // A successful round cannot fund a second site after its source withdraws consent.
    const supports=(x,list)=>[x.source,...x.rounds.map(t=>t.source)].every(source=>
      list.some(r=>r.source===source && allowed(r,'trial') && r.currency===x.currency &&
        r.book.profiles.some(p=>segment(p)===segment(x.profile))));
    function stageFor(x,v) {
      if (x.state==='ready') return 'trial';
      if (x.state!=='passed' || x.rounds.some(t=>!t.result || t.state!=='passed' || t.result.net*100<v.ideaGoal*t.result.cost)) return;
      if (x.rounds.length<v.minimum) return 'trial';
      if (v.rollout) return 'rollout';
    }
    function returnRate(x) {
      const settled=x.rounds.filter(t=>t.result);
      const cost=settled.reduce((n,t)=>n+t.result.cost,0);
      return cost?settled.reduce((n,t)=>n+t.result.net,0)/cost:null;
    }
    function choose(v,list) {
      if (!v.fundIdeas || list.length!==peers.size+1) return;
      const candidates=options(v,list).sort((a,b)=>b.job.score-a.job.score || a.job.cost-b.job.cost);
      const order=ideas().reverse().filter(x=>stageFor(x,v) && supports(x,list))
        .sort((a,b)=>(returnRate(b)??0)-(returnRate(a)??0) || b.rounds.length-a.rounds.length);
      for (const x of order) {
        const stage=stageFor(x,v);
        const c=candidates.find(c=>same(c,x) && c.target===x.target && allowed(c.r,stage) &&
          (x.rounds.length?!x.rounds.some(t=>t.source===c.r.source):c.r.source===x.source && c.job.id===x.job));
        if (!c) continue;
        if (c.history.some(g=>g.strategy===x.strategy && g.state==='avoid' ||
            g.state==='avoid' && g.items.some(({x:old})=>fingerprint(old.step)===fingerprint(x.step)))) {
          transition(x,'blocked');
          continue;
        }
        return {x,stage,...c};
      }
    }
    function reserve(v,list) {
      const chosen=choose(v,list);
      if (!chosen) return;
      const {x,stage,r,job,cap}=chosen;
      const test={stage,code:ctx.token(),step:x.step,measure:x.measure,goal:v.ideaGoal,
        why:actions[x.strategy]+' · '+(stage==='trial'?'验证新方案':'已在 '+x.rounds.length+' 站达标，继续限额验证')};
      return {id:r.id,source:r.source,grant:r.grant,currency:r.currency,day:today(),cap,tasks:[job.id],test,idea:x.code};
    }
    function issue(plan,v,list,p) {
      const c=choose(v,list);
      if (!c || c.x.code!==plan.idea || c.r.grant!==plan.grant || c.r.source!==plan.source || c.stage!==plan.test.stage ||
          c.job.id!==plan.tasks[0] || c.cap<plan.cap || plan.day!==today()) return false;
      if (plan.id===id && !recovery.accept(plan,v,p)) return false;
      const {x,r,stage}=c;
      x.rounds.push({stage,state:stage,id:r.id,source:r.source,grant:r.grant,code:plan.test.code,job:c.job.id,
        day:plan.day,version:v.version,plan:p.version,cap:plan.cap,goal:plan.test.goal,base:r.weeks[0].income});
      x.state=stage;
      save(x);
      growth.event(v,r.id,'experiment-'+stage,labels[stage]+' · '+actions[x.strategy]+' · '+fmt(plan.cap,x.currency));
      return true;
    }
    function valid(plan,v,list) {
      const x=find(plan.idea);
      return v.fundIdeas && x && x.state===plan.test.stage && latest(x)?.code===plan.test.code &&
        !growth.paused(plan,v) && supports(x,list);
    }
    // Keep incremental returns separate from the recovery library's absolute site ROI.
    function evidence(v,list) {
      if (!v.newIdeas) return [];
      return ideas().filter(x=>supports(x,list) && (x.state==='stopped' || x.state==='passed' && x.rounds.length>=v.minimum &&
        x.rounds.every(t=>t.state==='passed' && (!v.fundIdeas || t.result.net*100>=v.ideaGoal*t.result.cost))));
    }
    function settingsForm(v,option) {
      return '<article><strong>跨站新策略试验与推广</strong>'+
        (hub?option('newIdeas','AI 根据各站实际表现提出新策略')+
          '<small>需开启知识库、AI 总结和匹配。每天最多额外请求一次模型，使用已授权的匿名指标与任务类别。可只生成建议。</small>'+
          option('fundIdeas','从每日总额中划出小额预算试验')+
          '<div class="tiles">'+field('ideaPct','试验和推广合计占比上限（%）',v.ideaPct??5,1,10)+
          field('ideaCap','每轮上限 · '+v.currency,(v.ideaCap??300)/100,.01,100000,.01)+
          field('ideaGoal','最低增量 ROI（%）',v.ideaGoal??30,1,1000)+'</div>'+
          option('rollout','达到知识库最少达标次数后自动逐站推广')+
          '<small>需每日分配、盈利分析和连续亏损暂停。每天最多安排一站，按原限额逐站核验，任一轮失败停止该策略。更改授权会撤销进行中的试验。</small>':'')+
        option('joinIdeas','允许本站参与新策略发现、限额测试与结果回传')+
        option('joinRollout','本站接收已验证策略的限额推广')+
        '<small>需贡献结果并接收推荐。沿用本站复测上限，分站可收到方案步骤与验证方法。当天执行并确认上线，次日起观察 7 个完整 UTC 日，观察期间暂停本站常规分配。不会自动付款或发布。</small></article>';
    }
    function panel(v,list,form,plan) {
      const r=list.find(r=>r.id===id);
      const confirm=plan?.test?.stage?(r.outcome?.code===plan.test.code && r.outcome.launched?
        '<p>已确认按方案上线。请核对实际成本。</p>':form(hiddenInput('code',plan.test.code)+button('已按方案上线，确认纳入试验','confirmIdea'))):'';
      if (!hub || !v.newIdeas) return confirm;
      const records=ideas(),ongoing=records.filter(active).length;
      const verified=new Set(evidence(v,list).filter(x=>x.state==='passed').map(x=>x.code));
      const passed=x=>verified.has(x.code);
      const status=one('SELECT state FROM experiment_runs WHERE scope=? AND day=?',scope,today())?.state;
      const message={failed:'AI 响应无效或预算不足，未生成新策略。',blocked:'方案重复或不再符合条件，未投入。',empty:'本次没有值得试验的新方向。',pending:'正在分析经营数据。'};
      const card=x=>{
        const title=passed(x)?'验证通过':x.state==='passed'?'单轮达标':labels[x.state];
        const rate=returnRate(x);
        const basis=x.baseline?.slice().reverse().map(w=>fmt(w.income,x.currency)+' / '+fmt(w.cost,x.currency)).join(' → ');
        const rounds=x.rounds.map(t=>{
          const o=t.result;
          return `<p><strong>${t.id} · ${labels[t.stage]}</strong>　${date(t.day)} · 上限 ${fmt(t.cap,x.currency)} · 目标 ${t.goal}%</p>
            <small>${labels[t.state]} · ${date(t.day+8*day)} 起核算${o?' · 收入 '+fmt(t.base,x.currency)+' → '+fmt(o.income,x.currency)+' · 任务成本 '+fmt(o.actual,x.currency)+' · 总成本 '+fmt(o.cost,x.currency)+' · 增量 ROI '+o.roi+'%'+(o.actual>t.cap?' · 任务超支':''):''}</small>`;
        }).join('');
        const next=finished(x)?'不再向此方案分配预算。':!supports(x,list)?'等待来源站同步与授权。':
          active(x)?'本轮完成前不追加额度。':!v.fundIdeas?'仅生成建议，未授权试投。':
          x.state==='ready'?'等待来源站的指定待办和可用额度。':passed(x) && !v.rollout?'推广未开启。':
          x.rounds.some(t=>t.result.net*100<v.ideaGoal*t.result.cost)?'历史结果未达到新目标，暂停追加。':'等待符合条件的新站和可用额度。';
        return `<article data-experiment="${x.state}"><strong>${title} · ${actions[x.strategy]}</strong>
          <small>${describe(x.profile)} · ${x.currency} · ${x.rounds.filter(t=>t.state==='passed').length} 站达标${rate==null?'':' · 累计增量 ROI '+Math.round(rate*1000)/10+'%'}</small>
          <p>${esc(x.step)}</p><small>验证方法 · ${esc(x.measure)}</small>
          <details><summary>查看 AI 依据和各站账目</summary>${basis?'<small>'+date(x.created)+' · '+esc(x.origin)+' · 两期收入 / 成本　'+basis+'</small>':''}<p>${esc(x.why)}</p>${rounds}</details><p>${next}</p>
          ${finished(x)?'':form(hiddenInput('idea',x.code)+button('停止此策略','closeIdea','class="secondary"'))}</article>`;
      };
      const visible=records.filter(x=>!finished(x)),past=records.filter(finished);
      return confirm+`<section data-experiments><h2>跨站新策略试验与推广</h2>
        <div class="tiles"><span>待试验或继续验证 <strong class="big">${visible.length-ongoing-verified.size} 项</strong></span><span>试验与观察 <strong class="big">${ongoing} 项</strong></span><span>验证通过 <strong class="big">${records.filter(passed).length} 项</strong></span><span>已停投 <strong class="big">${past.length} 项</strong></span></div>
        <p>${v.fundIdeas?'每日试验和推广合计最多 '+fmt(pool(v),v.currency)+' · 增量 ROI 目标 '+v.ideaGoal+'%':'仅发现策略，未启用预算'} · 至少 ${v.minimum} 个不同站点达标</p>
        <small>对比上线前后各 7 个完整日的收入，扣除上线日及后 7 日优化成本后除以该成本。收入变化也可能来自其他因素。</small>
        ${message[status]?'<p>'+message[status]+'</p>':''}
        ${visible.map(card).join('') || '<p>暂无待执行方案。需已授权、近期盈利、流量与成本齐全且有适合的待办。</p>'}
        ${past.length?'<details><summary>查看已停投方案与原因</summary>'+past.map(card).join('')+'</details>':''}</section>`;
    }
    return {evidence,configure,share,clean,update,reset,busy,close,discover,reserve,issue,valid,settingsForm,panel};
  };
})(typeof window!=='undefined'?window:globalThis);
