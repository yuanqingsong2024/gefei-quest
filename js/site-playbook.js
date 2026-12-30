// Private controller extension. Cross-site decisions are computed from signed, settled trials, never model-reported returns.
(function(global) {
  global.QuestSitePlaybook=function playbook(ctx) {
    const {db,one,run,all,hub,binding,scope,ai,eligible,today,settings,config,esc,check,fail,digest,number,field,
      discovery,site,fmt,hiddenInput,button,peers}=ctx;
    const {tools,layouts,offers}=discovery;
    const actions={sample:'增加可运行示例',error:'完善错误提示',simplify:'简化操作流程',guide:'补充教程与问答',
      search:'优化搜索标题和摘要',links:'调整导航和内链',compare:'增加结果对比',pricing:'说明付费权益',cost:'减少执行成本'};
    const states={prefer:'优先参考',avoid:'避免重复',watch:'继续观察'};
    const day=86400000,date=t=>new Date(t).toISOString().slice(0,10);
    db.exec(`CREATE TABLE IF NOT EXISTS playbook_notes(binding TEXT,stamp TEXT,note TEXT,PRIMARY KEY(binding,stamp));
      CREATE TABLE IF NOT EXISTS playbook_choices(binding TEXT,source TEXT,stamp TEXT,choice TEXT,PRIMARY KEY(binding,source));
      CREATE TABLE IF NOT EXISTS playbook_ignored(binding TEXT,code TEXT,PRIMARY KEY(binding,code));
      CREATE TABLE IF NOT EXISTS playbook_runs(scope TEXT,day INTEGER,state TEXT,PRIMARY KEY(scope,day));`);
    function configure(v,f,p) {
      v.shareResults=f.get('shareResults')==='yes';
      v.useResults=f.get('useResults')==='yes';
      if (hub) {
        v.library=f.get('library')==='yes';
        v.distill=f.get('distill')==='yes';
        v.matchSites=f.get('matchSites')==='yes';
        if (v.distill && (!v.library || !eligible(p) || ai.disabled)) fail(409,ai.disabled || '请先开启跨站知识库、每日计划、成本记录、AI 计费和止损。');
        if (v.matchSites && !v.distill) fail(400,'请先开启 AI 自动总结。');
        if (v.library) v.minimum=number(f,'minimum',2,20);
      }
      if (v.shareResults && !v.allowTest) fail(400,'贡献经验需开启本站接收复测。');
      if ((v.shareResults || v.useResults) && !(v.trend && (hub?v.assess:v.shareAI))) fail(400,'请先启用本站周趋势和 AI 评估授权。');
    }
    function share(v,jobs,accept) {
      if (!v.shareResults && !v.useResults) return {};
      const profiles=[...new Set([...(site.insightTools||[]).map(t=>t.id),'site'])].map(tool=>discovery.profile(tool));
      return {book:{give:!!(accept && v.shareResults),use:!!v.useResults,profiles,
        jobs:jobs.map(j=>discovery.profile(JSON.parse(ctx.task(j.id).seed).tool).tool)}};
    }
    const valid=(vocab,k)=>typeof k==='string' && Object.hasOwn(vocab,k);
    function profile({tool,layout,offer}) {
      check(valid(tools,tool) && valid(layouts,layout) && valid(offers,offer));
      return {tool,layout,offer};
    }
    function clean(r) {
      if (!r.book) return {};
      const {give,use,profiles,jobs}=r.book;
      check(r.shareAI===true && r.weeks && typeof give==='boolean' && typeof use==='boolean' &&
        (!give || r.testLimit) && Array.isArray(profiles) && profiles.length<=10 && Array.isArray(jobs) && jobs.length===r.jobs.length);
      const safe=profiles.map(profile);
      check(new Set(safe.map(p=>p.tool)).size===safe.length && jobs.every(t=>safe.some(p=>p.tool===t)));
      return {book:{give,use,profiles:safe,jobs}};
    }
    const segment=p=>[p.tool,p.layout,p.offer].join('/');
    const describe=p=>[tools[p.tool],layouts[p.layout],offers[p.offer]].join(' · ');
    const key=(c,p)=>c+'/'+segment(p);
    const fingerprint=text=>digest(text.toLowerCase().replace(/[\s\p{P}\p{S}]/gu,''));
    const compact=g=>({currency:g.currency,...g.profile,strategy:g.strategy,action:actions[g.strategy],count:g.items.length,
      wins:g.wins,losses:g.losses,over:g.over,roi:g.roi,state:g.state});
    const permitted=(r,v)=>!!(v.library && r.shareAI && r.book?.give);
    const matching=(r,v)=>!!(v.library && v.matchSites && r.shareAI && r.book?.use);
    // Rebuild from the original cases so repeated syncs cannot inflate samples or revive withdrawn sources.
    function collect(v,list) {
      const sources=new Set(list.filter(r=>permitted(r,v)).map(r=>r.source));
      const ignored=new Set(all('SELECT code FROM playbook_ignored WHERE binding=?',binding).map(r=>r.code));
      const groups=new Map(),excluded=[],seen=new Set();
      for (const row of all('SELECT data FROM recovery_cases WHERE binding=? ORDER BY since DESC,source',binding)) {
        const x=JSON.parse(row.data),o=x.result,b=x.lesson;
        if (!sources.has(x.source) || !b?.give || b.blocked || !valid(actions,b.strategy) || !o?.launched || x.code!==o.code ||
            !Number.isSafeInteger(x.day) || !Number.isFinite(o.cost) || !Number.isFinite(o.actual) ||
            !['passed','restored','stopped'].includes(x.state) || x.day+8*day>today() || !(o.actual>0 && o.cost>=o.actual) ||
            !Number.isSafeInteger(o.income) || seen.has(x.code)) continue;
        seen.add(x.code);
        if (ignored.has(x.code)) { excluded.push(x);continue; }
        const group=key(x.currency,b.profile)+'/'+b.strategy;
        if (!groups.has(group)) groups.set(group,{profile:b.profile,currency:x.currency,strategy:b.strategy,items:[],cost:0,income:0,wins:0,losses:0,over:0});
        const g=groups.get(group),net=o.income-o.cost;
        const win=x.state!=='stopped' && o.actual<=x.cap && net>0 && net*100>=o.cost*x.goal;
        g.items.push({x,win});
        g.wins+=Number(win);
        g.losses+=Number(net<0);
        g.over+=Number(o.actual>x.cap);
        g.cost+=o.cost;
        g.income+=o.income;
      }
      for (const g of groups.values()) {
        g.roi=Math.round((g.income-g.cost)*1000/g.cost)/10;
        g.state=g.losses || g.over?'avoid':g.wins>=v.minimum && g.wins===g.items.length && g.roi>0?'prefer':'watch';
        g.stamp=digest(JSON.stringify([compact(g),g.items.map(({x})=>[x.code,x.goal,x.result])]));
        g.note=one('SELECT note FROM playbook_notes WHERE binding=? AND stamp=?',binding,g.stamp)?.note;
      }
      return {groups:[...groups.values()].sort((a,b)=>b.roi-a.roi || b.wins-a.wins || a.stamp.localeCompare(b.stamp)),excluded};
    }
    function match(r,v,groups) {
      if (!matching(r,v)) return;
      const available=groups.filter(g=>g.currency===r.currency && r.book.profiles.some(p=>segment(p)===segment(g.profile)));
      const choices=available.filter(g=>g.state==='prefer').slice(0,8);
      const avoid=available.filter(g=>g.state==='avoid');
      const stamp=digest(JSON.stringify([r.book.profiles,choices.map(g=>g.stamp),avoid.map(g=>g.stamp)]));
      const chosen=one('SELECT choice FROM playbook_choices WHERE binding=? AND source=? AND stamp=?',binding,r.source,stamp)?.choice;
      const pick=choices.find(g=>g.stamp===chosen);
      return {choices,avoid,pick,stamp};
    }
    async function learn(v,p,list,latest) {
      if (!v.library || !v.distill || !eligible(p) || ai.disabled || list.length!==peers.size+1) return;
      const {groups}=collect(v,list),end=today();
      const pending=groups.filter(g=>!g.note).slice(0,8);
      const targets=list.flatMap(r=>{
        const m=match(r,v,groups);
        return m?.choices.length && !m.pick?[{r,...m}]:[];
      });
      if (!pending.length && !targets.length) return;
      if (!run("INSERT OR IGNORE INTO playbook_runs VALUES(?,?,'pending')",scope,end).changes) return;
      let state='failed';
      try {
        const lessons=pending.map((g,index)=>({index,...compact(g),outcomes:g.items.slice(0,6).map(({x,win})=>({
          win,goal:x.goal,roi:x.result.roi,over:x.result.actual>x.cap,...ctx.growth.metrics({weeks:x.baseline})}))}));
        const sites=targets.map(({r,choices},index)=>({index,profiles:r.book.profiles,...ctx.growth.metrics(r),
          options:choices.map(compact)}));
        const response=await ai.send('总结工具站复测经验。按给出的达标、亏损、超支和净 ROI 分析每组成功或失败经验，指出下一步验证方法。禁止推断因果、保证收益或编造数据。对每个网站根据工具、布局、变现、近期趋势和样本量，从 options 选择一项最合适的高收益策略。只返回 JSON {"lessons":[{"index":0,"note":"不超过60字的中文经验与验证建议"}],"picks":[{"index":0,"choice":0}]}。choice 是从零开始的本组选项下标，每个输入索引恰好出现一次。没有输入则返回空数组。',
          {portfolio:true,playbook:true,lessons,sites});
        check(response.ok);
        const result=(await response.json()).choices[0];
        check(result.finish_reason==='stop');
        const answer=JSON.parse(result.message.content);
        const ordered=(items,n)=>{
          check(Array.isArray(items) && items.length===n);
          const sorted=items.slice().sort((a,b)=>a.index-b.index);
          check(sorted.every((x,i)=>x.index===i));
          return sorted;
        };
        const notes=ordered(answer.lessons,pending.length),picks=ordered(answer.picks,targets.length);
        check(notes.every(x=>typeof x.note==='string' && x.note.trim() && x.note.length<=120 && !/[\x00-\x1f]/.test(x.note)));
        check(picks.every((x,i)=>Number.isInteger(x.choice) && targets[i].choices[x.choice]));
        if (settings().version!==v.version || config().version!==p.version || end!==today()) state='cancelled';
        else {
          const current=latest(),fresh=collect(v,current).groups;
          for (const {index,note} of notes) {
            const stamp=pending[index].stamp;
            if (fresh.some(g=>g.stamp===stamp)) run('INSERT OR REPLACE INTO playbook_notes VALUES(?,?,?)',binding,stamp,note);
          }
          for (const {index,choice} of picks) {
            const t=targets[index],r=current.find(x=>x.source===t.r.source);
            if (r && match(r,v,fresh)?.stamp===t.stamp)
              run('INSERT OR REPLACE INTO playbook_choices VALUES(?,?,?,?)',binding,r.source,t.stamp,t.choices[choice].stamp);
          }
          state='done';
        }
      } catch { if (v.version===settings().version) ctx.growth.event(v,ctx.id,'playbook-error','策略总结或匹配未完成。继续按已核实亏损拦截复测。'); }
      run('UPDATE playbook_runs SET state=? WHERE scope=? AND day=?',state,scope,end);
    }

    // Only fixed action codes and sample counts are relayed. The model's free text stays at the center.
    function advice(r,v,groups) {
      const m=match(r,v,groups);
      if (!m) return;
      const ref=g=>({profile:g.profile,strategy:g.strategy,count:g.items.length});
      return {pick:m.pick?ref(m.pick):null,avoid:m.avoid.map(ref)};
    }
    function accepted(raw,r) {
      if (!raw || !r.book?.use) return;
      const ref=x=>{
        const p=profile(x.profile);
        check(r.book.profiles.some(y=>segment(y)===segment(p)) && valid(actions,x.strategy) &&
          Number.isSafeInteger(x.count) && x.count>0);
        return {profile:p,strategy:x.strategy,count:x.count};
      };
      check(Array.isArray(raw.avoid) && raw.avoid.length<=100);
      return {pick:raw.pick?ref(raw.pick):null,avoid:raw.avoid.map(ref)};
    }
    function policy(v,list) {
      if (!v.library) return;
      const {groups}=collect(v,list),tested=ctx.experimentEvidence?.(v,list)||[];
      function rules(r,i) {
        if (!permitted(r,v) && !matching(r,v)) return;
        const p=r.book.profiles.find(x=>x.tool===r.book.jobs[i]);
        if (!p) return;
        const m=match(r,v,groups);
        const same=g=>segment(g.profile)===segment(p);
        const known=m && r.joinIdeas?tested.filter(x=>x.currency===r.currency && same(x)):[];
        const losses=known.filter(x=>x.state==='stopped');
        const avoid=m?.avoid.filter(same)||[];
        const best=m?.pick && same(m.pick)?m.pick:null;
        const mark={profile:p,give:permitted(r,v),use:matching(r,v)};
        const veto=[...new Set([...avoid,...losses].map(x=>x.strategy))];
        const hints={...p,prefer:best && !veto.includes(best.strategy)?best.strategy:null,avoid:veto};
        if (hints.prefer) hints.action=actions[hints.prefer];
        if (v.rollout && r.joinRollout && known.length) hints.verified=known.filter(x=>x.state==='passed' && !veto.includes(x.strategy)).map(x=>x.strategy);
        return {mark,hints,avoid,losses};
      }
      function classify(r,i,strategy,step) {
        const rule=rules(r,i);
        if (!rule) return;
        const {mark,hints,avoid}=rule;
        const duplicate=rule.losses.some(x=>fingerprint(x.step)===fingerprint(step)) || avoid.some(g=>g.items.some(({x,win})=>!win && fingerprint(x.step)===fingerprint(step)));
        const blocked=!valid(actions,strategy) || duplicate || hints.avoid.includes(strategy) || !!hints.prefer && hints.prefer!==strategy;
        return {...mark,strategy:valid(actions,strategy)?strategy:null,blocked,matched:!!hints.prefer && !blocked};
      }
      function allows(r,x) {
        const i=r.jobs.findIndex(j=>j.id===x.job);
        if (i<0) return false;
        const next=classify(r,i,x.lesson?.strategy,x.step);
        if (!next) return !x.lesson;
        return !next.blocked && x.lesson && segment(next.profile)===segment(x.lesson.profile) && next.give===x.lesson.give && next.use===x.lesson.use;
      }
      return {classify,allows,hints:(r,i)=>rules(r,i)?.hints,
        catalog:r=>permitted(r,v) || matching(r,v)?actions:undefined};
    }
    function toggle(f,v,list) {
      if (!hub || !v.library) fail(409,'跨站知识库未启用。');
      const {groups,excluded}=collect(v,list),code=f.get('code');
      if (f.get('action')==='omit' && groups.some(g=>g.items.some(({x})=>x.code===code)))
        run('INSERT OR IGNORE INTO playbook_ignored VALUES(?,?)',binding,code);
      else if (f.get('action')==='include' && excluded.some(x=>x.code===code))
        run('DELETE FROM playbook_ignored WHERE binding=? AND code=?',binding,code);
      else fail(409,'经验记录已变化，请刷新。');
    }
    function settingsForm(v,option) {
      return '<article><strong>跨网站运营策略知识库</strong>'+
        (hub?option('library','按已核实的站点复测结果建立知识库')+
          field('minimum','推荐所需的最少达标次数',v.minimum??2,2,20)+
          option('distill','用 AI 总结成功和失败经验')+option('matchSites','用 AI 匹配高收益策略并拦截重复亏损')+
          '<small>每天最多增加一次合并分析，使用中心的模型、成本记录与止损。仅按同币种、同工具、同布局、同变现方式匹配。</small>':'')+
        option('shareResults','将本站新复测结果贡献给跨站知识库')+
        option('useResults','本站接收策略推荐与亏损避让')+
        '<small>需允许周趋势和 AI 评估，贡献经验还需允许接收复测。开启后共享工具、布局和变现类别。其他站点仅收到适用的策略类别和样本数。不会自动发布或提高预算。</small></article>';
    }
    function hint(a) {
      if (!a?.pick && !a?.avoid?.length) return '';
      return (a.pick?'<p><strong>推荐 · '+actions[a.pick.strategy]+'</strong>　'+describe(a.pick.profile)+' · '+a.pick.count+' 次达标</p>':'')+
        a.avoid.map(x=>'<small>避免重复 · '+actions[x.strategy]+' · '+describe(x.profile)+'</small>').join('');
    }
    function trace(x) {
      const b=x.lesson;
      if (!b || b.blocked || !valid(actions,b.strategy)) return '';
      return '<small>'+describe(b.profile)+' · '+(b.matched?'匹配已验证策略':'策略类别')+' · '+actions[b.strategy]+'</small>';
    }
    function panel(v,list,form,inbox,url) {
      if (!hub) {
        const row=v.useResults && inbox();
        const body=row && row.at>=Math.max(today(),Date.now()-3600000) && hint(JSON.parse(row.data).advice);
        return body?'<article data-playbook><strong>跨站策略建议</strong>'+body+'</article>':'';
      }
      if (!v.library) return '';
      const {groups,excluded}=collect(v,list);
      const state=one('SELECT state FROM playbook_runs WHERE scope=? AND day=?',scope,today())?.state;
      const entry=(x,omit)=>form(hiddenInput('code',x.code)+button((omit?'排除':'重新纳入')+' · '+x.id+' · '+date(x.day)+' · ROI '+x.result.roi+'%',omit?'omit':'include','class="secondary"'));
      const filter=url?.searchParams.get('policies');
      const visible=groups.filter(g=>!valid(states,filter) || g.state===filter);
      const pages=Math.ceil(visible.length/15);
      const page=Math.max(0,Math.min(pages-1,parseInt(url?.searchParams.get('page'),10)||0));
      const href=(k,i=0)=>'?policies='+k+'&amp;page='+i+'#playbook';
      const nav=pages>1?'<nav>'+Array.from({length:pages},(_,i)=>'<a href="'+href(valid(states,filter)?filter:'all',i)+'">'+(i+1)+'</a>').join('')+'</nav>':'';
      const cards=visible.slice(page*15,page*15+15).map(g=>`<article data-policy="${g.state}">
        <strong>${states[g.state]} · ${actions[g.strategy]}</strong><small>${describe(g.profile)} · ${g.currency}</small>
        <p>${g.items.length} 次复测 · ${g.wins} 次达标 · ${g.losses} 次亏损 · ${g.over} 次超支</p>
        <div class="tiles"><span>累计成本 ${fmt(g.cost,g.currency)}</span><span>净收益 ${fmt(g.income-g.cost,g.currency)}</span><strong>累计 ROI ${g.roi}%</strong></div>
        ${v.distill && g.note?'<p>AI 总结 · '+esc(g.note)+'</p>':''}
        <details><summary>查看依据与排除误记</summary><small>实际未执行方案时请排除该样本。排除可能解除亏损拦截，原始账目保留。</small>
        ${g.items.map(({x})=>'<p>'+esc(x.step)+'</p>'+entry(x,true)).join('')}</details></article>`).join('');
      const suggestions=list.map(r=>{
        const a=hint(advice(r,v,groups));
        return a?'<article><strong>'+r.id+'</strong>'+a+'</article>':'';
      }).join('');
      return `<section id="playbook" data-playbook><h2>跨网站运营策略知识库</h2>
        <small>按站点复测窗口汇总，不能证明增量收益。至少 ${v.minimum} 次全部达标才推荐，出现亏损或超支则避开。原有工具知识库单独保留。</small>
        <div class="tiles">${Object.entries(states).map(([k,title])=>'<a href="'+href(k)+'">'+title+'<strong class="big">'+groups.filter(g=>g.state===k).length+' 项</strong></a>').join('')}</div>
        ${valid(states,filter)?'<p>'+states[filter]+' · <a href="'+href('all')+'">查看全部策略 →</a></p>':''}
        ${state==='failed'?'<p>AI 分析失败，已保留本地统计和亏损拦截。</p>':''}
        ${suggestions?'<h2>各站策略建议</h2>'+suggestions:''}
        ${cards||(groups.length?'<p>当前分类暂无策略。</p>':'<p>等待已授权站点完成复测。旧记录缺少策略或站点特征时仅保留在复盘历史中。</p>')}${nav}
        ${excluded.length?'<details><summary>已排除 '+excluded.length+' 条</summary>'+excluded.map(x=>entry(x,false)).join('')+'</details>':''}
      </section>`;
    }
    return {actions,segment,describe,fingerprint,configure,share,clean,collect,learn,policy,advice,accepted,toggle,settingsForm,panel,trace};
  };
})(typeof window!=='undefined'?window:globalThis);
