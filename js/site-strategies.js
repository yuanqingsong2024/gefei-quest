// Private Node export. Rebuild the index from durable trial records so corrections never count twice.
(function(global) {
  global.QuestSiteStrategies=function strategies(ctx) {
    const {db,all,run,scope,config,field,number,fail,esc,digest,hiddenInput,submit,identity,button,
      catalog,link,name,metrics,incomeNames,money,when}=ctx;
    const {disabled,endpoint,model}=aiClient(ctx);
    const provider=disabled?'':digest(JSON.stringify([endpoint.href,model]));
    const active=p=>!!(ctx.costs.active(p) && p.limits && p.pauseLow && p.reviewLow && p.learn);
    const reuse=p=>active(p) && p.reuse;
    const share=p=>reuse(p) && !!provider && p.strategyAI===provider && p.meter;
    const issues={traffic:'流量未增长',conversion:'流量增长但收入未增长',efficiency:'投入效率偏低'};
    const categories={usage:'工具使用',search:'搜索优化',income:'收入转化',site:'全站流量'};
    const operations=Object.assign({},...Object.values(catalog));
    const round=n=>Math.round(n*100)/100;
    const amount=(n,c)=>money(Math.round(n*10000)/10000,c);
    const stateLabel={prefer:'优先复用',avoid:'避免复用',watch:'继续观察'};
    const issueOf=s=>s.trafficDelta<=0?'traffic':s.incomeDelta<=0?'conversion':'efficiency';
    db.exec(`CREATE TABLE IF NOT EXISTS strategy_exclusions(
      scope TEXT,child TEXT,created INTEGER,PRIMARY KEY(scope,child));
      CREATE INDEX IF NOT EXISTS strategy_history ON task_trials(scope,currency,created) WHERE outcome IS NOT NULL;`);
    let lessons=new Map(),groups=new Map(),tasks=new Map(),version;
    const discovery=ctx.createDiscovery?.({...ctx,active,reuse,issueOf,issues,operations,summarize});
    function configure(p,f) {
      if (!p.reviewLow || f.get('learn')!=='yes') return;
      p.learn=true;
      discovery?.configure(p,f);
      p.strategyMin=number(f,'strategyMin',2,20);
      p.reuse=f.get('reuse')==='yes';
      if (!p.reuse || f.get('strategyAI')!=='yes') return;
      if (!provider || f.get('strategyProvider')!==provider || f.get('meter')!=='yes')
        fail(400,'请先启用 AI 费用记录并核对策略知识库的服务商和模型。');
      p.strategyAI=provider;
    }
    function settings(p) {
      const check=(k,label,on,off=false)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+
        (off?'disabled':on?'checked':'')+'> '+label+'</label>';
      return `<article><strong>优化策略知识库</strong>${hiddenInput('strategyProvider',provider)}
        <div class="tiles">${check('learn','自动总结复测经验',active(p))}${check('reuse','复用高收益策略并避开亏损方案',reuse(p))}
        ${check('strategyAI','允许 AI 参考策略汇总',share(p),!!disabled)}
        ${field('strategyMin','判断策略所需的最少复测次数',p.strategyMin??2,2,20)}</div>
        <small>需开启「自动复盘暂停待办」。仅总结时只在本站回看历史，不分配新预算。复用影响后续任务和复测，不改动已分配的方案。</small>
        <p>${esc(disabled || endpoint.host+' · '+model)}</p>
        <small>AI 参考还需开启复用、AI 费用记录及对应的 AI 功能。在原有调分、复测建议或 SEO 草稿请求中附加匹配的策略名称和汇总指标，不新增调用。输入量增加可能影响费用。</small></article>${discovery?.settings(p)||''}`;
    }
    function summarize(p,items) {
      const {group,issue,id}=items[0];
      const sum=k=>items.reduce((n,t)=>n+t[k],0);
      const cost=sum('cost'),gain=sum('gain'),net=gain-cost,roi=net*100/cost;
      const count=items.length,wins=items.filter(t=>t.pass).length,losses=items.filter(t=>t.net<0).length;
      const enough=count>=p.strategyMin,goal=Math.max(0,p.trialGoal,p.roiFloor);
      const stop=enough && (items.slice(0,2).every(t=>t.net<0) || net<0 && losses*2>=count);
      const prefer=enough && net>0 && roi>=goal && wins*2>count && items[0].net>0;
      const state=stop?'avoid':prefer?'prefer':'watch';
      const reason=stop?'最近连续亏损或累计亏损且至少半数亏损，改测其他方案':
        prefer?'多数复测达标且累计净回报达到当前目标，优先验证同一做法':
        !enough?'还需 '+(p.strategyMin-count)+' 次可比复测，暂不推广':'收益不稳定或未达到目标，暂不推广';
      return {group,issue,id,items,cost,gain,net,roi,count,wins,losses,state,reason};
    }
    function refresh(p,samples,queue,estimates,keyFor,byGroup) {
      tasks=new Map(); lessons=new Map(); groups=new Map(); version=p.version;
      if (!active(p)) return;
      const history=all(`SELECT t.child,t.parent,t.stats,COALESCE(json_extract(t.outcome,'$.goal'),t.goal) AS goal,t.round,x.child AS excluded
        FROM task_trials t LEFT JOIN strategy_exclusions x ON x.scope=t.scope AND x.child=t.child
        WHERE t.scope=? AND t.currency=? AND t.outcome IS NOT NULL AND t.state<>'active'
        ORDER BY t.created DESC,t.rowid DESC`,scope,p.currency);
      const observations=new Map(samples.map(o=>[o.row.id,o])),buckets=new Map();
      for (const t of history) {
        const o=observations.get(t.child);
        if (!o || !o.mature || o.conflict || o.row.state==='archived' || o.seed.trial!==t.parent ||
            o.e.currency!==p.currency || o.e.mismatch || !(o.cost>0) || ![o.roi,o.diff,o.gain].every(Number.isFinite)) continue;
        const before=JSON.parse(t.stats),issue=issueOf(before),options=catalog[issue];
        if (before.group!==o.group) continue;
        // Older exports stored the full fixed plan in the task seed, without a strategy id.
        const id=o.seed.strategy??Object.keys(options).find(k=>o.seed.action?.startsWith(options[k]+'。'));
        if (!Object.hasOwn(options,id)) {
          const action=discovery?.operation(id,issue);
          if (!action) continue;
          operations[id]=action;
        }
        const net=o.gain-o.cost,pass=o.gain*100>=(100+t.goal)*o.cost;
        const lesson={...t,id,issue,profile:o.e.profile||discovery?.profile(o.seed.tool),group:o.group,net,pass,roi:o.roi,cost:o.cost,gain:o.gain,diff:o.diff,
          launched:o.row.launched,label:name(o.seed)};
        lessons.set(t.child,lesson);
        if (t.excluded) continue;
        const k=o.group+'/'+id;
        if (!buckets.has(k)) buckets.set(k,[]);
        buckets.get(k).push(lesson);
      }
      for (const items of buckets.values()) {
        const s=summarize(p,items);
        if (!groups.has(s.group)) groups.set(s.group,[]);
        groups.get(s.group).push(s);
      }
      for (const entries of groups.values()) entries.sort((a,b)=>b.roi-a.roi || b.net-a.net || a.id.localeCompare(b.id));
      discovery?.refresh(p,lessons,queue,estimates,keyFor,byGroup,samples);
      if (!reuse(p)) return;
      for (const r of queue) {
        const e=estimates.get(r.id);
        if (e.mismatch || e.currency!==p.currency) continue;
        const seed=JSON.parse(r.seed),group=keyFor(seed,e);
        const stats=byGroup.get(group);
        const issue=seed.trial?seed.strategyIssue||Object.keys(catalog).find(k=>Object.hasOwn(catalog[k],seed.strategy)):stats && issueOf(stats);
        if (!issue) continue;
        const pick=discovery?.suggestion(p,seed,group,issue);
        tasks.set(r.id,{group,issue,pick,selected:seed.trial?seed.strategy:null});
        if (e.trial || r.state!=='todo') continue;
        if (pick) {
          e.lesson=[pick.id?pick.reason+' · '+pick.action:'',...pick.avoid.map(id=>'避开「'+discovery.operation(id,issue)+'」')].filter(Boolean).join(' · ');
          continue;
        }
        const matches=(groups.get(group)||[]).filter(s=>s.issue===issue && !s.id.startsWith('idea.')),best=matches.find(s=>s.state==='prefer');
        const avoid=matches.filter(s=>s.state==='avoid');
        e.lesson=[best?'优先尝试「'+operations[best.id]+'」（累计 ROI '+round(best.roi)+'%）':'',
          ...avoid.map(s=>'避免「'+operations[s.id]+'」')].filter(Boolean).join(' · ');
      }
    }
    function choose(p,parent,group,initial) {
      if (!reuse(p) || p.version!==version) return;
      const entries=(groups.get(group)||[]).filter(s=>s.issue===initial.issue);
      const rejected=entries.filter(s=>s.state==='avoid' || s.items.some(t=>t.parent===parent && !t.pass));
      const pick=discovery?.suggestion(p,JSON.parse(ctx.task(parent).seed),group,initial.issue,rejected.map(s=>s.id));
      if (pick) {
        const id=pick.id || [initial.id,...Object.keys(catalog[initial.issue])].find(k=>!pick.avoid.includes(k));
        const reason=[pick.reason,...pick.avoid.map(k=>'避开「'+discovery.operation(k,initial.issue)+'」')].filter(Boolean).join(' · ');
        return {id,reason,blocked:!id,wait:pick.wait,action:pick.action,step:pick.step,rejected:pick.avoid};
      }
      const best=entries.find(s=>s.state==='prefer' && !rejected.includes(s) && !s.id.startsWith('idea.'));
      const id=best?.id || [initial.id,...Object.keys(catalog[initial.issue])].find(k=>!rejected.some(s=>s.id===k));
      const reason=[best?best.count+' 次复测，累计净 ROI '+round(best.roi)+'%':null,
        ...rejected.map(s=>'避开'+(s.state==='avoid'?'重复亏损':'本任务未达标')+'的「'+operations[s.id]+'」')].filter(Boolean).join(' · ');
      return {id,blocked:!id,reason,rejected:rejected.map(s=>s.id)};
    }

    // Send a bounded catalog and aggregates only. No task text, notes, identifiers or AI responses.
    const compact=s=>({id:s.id,action:operations[s.id],scenario:issues[s.issue],count:s.count,
      wins:s.wins,losses:s.losses,net:round(s.net/100),roiPct:round(s.roi)});
    function guidance(p,group,issue) {
      if (!share(p) || version!==p.version) return;
      const list=(groups.get(group)||[]).filter(s=>s.issue===issue && !s.id.startsWith('idea.'));
      const prefer=list.filter(s=>s.state==='prefer').map(compact),avoid=list.filter(s=>s.state==='avoid').map(compact);
      if (prefer.length || avoid.length) return {currency:p.currency,prefer,avoid};
    }
    function forTrial(p,group,{id,issue,choice}) {
      if (!share(p) || version!==p.version || !choice?.reason) return;
      const list=(groups.get(group)||[]).filter(s=>s.issue===issue && !s.id.startsWith('idea.'));
      const chosen=list.find(s=>s.id===id);
      return {selected:chosen?compact(chosen):{id,action:choice.action||operations[id]},avoid:choice.rejected.map(k=>({id:k,action:operations[k]||discovery?.operation(k,issue)}))};
    }
    function forDraft(id) {
      const entry=tasks.get(id),p=config();
      if (!entry || !share(p) || p.version!==version) return;
      const {pick}=entry;
      if (pick) {
        const prefer=pick.id && (!entry.selected || entry.selected===pick.id)?[{id:pick.id,action:pick.action}]:[];
        const avoid=pick.avoid.map(id=>({id,action:discovery.operation(id,entry.issue)}));
        return prefer.length || avoid.length?{currency:p.currency,prefer,avoid}:undefined;
      }
      const data=guidance(p,entry.group,entry.issue);
      if (data && entry.selected) {
        data.prefer=data.prefer.filter(s=>s.id===entry.selected);
        if (!data.avoid.some(s=>s.id===entry.selected)) data.assigned=operations[entry.selected];
      }
      return data;
    }
    function change(row,p,f) {
      const item=lessons.get(row.id);
      if (!active(p) || version!==p.version || !item || (item.excluded?'restore':'exclude')!==f.get('lessonAction'))
        fail(409,'复测经验已变化，请刷新后重试。');
      if (item.excluded) run('DELETE FROM strategy_exclusions WHERE scope=? AND child=?',scope,row.id);
      else run('INSERT OR IGNORE INTO strategy_exclusions VALUES(?,?,?)',scope,row.id,Date.now());
      ctx.refresh();
      return {query:'focus='+row.id+'&saved=1'};
    }
    function explain(t,p) {
      const verdict=t.net<0?'亏损':t.pass?'达标':'未达标';
      const finding=t.net<0?(t.diff<=0?'流量未增长，检查入口和搜索意图':t.gain<=0?'流量增长未转成收入，检查购买路径':'收入增量未覆盖成本，检查工时和调用费用'):
        t.pass?'该轮达到收益目标，可用于比较同类方案':'未亏损，但距离该轮目标仍有差距';
      return `<p>${verdict} · 目标 ${t.goal}% · 实际 ROI ${round(t.roi)}% · 净收益 ${amount(t.net,p.currency)}</p>
        <small>${metrics[t.group.split('/')[1]]}变化 ${t.diff} · 收入增量 ${amount(t.gain,p.currency)} · 成本 ${amount(t.cost,p.currency)}<br>${finding}</small>`;
    }
    function details(user,row,p) {
      const t=lessons.get(row.id);
      if (!active(p) || !t || version!==p.version) return '';
      return `<article data-lesson><strong>${t.excluded?'已排除':'已收录'} · ${operations[t.id]}</strong>${explain(t,p)}
        <p>按分配方案归类。实际做法不同时，请排除这次复测。任务、账单和历史结果仍保留。</p>
        ${submit(user,p,identity(row)+hiddenInput('lessonAction',t.excluded?'restore':'exclude')+
          button(t.excluded?'重新收录':'排除这次复测','planLesson','class="secondary"'))}</article>`;
    }
    function card(s,p) {
      const [category,metric,income]=s.group.split('/');
      return `<article data-strategy="${s.state}"><small>${categories[category]} · ${metrics[metric]} · ${incomeNames[income]} · ${issues[s.issue]}</small>
        <strong style="color:${s.state==='avoid'?'#99471e':s.state==='prefer'?'#126651':'#435d60'}">${stateLabel[s.state]} · ${operations[s.id]}</strong>
        <p>${s.count} 次复测 · ${s.wins} 次达标 · ${s.losses} 次亏损 · 净收益 ${amount(s.net,p.currency)} · 累计 ROI ${round(s.roi)}%</p>
        <small>${s.reason}。收入增量 ${amount(s.gain,p.currency)} · 成本 ${amount(s.cost,p.currency)}</small>
        <details><summary>查看复测依据（${s.count}）</summary>${s.items.map(t=>
          link({id:t.child},t.label)+'<small>'+when(t.launched)+' UTC</small>'+explain(t,p)).join('')}</details></article>`;
    }
    function panel(p) {
      if (!active(p) || p.version!==version) return '';
      const entries=[...groups.values()].flat(),excluded=[...lessons.values()].filter(t=>t.excluded);
      const byState=state=>entries.filter(s=>s.state===state);
      const ordered=['prefer','avoid','watch'].flatMap(byState);
      const counters=['prefer','avoid','watch'].map(state=>'<article><small>'+stateLabel[state]+'</small><strong style="font-size:22px">'+byState(state).length+' 项</strong></article>').join('');
      return `<section data-strategies><h2>优化策略知识库</h2>
        <p>${lessons.size-excluded.length} 次有效复测 · ${p.currency} · ${reuse(p)?'后续任务优先复用':'仅总结'} · ${share(p)?'已授权 AI 参考':'仅本地使用'}</p>
        <div class="tiles">${counters}</div>
        <small>同类策略至少 ${p.strategyMin} 次复测后判断。累计 ROI 按总成本计算。关联变化不能证明因果，点击来源可排除执行不符的记录。</small>
        ${ordered.slice(0,4).map(s=>card(s,p)).join('')||'<p>等待复测结果。搁置、数据不全和统计范围重叠的记录不纳入。</p>'}
        ${ordered.length>4?'<details><summary>其他策略（'+(ordered.length-4)+'）</summary>'+ordered.slice(4).map(s=>card(s,p)).join('')+'</details>':''}
        ${excluded.length?'<details><summary>已排除（'+excluded.length+'）</summary>'+excluded.map(t=>'<p>'+link({id:t.child},t.label)+'</p>').join('')+'</details>':''}</section>`;
    }
    return {discovery,configure,settings,refresh,choose,panel,details,change,guidance:(p,s)=>guidance(p,s.group,issueOf(s)),forTrial,forDraft};
  };
})(typeof window!=='undefined'?window:globalThis);
