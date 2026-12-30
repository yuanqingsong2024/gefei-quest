// Serialized only into opt-in server exports. Store aggregate observations, never visitor or order IDs.
(function(global) {
  global.QuestSiteTasks=function tasks(ctx) {
    const {site,base,store,db,one,all,run,live,digest,esc,fail,form,button,hiddenInput,when,insights,analytics,sync,publishing}=ctx;
    const day=86400000, today=()=>Math.floor(Date.now()/day)*day;
    const date=ms=>new Date(ms).toISOString().slice(0,10);
    const home=store+'admin/tasks', scope=digest(JSON.stringify([site.base,live]));
    const states={todo:'待处理',doing:'进行中',watch:'观察中',done:'已复盘',archived:'已搁置'};
    const transitions={
      todo:{start:'doing',archive:'archived'},doing:{launch:'watch',archive:'archived'},
      watch:{finish:'done',archive:'archived'},done:{},archived:{restore:'todo'}
    };
    db.exec(`CREATE TABLE IF NOT EXISTS optimization_tasks(
      id TEXT PRIMARY KEY, scope TEXT NOT NULL, seed TEXT NOT NULL, state TEXT NOT NULL,
      created INTEGER NOT NULL, updated INTEGER NOT NULL, version INTEGER DEFAULT 0,
      note TEXT DEFAULT '', launched INTEGER, baseline TEXT, result TEXT DEFAULT '{}');
      CREATE INDEX IF NOT EXISTS task_list ON optimization_tasks(scope,state,updated)`);

    // Read once per refresh, even if many tasks mature on the same day.
    function reader(includeDemand=false,estimating=false) {
      const cache=new Map(),end=today(),planning=!includeDemand && (estimating || planner?.tracking());
      function source(key) {
        if (cache.has(key)) return cache.get(key);
        let row=null;
        if (key==='conversion') {
          if (site.admin.conversion) row={scope,start:end-28*day,end:end-day,data:analytics.taskConversions(end-28*day,end,!!planning)};
        } else if (analytics.sources.has(key)) {
          const r=analytics.snapshot(key), success=sync.state(key).last?.success;
          if (r && success && success>=Date.now()-3*day && r.end<end && r.end-r.start===27*day)
            row={...r,data:JSON.parse(r.data)};
        }
        cache.set(key,row);
        return row;
      }
      return (seed,before,launch)=>{
        const out={};
        const tool=site.insightTools.find(t=>t.id===seed.tool && t.path===seed.path);
        const path=tool && tool.path!==null?base.pathname+tool.path:null;
        const matches=p=>path!==null && (p===path || p===path+'index.html');
        for (const key of ['ga4','gsc','conversion']) {
          if (key==='gsc' && !seed.keyword && !includeDemand && seed.kind!=='site') continue;
          if (before && !before[key]) continue;
          const r=source(key);
          if (!r || (before && (before[key].scope!==r.scope || r.start<=launch))) continue;
          const {data,scope,start,end}=r;
          const values={scope,start,end};
          if ((site.admin.automation || planning) && key!=='conversion') {
            const state=sync.state(key);
            if (state.last?.message!=='同步成功') values.syncFailed=true;
          }
          if (key==='ga4') {
            if (!data.emptyTraffic) values.sessions=data.traffic[1];
            const pages=data.pages?.filter(([p])=>matches(p));
            if (pages?.length) values.views=pages.reduce((sum,[,n])=>sum+n,0);
            if (tool) values.uses=data.uses.find(([id])=>id===seed.tool)?.[1];
            else if (!seed.tool && data.uses.length) values.uses=data.uses.reduce((sum,[,n])=>sum+n,0);
          } else if (key==='gsc') {
            const row=seed.kind==='site'?data.totals:seed.kind==='query'?data.queries.find(([q])=>q===seed.keyword):
              data.landings?.find(([q,,,,,url])=>{
                if (q!==seed.keyword || url!==seed.landing) return false;
                const page=new URL(url);
                return page.origin===base.origin && matches(page.pathname);
              });
            if (site.admin.automation && path!==null && seed.keyword) {
              const matchesQuery=(data.landings||[]).filter(r=>{
                if (r[0]!==seed.keyword) return false;
                const u=new URL(r[5]);
                return u.origin===base.origin && matches(u.pathname);
              });
              if (matchesQuery.length===1) {
                const [,clicks,impressions,,,url]=matchesQuery[0];
                values.page={clicks,impressions,url};
              }
            }
            if (includeDemand) {
              const landings=path===null?[]:(data.landings||[]).filter(r=>{
                const u=new URL(r[5]);
                return u.origin===base.origin && matches(u.pathname);
              });
              const focus=row || landings.find(r=>r[0]===seed.keyword);
              values.queries=[...(focus?[focus]:[]),...landings.sort((a,b)=>b[2]-a[2])];
            }
            if (row && row[4]>0) {
              if (planning) { values.clicks=row[1]; values.impressions=row[2]; }
              values.rank=row[4];
              values.ctr=row[3];
            }
          } else {
            const stats=(!seed.tool || tool) && data.get(seed.tool);
            if (stats?.visits) {
              values.visits=stats.visits;
              values.retained=stats.retained;
              values.rate=stats.retained/stats.visits;
              if (planning && stats.amounts) values.amounts=stats.amounts;
            }
          }
          out[key]=values;
        }
        return out;
      };
    }
    let automation;
    function refresh() {
      const now=Date.now(),ranked=[];
      const locked=automation?.locked();
      for (const seed of insights.candidates()) {
        const target=seed.kind==='query' || seed.seo?['query',seed.keyword]:['tool',seed.tool];
        const id=digest(JSON.stringify([scope,target,seed.goal]));
        ranked.push(id);
        if (locked?.has(id)) continue;
        run(`INSERT INTO optimization_tasks(id,scope,seed,state,created,updated) VALUES(?,?,?,'todo',?,?)
          ON CONFLICT(id) DO UPDATE SET seed=excluded.seed,version=version+1
          WHERE state='todo' AND seed<>excluded.seed`,id,scope,JSON.stringify(seed),now,now);
      }
      const capture=reader();
      for (const row of all("SELECT * FROM optimization_tasks WHERE scope=? AND state='watch' AND launched<?",scope,today()-28*day)) {
        const before=JSON.parse(row.baseline),result=JSON.parse(row.result);
        const missing=Object.fromEntries(Object.entries(before).filter(([k])=>!result[k]));
        if (!Object.keys(missing).length) continue;
        const fresh=capture(JSON.parse(row.seed),missing,row.launched);
        if (Object.keys(fresh).length) run('UPDATE optimization_tasks SET result=?,version=version+1 WHERE id=? AND version=?',
          JSON.stringify({...result,...fresh}),row.id,row.version);
      }
      planner?.refresh(ranked,planner.tracking()?capture:reader(false,true));
      return ranked;
    }
    function background() {
      try { refresh(); } catch { console.error('Could not refresh optimization tasks'); }
    }

    function task(id) {
      const row=one('SELECT * FROM optimization_tasks WHERE scope=? AND id=?',scope,id||'');
      if (!row) fail(404,'任务不存在。');
      return row;
    }
    function launch(id,version) {
      if (task(id).state==='todo') {
        change(new URLSearchParams({id,version,action:'start'}),true);
        version++;
      }
      change(new URLSearchParams({id,version,action:'launch'}));
    }
    let reports;
    const planner=ctx.createPlanner?.({...ctx,scope,task,refresh,home,states,capture:seed=>reader(false,true)(seed),notify:(...args)=>reports?.notify(...args)});
    const costs=planner?.costs;
    reports=ctx.createReports?.({...ctx,scope,home,costs});
    const ai=ctx.createAI?.({...ctx,scope,task,launch,reader,home,reports,costs,strategies:planner?.strategies,limits:planner?.limits});
    automation=ctx.createAutomation?.({...ctx,scope,task,launch,home,refresh,ready,ai,reports,limits:planner?.limits});
    if (planner?.limits) background();
    reports?.start();
    automation?.tick();
    if (!planner?.limits) background();
    setInterval(background,15*60000).unref();
    function change(f,automatic=false) {
      if (planner && f.get('action')?.startsWith('plan')) return planner.change(f);
      if (reports && f.get('action')?.startsWith('report')) return reports.change(f);
      if (automation && f.get('action')?.startsWith('auto')) return automation.change(f);
      if (ai && f.get('action')?.startsWith('ai')) return ai.change(f);
      if (publishing && f.get('action')?.startsWith('seo')) return publishing.change(f,task,launch,ai);
      const row=task(f.get('id'));
      const action=f.get('action'),note=(f.get('note')??row.note).trim();
      if (note.length>500) fail(400,'备注最多 500 字。');
      const allowed=transitions[row.state];
      if (action!=='save' && !Object.hasOwn(allowed,action)) fail(400,'无法执行这一步。');
      if (String(row.version)!==f.get('version')) fail(409,'任务已更新，请刷新后重试。');
      if (JSON.parse(row.seed).trial && (action==='restore' || (action==='start' && !planner?.trials)))
        fail(409,'已结束或未启用的复测不能重新开工。');
      if (action==='start' || (action==='restore' && row.launched && publishing?.replaced(row))) planner?.limits?.check(row.id);
      if (action==='restore' && row.launched && publishing?.replaced(row)) {
        run(`UPDATE optimization_tasks SET state='doing',updated=?,launched=NULL,baseline=NULL,result='{}',version=version+1
          WHERE id=? AND version=?`,Date.now(),row.id,row.version);
        costs?.restart(row);
        return 'doing';
      }
      const state=action==='save'?row.state:action==='restore' && row.launched?'watch':allowed[action];
      const now=Date.now();
      let {launched,baseline}=row;
      if (action==='launch') {
        launched=now;
        const metrics=reader()(JSON.parse(row.seed));
        if (!Object.keys(metrics).length) fail(400,'没有可用报表，请先同步或启用本站转化，再记录上线。');
        baseline=JSON.stringify(metrics);
      }
      if (action==='finish' && !ready(row)) fail(400,'观察期尚未结束。');
      const track=action==='launch' && planner?.tracking();
      const transactional=track || !!costs;
      if (transactional) db.exec('SAVEPOINT plan_launch');
      try {
        if (!run(`UPDATE optimization_tasks SET state=?,note=?,updated=?,launched=?,baseline=?,version=version+1
          WHERE id=? AND version=?`,state,note,now,launched,baseline,row.id,row.version).changes)
          fail(409,'任务已更新，请刷新后重试。');
        if (track) planner.record(row,now,JSON.parse(baseline));
        costs?.transition(row,action,now,automatic);
        if (transactional) db.exec('RELEASE plan_launch');
      } catch (e) {
        if (transactional) db.exec('ROLLBACK TO plan_launch; RELEASE plan_launch');
        throw e;
      }
      return state;
    }
    function due(row) {
      return Math.floor(row.launched/day)*day+(JSON.parse(row.baseline).gsc?31:29)*day;
    }
    function ready(row) {
      const result=JSON.parse(row.result);
      return Object.keys(result).length>0 && today()>=due(row) && Object.keys(JSON.parse(row.baseline)).every(k=>result[k]);
    }

    function comparison(row,seed) {
      const before=JSON.parse(row.baseline),after=JSON.parse(row.result);
      const metrics=[
        ['gsc','rank',seed.kind==='site'?'全站平均排名':'关键词平均排名'],['gsc','ctr','搜索点击率'],
        ['ga4','sessions','全站会话数'],['ga4','views','工具页浏览量'],
        ['ga4','uses',seed.tool?'工具成功使用次数':'全站成功使用次数'],
        ['conversion','rate',seed.tool?'工具收入转化率':'全站收入转化率']
      ];
      const cards=metrics.map(([key,field,label])=>{
        if ((key==='gsc' && !seed.keyword && seed.kind!=='site') || (field==='views' && seed.path===null)) return '';
        const a=before[key],b=after[key],x=a?.[field],y=b?.[field];
        const rank=field==='rank',percent=field==='rate' || field==='ctr';
        const fmt=n=>n==null?'—':rank?n.toFixed(1):percent?(100*n).toFixed(2)+'%':n.toLocaleString('en-US');
        let delta=!a?'未记录基线':x==null?'优化前无样本':!b?'等待完整报表':y==null?'优化后无样本':'持平';
        let color='#536968';
        if (x!=null && y!=null) {
          const d=Number(((rank?x-y:y-x)*(percent?100:1)).toFixed(percent?2:rank?1:0));
          if (d) {
            delta=(d>0?'↑ 提升 ':'↓ 下降 ')+Math.abs(d)+(rank?' 位':percent?' 个百分点':'');
            color=d>0?'#155b4f':'#963327';
          }
        }
        const ratio=v=>v?.visits?v.retained+'/'+v.visits:'—';
        return `<article><small>${label}</small><strong style="font-size:19px">${fmt(x)} → ${fmt(y)}</strong>
          <small style="color:${color}">${delta}</small>${field==='rate'?'<small>'+ratio(a)+' → '+ratio(b)+
          (a?.visits<30 || b?.visits<30?' · 样本偏少':'')+'</small>':''}</article>`;
      }).join('');
      const period=v=>v?date(v.start)+' 至 '+date(v.end):'待同步';
      const ranges=Object.entries({gsc:'Search Console',ga4:'GA4',conversion:'本站转化'}).map(([key,label])=>
        before[key]?'<small>'+label+'　'+period(before[key])+' → '+period(after[key])+'</small>':'').join('');
      const status=row.state==='done'?'已复盘':row.state==='archived'?'已搁置':ready(row)?'可复盘':!ranges?'没有可比基线':
        today()>=due(row)?'等待数据，请检查同步状态及资源是否一致':'预计 '+date(due(row))+' 起可复盘';
      return `<p><b>${status}</b> · 上线于 ${when(row.launched)} UTC</p>
        <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));margin-bottom:12px">${cards}</div>${ranges}
        <small>${seed.keyword?(seed.kind==='query'?'全站搜索词':'对应页面搜索词')+'「'+esc(seed.keyword)+'」 · ':''}左侧为优化前，右侧为优化后。— 表示暂无数据。</small>`;
    }
    function card(row,user) {
      const seed=JSON.parse(row.seed);
      const link=seed.tool?'<a href="'+esc(site.base+(seed.path??'#tool-'+seed.tool))+'" target="_blank" rel="noopener noreferrer">'+esc(seed.label)+' ↗</a>':'全站';
      const options={start:'开始处理',launch:'记录上线',archive:'搁置',restore:row.launched && publishing?.replaced(row)?'重新处理并清空本轮对比':'恢复任务',finish:'完成复盘'};
      const actions=Object.keys(transitions[row.state]).filter(k=>
        (k!=='restore' || !seed.trial) && (k!=='finish' || ready(row)) &&
        (k!=='start' || (seed.trial?planner?.trials && !planner.limits.reason(row.id):!planner?.limits?.paused(row.id)))).map(k=>
        button(options[k],k,k==='archive'?'class="secondary"':'')).join('');
      const title=seed.kind==='query'?'「'+esc(seed.keyword)+'」':link;
      const notes=`<details${row.state==='doing'?' open':''}><summary>${row.note?'查看或修改记录':'添加执行记录'}</summary>
        <label>改动与复盘备注<textarea name="note" rows="2" maxlength="500" placeholder="例如，调整了哪个标题，下一步验证什么">${esc(row.note)}</textarea></label>
        ${button('保存备注','save','class="secondary"')}</details>`;
      return `<article data-task="${row.state}" id="task-${row.id}">
        <small>${states[row.state]}　·　${seed.report?'AI 运营建议':seed.kind==='query'?link:'工具优化'}　·　最近更新 ${when(row.updated)} UTC</small>
        <h2 style="margin:6px 0">${title} · ${esc(seed.goal)}</h2>
        ${seed.report && reports?'<a href="'+home+'?reports=1&amp;kind='+esc(seed.report.kind)+'&amp;start='+seed.report.start+'">查看来源报告 · '+date(seed.report.start)+' →</a>':''}
        <p>${esc(seed.reason)}${esc(seed.action)}</p>
        ${planner?.details(user,row)||''}
        ${automation?.details(row)||''}
        ${publishing?publishing.entry(row,user):''}
        ${row.launched?comparison(row,seed):''}
        ${row.state==='doing'?'<small>手动上线时，请先实际发布改动，再于当天记录上线。系统会锁定基线，记录时间无法修改。</small>':''}
        ${form(user,'admin/tasks',hiddenInput('id',row.id)+hiddenInput('version',row.version)+notes+actions)}
      </article>`;
    }
    function page(user,url) {
      if (planner && url.searchParams.has('plan')) {
        refresh();
        return planner.page(user,url);
      }
      if (planner?.enabled() && url.searchParams.has('focus')) refresh();
      if (url.searchParams.has('focus')) return '<a href="'+home+'">← 返回任务列表</a>'+card(task(url.searchParams.get('focus')),user);
      if (reports && url.searchParams.has('reports')) return reports.page(user,url);
      if (automation && url.searchParams.has('automation')) return automation.page(user);
      if (ai && url.searchParams.has('batch')) return ai.batch(user,url,automation);
      if (publishing && url.searchParams.has('preview')) return publishing.preview(user,url,task,ai,automation);
      if (publishing && url.searchParams.has('history')) return publishing.history(user,url);
      refresh();
      if (ai && url.searchParams.has('ai')) return ai.page(user,url);
      const counts=Object.fromEntries(all('SELECT state,count(*) n FROM optimization_tasks WHERE scope=? GROUP BY state',scope).map(r=>[r.state,r.n]));
      const filter=url.searchParams.get('state');
      const state=Object.hasOwn(states,filter)?filter:'active';
      const active=(counts.todo||0)+(counts.doing||0)+(counts.watch||0);
      const size=10,total=state==='active'?active:counts[state]||0;
      const last=Math.max(1,Math.ceil(total/size));
      const current=Math.min(last,Math.max(1,parseInt(url.searchParams.get('page'),10)||1));
      const where=state==='active'?"state IN ('todo','doing','watch')":'state=?';
      const rows=planner?.list(state,size,(current-1)*size)??all(`SELECT * FROM optimization_tasks WHERE scope=? AND ${where}
        ORDER BY CASE state WHEN 'doing' THEN 0 WHEN 'watch' THEN 1 ELSE 2 END,updated DESC,rowid LIMIT ? OFFSET ?`,
        scope,...(state==='active'?[]:[state]),size,(current-1)*size);
      const tabs=Object.entries({active:'未完成',...states}).map(([key,label])=>
        `<a href="${home}?state=${key}"${state===key?' aria-current="page"':''}>${label} ${key==='active'?active:counts[key]||0}</a>`).join('');
      const turn=n=>home+'?state='+state+'&amp;page='+n;
      return `<small>从<a href="${store}admin/insights">优化建议</a>自动建任务。${publishing?'在后台发布时自动记录上线，手动部署请自行登记。':'开始处理后自行发布改动，再记录上线。'}对比前后各 28 天。</small>
        ${planner?.limits?.notice()||''}
        ${planner?'<p><a href="'+home+'?plan=1">任务优先级与优化计划 →</a>'+(planner.enabled()?'　按优先级排序':'')+'</p>':''}
        ${reports?'<p><a href="'+home+'?reports=1">运营报告与邮件通知 →</a></p>':''}
        ${automation?'<p><a href="'+home+'?automation=1">定时优化与复盘 →</a></p>':''}
        ${ai?'<p><a class="secondary" style="display:inline-block;padding:8px 14px;border-radius:9px" href="'+home+'?ai=1">AI 批量生成与审核 →</a></p>':''}
        ${publishing?.historyLink||''}
        <nav aria-label="任务进度">${tabs}</nav>
        <details><summary>如何比较优化效果</summary>
          <p>每 15 分钟及打开本页时检查重点工具与前 20 个机会词，同一目标和建议去重。搁置或复盘后不重复创建。自动化需另行开启。</p>
          <p>上线时保存最新的完整 28 天汇总，跳过上线当天。各来源分别保存第一份符合条件的后续 28 天报表。GA4 按资源时区，搜索按太平洋时间，本站按 UTC，以 UTC 上线日期划分。同步延迟或中断会推迟复盘。</p>
          <p>平均排名数字越小越好。点击率和转化率比较百分点。收入转化率为扣除退款等后仍有收入的访问数除以同意统计的访问数，按快照时点计算。工具只统计首次成功使用该工具的访问及之后创建的订单。</p>
          <p>仅使用已启用的来源。没有匹配页时使用全站数据，无法归因给某个关键词。未进入报表、刚开始采集或不足 30 次访问时请谨慎判断。前后变化不能证明因果。</p>
          <a href="${store}admin/analytics">核对数据源与同步时间 →</a></details>
        ${rows.map(r=>card(r,user)).join('')||'<article>本组暂无任务。新站请先积累使用数据，并检查流量和搜索报表。</article>'}
        ${last>1?'<nav>'+(current>1?'<a href="'+turn(current-1)+'">上一页</a>':'')+current+' / '+last+
          (current<last?'<a href="'+turn(current+1)+'">下一页</a>':'')+'</nav>':''}`;
    }
    return {page,change,automation,reports,planner};
  };
})(typeof window!=='undefined'?window:globalThis);
