// Private site-level experiments. One signed day grant per hold, followed by seven full UTC days without new funding.
(function(global) {
  global.QuestSiteRecovery=function recovery(ctx) {
    const {db,one,run,all,scope,id,binding,hub,ai,growth,playbook,check,count,hash,today,config,settings,eligible,
      fmt,esc,field,limits,site,fail,number,grantFor}=ctx;
    const day=86400000,date=t=>new Date(t).toISOString().slice(0,10);
    const labels={reviewed:'已复盘',issued:'今日限额复测',watch:'观察中',missing:'待核账',missed:'未按期上线',
      passed:'已达标，待人工恢复',restored:'达标，已恢复分配资格',stopped:'已停止投入',cancelled:'已撤销'};
    const open=x=>['issued','watch','missing'].includes(x.state);
    db.exec(`CREATE TABLE IF NOT EXISTS recovery_runs(scope TEXT,day INTEGER,state TEXT,PRIMARY KEY(scope,day));
      CREATE TABLE IF NOT EXISTS recovery_cases(binding TEXT,source TEXT,currency TEXT,since INTEGER,updated INTEGER,data TEXT,
        PRIMARY KEY(binding,source,currency,since));
      CREATE TABLE IF NOT EXISTS recovery_receipts(binding TEXT,grant_id TEXT,day INTEGER,data TEXT,PRIMARY KEY(binding,grant_id));`);
    const read=row=>row && JSON.parse(row.data);
    function released(r,since) {
      const x=read(one('SELECT data FROM recovery_cases WHERE binding=? AND source=? AND currency=? AND since=?',
        binding,r.source,r.currency,since));
      if (x && (open(x) || x.state==='reviewed')) save({...x,state:'cancelled'});
    }
    function current(r) {
      const since=growth.record(r)?.since;
      return since && read(one('SELECT data FROM recovery_cases WHERE binding=? AND source=? AND currency=? AND since=?',
        binding,r.source,r.currency,since));
    }
    function save(x) {
      run('INSERT OR REPLACE INTO recovery_cases VALUES(?,?,?,?,?,?)',binding,x.source,x.currency,x.since,Date.now(),JSON.stringify(x));
    }
    function configure(v,f) {
      v.allowTest=f.get('allowTest')==='yes';
      if (v.allowTest) {
        if (!v.accept || !v.trend || !(hub?v.assess:v.shareAI)) fail(400,'接收复测需开启统一分配、周趋势和 AI 分析授权。');
        v.localTest=number(f,'localTest',0.01,100000,true);
      }
      if (!hub) return;
      v.reviewLoss=f.get('reviewLoss')==='yes';
      v.retest=f.get('retest')==='yes';
      v.restoreSites=f.get('restoreSites')==='yes';
      if (v.reviewLoss && (!v.pauseSites || !v.assess)) fail(400,'复盘需开启连续亏损暂停和 AI 盈利分析。');
      if (v.retest && !v.reviewLoss || v.restoreSites && !v.retest) fail(400,'请依次开启亏损复盘、小额复测和达标恢复。');
      if (v.retest) {
        v.testCap=number(f,'testCap',0.01,100000,true);
        v.poolPct=number(f,'poolPct',1,20);
        v.goal=number(f,'goal',1,1000);
      }
    }
    function reset(v) {
      if (hub) for (const row of all('SELECT data FROM recovery_cases WHERE binding=?',binding)) {
        const x=read(row);
        if (open(x) && (!v.retest || x.version!==v.version)) save({...x,state:'cancelled'});
      }
    }
    const words=t=>typeof t==='string' && !!t.trim() && t.length<=150 && !/[\x00-\x1f]/.test(t);
    function instruction(t) {
      check(hash(t.code) && [t.why,t.step,t.measure].every(words) && count(t.goal) && t.goal>0 && t.goal<=1000);
      return {code:t.code,why:t.why,step:t.step,measure:t.measure,goal:t.goal};
    }
    // The accepting site attests only to the assigned task and fixed period, never arbitrary remote date ranges.
    function accept(x,v,p) {
      check(v.allowTest && v.accept && x.cap>0 && x.cap<=v.localTest && x.tasks.length===1 && x.grant===grantFor(v,p));
      const test=instruction(x.test),job=x.tasks[0];
      if (x.test.stage!=null) {
        check(ctx.createExperiments && v.joinIdeas && (x.test.stage==='trial' || x.test.stage==='rollout' && v.joinRollout));
        test.stage=x.test.stage;
      }
      const old=read(one('SELECT data FROM recovery_receipts WHERE binding=? AND grant_id=?',binding,x.grant));
      if (old && old.day===x.day) {
        check(old.job===job && old.code===test.code && old.cap===x.cap && old.stage===test.stage && old.step===test.step);
      } else {
        const task=ctx.candidates().find(j=>j.id===job);
        if (!task || task.cost>x.cap || task.minutes>p.minutes) return null;
        const receipt={...test,job,day:x.day,cap:x.cap,accepted:Date.now()};
        run('INSERT OR REPLACE INTO recovery_receipts VALUES(?,?,?,?)',binding,x.grant,x.day,JSON.stringify(receipt));
      }
      return test;
    }
    function confirm(plan) {
      const r=read(one('SELECT data FROM recovery_receipts WHERE binding=? AND grant_id=?',binding,plan.grant));
      const task=r && ctx.task(r.job);
      if (!r?.stage || r.code!==plan.test.code || r.day!==today() || !task || task.state==='archived' ||
          !task.launched || task.launched<r.accepted || task.launched>=r.day+day) fail(409,'请先按方案执行，在指定待办记录上线，再于当天确认。');
      r.confirmed=task.launched;
      run('UPDATE recovery_receipts SET data=? WHERE binding=? AND grant_id=?',JSON.stringify(r),binding,plan.grant);
    }
    const tools=['compress','convert','resize','crop','rotate','pdf','json','qr','timestamp','words','discount','timer','percent','site'];
    function share(v,p,grant,jobs) {
      if (!v.allowTest || !grant) return {};
      const r=read(one('SELECT data FROM recovery_receipts WHERE binding=? AND grant_id=?',binding,grant));
      const info={testLimit:v.localTest,tools:jobs.map(j=>{
        const tool=JSON.parse(ctx.task(j.id).seed).tool;
        return tools.includes(tool)?tool:'site';
      })};
      if (!r || (r.stage && !v.joinIdeas) || today()>r.day+28*day) return info;
      const end=r.day+8*day;
      const task=one(`SELECT t.launched,t.state,a.actual FROM optimization_tasks t
        LEFT JOIN planner_results a ON a.scope=t.scope AND a.task=t.id AND a.launched=t.launched
        WHERE t.scope=? AND t.id=?`,scope,r.job);
      const launched=!!(task && (!r.stage || r.confirmed===task.launched) && task.state!=='archived' && task.launched>=r.accepted && task.launched<r.day+day);
      const out=info.outcome={code:r.code,launched,actual:null,income:null,cost:null};
      if (launched && today()>=end) {
        out.actual=task.actual??null;
        out.cost=limits.spending(p,r.day,end);
        out.income=ctx.revenue(ctx.ledger(r.day+day,end),site.admin.income?'total':'orders',p.currency,end);
      }
      return info;
    }
    const money=n=>n===null || Number.isFinite(n) && n>=0 && n<=1e12;
    function clean(r) {
      if (r.testLimit==null) return {};
      check(r.grant && r.shareAI===true && r.weeks && count(r.testLimit) && r.testLimit>0 && r.testLimit<=1e7);
      const info={testLimit:r.testLimit};
      if (r.tools) {
        check(Array.isArray(r.tools) && r.tools.length===r.jobs.length && r.tools.every(t=>tools.includes(t)));
        info.tools=r.tools;
      }
      if (r.outcome) {
        const {code,launched,actual,income,cost}=r.outcome;
        check(hash(code) && typeof launched==='boolean' && money(actual) && money(cost) &&
          (income===null || Number.isSafeInteger(income) && Math.abs(income)<=1e12));
        info.outcome={code,launched,actual,income,cost};
      }
      return info;
    }
    function update(r,v) {
      const x=current(r);
      if (!x || !open(x)) return;
      const now=today(),o=r.outcome;
      if (!v.retest || !r.testLimit || r.grant!==x.grant || x.version!==v.version || !r.shareAI) x.state='cancelled';
      else if (now===x.day) return;
      else if (!o || o.code!==x.code || !o.launched) x.state='missed';
      else if (now<x.day+8*day) x.state='watch';
      else if (!(o.actual>0) || o.cost==null || o.cost<o.actual || o.income==null) x.state='missing';
      else {
        const net=o.income-o.cost;
        const passed=o.actual<=x.cap && net>0 && net*100>=x.goal*o.cost;
        x.result={...o,net,roi:Math.round(net*1000/o.cost)/10};
        x.state=passed?(v.restoreSites && x.restore?'restored':'passed'):'stopped';
        if (x.state==='restored') {
          x.released=now;
          run('UPDATE growth_holds SET since=NULL,released=? WHERE binding=? AND source=? AND currency=? AND since=?',
            now,binding,x.source,x.currency,x.since);
        }
      }
      save(x);
      if (x.state!=='watch') growth.event(v,r.id,'test-'+x.state,'站点复测 · '+labels[x.state]+
        (x.result?'，净收益 '+fmt(x.result.net,x.currency)+'，ROI '+x.result.roi+'%':''));
    }
    function restored(r,v) {
      if (!v.restoreSites || !r.testLimit || !r.shareAI || r.cost==null || r.income==null) return;
      const release=growth.record(r)?.released;
      if (!release || today()>=release+7*day) return;
      const x=read(one('SELECT data FROM recovery_cases WHERE binding=? AND source=? AND currency=? ORDER BY since DESC LIMIT 1',binding,r.source,r.currency));
      if (x?.state==='restored' && x.released===release && x.grant===r.grant && x.version===v.version)
        return {...r,income:x.result.income,cost:x.result.cost,restored:true};
    }

    async function review(v,p,list,refreshRows) {
      if (!v.reviewLoss || !eligible(p) || ai.disabled || list.length!==ctx.peers.size+1) return;
      const end=today();
      const policy=playbook?.policy(v,list);
      const allowance=r=>v.retest && r.testLimit?Math.min(v.testCap,r.testLimit,Math.floor(v.budget*v.poolPct/100)):0;
      const ready=r=>{
        if (!r.weeks || !r.shareAI || !growth.paused(r,v) || r.weeks.some(w=>w.income==null || w.cost==null)) return false;
        const old=current(r);
        return !old || old.state==='reviewed' && (old.grant!==r.grant || old.limit!==allowance(r) ||
          old.job && policy && !policy.allows(r,old) ||
          !old.job && !old.hadJobs && r.jobs.some(j=>j.cost<=allowance(r)));
      };
      const input=list.filter(ready).slice(0,6);
      if (!input.length || !run("INSERT OR IGNORE INTO recovery_runs VALUES(?,?,'pending')",scope,end).changes) return;
      let state='failed';
      try {
        const cases=input.map((r,index)=>({index,latest:r.weeks[0],previous:r.weeks[1],...growth.metrics(r),
          limit:allowance(r),strategies:policy?.catalog(r),
          jobs:r.jobs.map(({metric,cost,minutes,score},index)=>({index,tool:r.tools?.[index],metric,cost,minutes,score,experience:policy?.hints(r,index)}))}));
        const guidance=cases.some(c=>c.strategies)?'含 strategies 的站点，若选择待办，必须额外返回 strategy 字段，值必须是该站策略表中的代码，改进步骤须与代码一致。优先用待办 experience.prefer，禁止 experience.avoid 中的策略。没有合适方案则 job 填 null。':'';
        const response=await ai.send(guidance+'复盘连续亏损的工具网站。根据两期各7天的流量、收入与成本提出可验证的亏损假设，不能断言因果。每站给一个具体、可逆、低成本的改进步骤与检查指标。金额单位为分，job 从预算内待办索引选择，无合适项填 null。禁止要求付款、自动发布、外部链接。只返回 JSON {"cases":[{"index":0,"why":"原因假设和依据","step":"执行步骤","measure":"验证方法","job":0}]}，每段中文不超过60字。',{portfolio:true,recovery:true,currency:p.currency,cases});
        check(response.ok);
        const result=(await response.json()).choices[0];
        check(result.finish_reason==='stop');
        const answer=JSON.parse(result.message.content).cases,seen=new Set();
        check(Array.isArray(answer) && answer.length===input.length);
        const drafts=answer.map(({index,why,step,measure,job,strategy})=>{
          const r=input[index];
          check(count(index) && r && !seen.has(index) && [why,step,measure].every(words));
          check(job===null || count(job) && r.jobs[job]);
          seen.add(index);
          const lesson=job===null?undefined:policy?.classify(r,job,strategy,step);
          return {id:r.id,source:r.source,currency:r.currency,grant:r.grant,since:growth.record(r)?.since,
            state:'reviewed',why,step,measure,limit:allowance(r),hadJobs:r.jobs.some(j=>j.cost<=allowance(r)),job:lesson?.blocked?null:r.jobs[job]?.id??null,lesson,baseline:r.weeks};
        });
        if (settings().version!==v.version || config().version!==p.version || today()!==end) state='cancelled';
        else {
          const latest=refreshRows();
          for (const x of drafts) {
            const r=latest.find(r=>r.source===x.source && r.grant===x.grant);
            if (r && ready(r) && x.since===growth.record(r)?.since) {
              save(x);
              growth.event(v,x.id,'loss-review','亏损复盘已生成，请查看原因假设和改进步骤。');
            }
          }
          state='done';
        }
      } catch { if (settings().version===v.version) growth.event(v,id,'review-failed','亏损复盘未完成，保持暂停，下一 UTC 日再试。'); }
      run('UPDATE recovery_runs SET state=? WHERE scope=? AND day=?',state,scope,end);
    }
    function reserve(v,list,policy) {
      if (!v.retest) return [];
      let left=Math.floor(v.budget*v.poolPct/100);
      const items=[];
      for (const r of list) {
        if (!r.testLimit || !r.shareAI || !growth.paused(r,v) || r.income==null || r.cost==null) continue;
        const x=current(r);
        if (x?.state!=='reviewed' || !x.job || x.grant!==r.grant || policy && !policy.allows(r,x)) continue;
        const job=r.jobs.find(j=>j.id===x.job);
        const cap=Math.min(v.testCap,r.testLimit,r.available,left);
        if (!job || job.cost>cap || cap<1 || job.minutes>r.minutes) continue;
        const test=instruction({...x,code:ctx.token(),goal:v.goal});
        items.push({id:r.id,source:r.source,grant:r.grant,currency:r.currency,day:today(),cap,tasks:[job.id],test});
        left-=cap;
      }
      return items;
    }
    function issue(plan,v,list,p) {
      const r=list.find(r=>r.source===plan.source && r.grant===plan.grant);
      if (!r || !growth.paused(r,v) || !r.shareAI || !(r.testLimit>=plan.cap) || r.available<plan.cap) return false;
      const x=current(r);
      const policy=playbook?.policy(v,list);
      if (x?.state!=='reviewed' || policy && !policy.allows(r,x) || !r.jobs.some(j=>j.id===x.job && j.cost<=plan.cap)) return false;
      if (r.id===id && !accept(plan,v,p)) return false;
      save({...x,state:'issued',day:plan.day,version:v.version,cap:plan.cap,code:plan.test.code,goal:v.goal,restore:v.restoreSites});
      growth.event(v,r.id,'test-issued','小额复测已分配，今日限额 '+fmt(plan.cap,plan.currency)+'。');
      return true;
    }
    function valid(plan,v) {
      const x=current(plan);
      return v.retest && x?.state==='issued' && x.code===plan.test.code && growth.paused(plan,v);
    }
    function settingsForm(v,option) {
      return '<article><strong>亏损站点复盘与复测</strong>'+
        (hub?option('reviewLoss','自动复盘已暂停网站，生成改进方案')+
          '<small>需启用连续亏损暂停和 AI 盈利分析。每天至多额外请求一次模型，仅分析授权的汇总和匿名待办。方案需要自行执行并记录上线。</small>'+
          option('retest','从每日总额中分配小额复测预算')+
          '<div class="tiles">'+field('poolPct','复测占每日总额上限（%）',v.poolPct??10,1,20)+
          field('testCap','每站单轮上限 · '+v.currency,(v.testCap??500)/100,.01,100000,.01)+
          field('goal','恢复所需净 ROI（%）',v.goal??20,1,1000)+'</div>'+
          option('restoreSites','复测达标后自动恢复常规分配资格')+
          '<small>每次暂停最多试一次。只在额度当日执行，次日起观察 7 个完整日。任务成本超限、亏损或未达标均停止追加。改动分配设置会使进行中的授权失效。</small>':'')+
        option('allowTest','允许本站接收限额复测并回传核算结果')+
        field('localTest','本站单轮最高接受额度 · '+v.currency,(v.localTest??500)/100,.01,100000,.01)+
        '<small>需同意周趋势、AI 分析和统一分配。仅分享工具类别，回传上线状态、任务实际成本、站点收入和优化成本汇总。复测期间仅允许选中的待办新增投入。</small></article>';
    }
    function instructions(x) {
      return '<p><strong>'+(x.stage?'策略假设':'亏损假设')+'</strong>　'+esc(x.why)+'</p><p><strong>改进步骤</strong>　'+esc(x.step)+
        '</p><p><strong>验证方法</strong>　'+esc(x.measure)+'</p>';
    }
    function banner(plan) {
      return plan?.test?'<article data-local-test><strong>'+(plan.test.stage?(plan.test.stage==='trial'?'新策略试验':'已验证策略推广'):'本站小额复测')+' · 今日仅限指定待办</strong>'+instructions(plan.test)+
        '<small>请在今日 UTC 结束前执行并记录上线，核对实际成本。'+(plan.test.stage?'在多站总览确认按方案上线后才计入验证。':'未上线不自动续发。')+'</small></article>':'';
    }
    function panel(v) {
      if (!hub || !v.reviewLoss) return '';
      const rows=all('SELECT data FROM recovery_cases WHERE binding=? ORDER BY updated DESC,rowid DESC LIMIT 24',binding);
      const status=one('SELECT state FROM recovery_runs WHERE scope=? AND day=?',scope,today())?.state;
      return `<section data-recovery><h2>亏损站点复盘</h2>
        <small>净 ROI 按上线次日起 7 个完整日的站点收入，扣除上线日及观察期内的优化成本后计算。该结果不能证明单项改动带来的增量。每次暂停最多一轮，时间均为 UTC。</small>
        ${status==='failed'?'<p>AI 复盘失败，未签发新方案，下一 UTC 日再试。</p>':''}
        ${rows.map(row=>{
          const x=read(row),c=x.currency,o=x.result;
          return `<article><strong>${x.id} · ${labels[x.state]}</strong><small>${date(x.since)} 暂停 · 两期净收益 ${x.baseline.slice().reverse().map(w=>fmt(w.income-w.cost,c)).join(' → ')}</small>
            ${playbook?.trace(x)||''}${instructions(x)}
            ${x.day?'<p>'+date(x.day)+' 额度 '+fmt(x.cap,c)+' · 目标 ROI '+x.goal+'% · '+date(x.day+8*day)+' 起核算</p>':
              '<small>'+(x.lesson?.blocked?'策略不符合知识库规则，已拦截复测额度。':!x.job?'没有匹配的低成本待办，暂不投入。':!v.retest?'仅复盘，未启用自动复测。':'等待有效授权、匹配待办和可用预算。')+'</small>'}
            ${o?'<p>任务成本 '+fmt(o.actual,c)+' · 收入 '+fmt(o.income,c)+' · 优化成本 '+fmt(o.cost,c)+' · 净 ROI '+o.roi+'%'+
              (o.actual>x.cap?' · 实际成本超限':'')+'</p>':''}</article>`;
        }).join('')||'<p>等待已授权且满足暂停条件的站点。</p>'}</section>`;
    }
    return {confirm,busy:r=>{const x=current(r);return !!x && open(x);},configure,reset,released,share,clean,accept,update,review,reserve,issue,valid,restored,settingsForm,panel,banner};
  };
})(typeof window!=='undefined'?window:globalThis);
