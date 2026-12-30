// Opt-in, single-instance scheduler embedded only in the private Node deployment.
(function(global) {
  global.QuestSiteAutomation=function createAutomation(ctx) {
    const {scope,db,one,run,all,esc,when,form,hiddenInput,button,fail,token,home,task,launch,
      ai,publishing:pub,refresh,ready,site,analytics,sync}=ctx;
    const minute=60000,day=1440*minute;
    const metrics={use:'每百次工具页浏览的成功使用次数',ctr:'本页目标词点击率',income:'工具收入转化率'};
    const defaults={time:'01:00',limit:2,metric:'use',drop:30,min:200,revision:0};
    const back={query:'automation=1&saved=1'};
    db.exec(`CREATE TABLE IF NOT EXISTS auto_config(scope TEXT PRIMARY KEY,spec TEXT NOT NULL,due INTEGER);
      CREATE TABLE IF NOT EXISTS auto_runs(scope TEXT,at INTEGER,message TEXT,batch TEXT);
      CREATE INDEX IF NOT EXISTS auto_recent ON auto_runs(scope,at);
      CREATE TABLE IF NOT EXISTS auto_plans(scope TEXT,task TEXT,created INTEGER,batch TEXT,plan TEXT,PRIMARY KEY(scope,task));
      CREATE TABLE IF NOT EXISTS auto_posts(scope TEXT,id TEXT PRIMARY KEY,due INTEGER,payload TEXT,state TEXT,message TEXT);
      CREATE INDEX IF NOT EXISTS auto_due ON auto_posts(scope,state,due);
      CREATE TABLE IF NOT EXISTS auto_watch(scope TEXT,task TEXT,launched INTEGER,page TEXT,seq INTEGER,policy TEXT,
        PRIMARY KEY(scope,task,launched));
      CREATE TABLE IF NOT EXISTS auto_reviews(scope TEXT,task TEXT,launched INTEGER,at INTEGER,message TEXT,
        PRIMARY KEY(scope,task,launched))`);
    const config=()=>one('SELECT * FROM auto_config WHERE scope=?',scope);
    const settings=()=>JSON.parse(config()?.spec||'null')||defaults;
    const log=(message,batch=null)=>run('INSERT INTO auto_runs VALUES(?,?,?,?)',scope,Date.now(),message,batch);
    const pending=()=>all("SELECT * FROM auto_posts WHERE scope=? AND state='pending' ORDER BY due",scope);
    const active=r=>r.analysis || r.review;
    function next(time,now) {
      const [h,m]=time.split(':').map(Number);
      const today=Math.floor(now/day)*day+(60*h+m)*minute;
      return today>now?today:today+day;
    }
    function configure(f) {
      const previous=settings();
      if (f.get('revision')!==String(previous.revision)) fail(409,'设置已变化，请刷新后重新确认。');
      const enabled=k=>f.get(k)==='yes';
      const number=(k,min,max)=>{
        const v=Number(f.get(k));
        if (!Number.isInteger(v) || v<min || v>max) fail(400,'请检查自动化数值范围。');
        return v;
      };
      const spec={revision:previous.revision+1,analysis:enabled('analysis'),drafts:enabled('drafts'),
        review:enabled('review'),schedule:enabled('schedule'),rollback:enabled('rollback'),
        time:f.get('time'),limit:number('limit',1,5),drop:number('drop',20,90),min:number('min',100,100000),
        metric:f.get('metric')};
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(spec.time) || !Object.hasOwn(metrics,spec.metric)) fail(400,'请核对时间和复盘指标。');
      if (spec.drafts) {
        if (!spec.analysis || !ai || ai.disabled) fail(400,'自动生成需要开启每日分析并完成 AI 配置。');
        spec.provider=ai.provider;
      }
      if (spec.schedule && !pub) fail(400,'请先开启内容发布。');
      if (spec.rollback) {
        if (!spec.review || !pub || pub.shared) fail(400,'自动回滚需要自动复盘及独立工具网址。');
        if (!site.admin[{use:'ga4Sync',ctr:'gscSync',income:'conversion'}[spec.metric]]) fail(400,'请选用已开启的指标。');
        // Changing the rule never opts an existing observation into a new rollback policy.
        const policy=s=>[s.metric,s.drop,s.min].join('/');
        spec.policy=previous.rollback && policy(spec)===policy(previous)?previous.policy:token();
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        run('INSERT OR REPLACE INTO auto_config VALUES(?,?,?)',scope,JSON.stringify(spec),active(spec)?next(spec.time,Date.now()):null);
        if (!spec.schedule) run("UPDATE auto_posts SET state='cancelled',message='已关闭预约发布' WHERE scope=? AND state='pending'",scope);
        log('已保存设置 · '+(['analysis','drafts','schedule','review','rollback'].filter(k=>spec[k]).length||0)+' 项启用');
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      return back;
    }
    function locked() {
      const ids=new Set();
      for (const post of pending()) for (const t of JSON.parse(post.payload).tasks) ids.add(t);
      if (ai) for (const r of all(`SELECT task FROM seo_ai_jobs WHERE scope=? AND created>? AND state IN
        ('queued','running','review','approved','returned')`,scope,Date.now()-7*day)) ids.add(r.task);
      return ids;
    }
    function scheduleFields() {
      if (!settings().schedule) return '';
      return `<details><summary>改为预约发布</summary>
        <label>发布时间（UTC）<input type="datetime-local" name="publishAt"></label>
        <small>请先勾选上方确认。预约须在草稿有效期内，发布前会再次核对版本和审核状态。</small>
        ${button('确认预约','autoSchedule','class="secondary"')}</details>`;
    }
    function schedule(f) {
      if (!pub || !settings().schedule || f.get('confirm')!=='yes') fail(400,'请开启预约发布并勾选确认。');
      const input=f.get('publishAt')||'',at=Date.parse(input+'Z');
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input) || !Number.isFinite(at) ||
          new Date(at).toISOString().slice(0,16)!==input || at<=Date.now()) fail(400,'请选择未来的 UTC 时间。');
      const batch=f.get('batch'),ids=batch?f.getAll('publish'):[f.get('draft')];
      if (!ids.length || ids.length>5 || ids.some(id=>!id || id.startsWith('ai-')!==!!batch) || (batch && !ai))
        fail(400,'请选择已确认的草稿。');
      if (batch) ai.validate(ids,batch,at);
      const tasks=[],files=[],labels=[];
      const reserved=new Set(pending().flatMap(r=>JSON.parse(r.payload).files));
      for (const id of ids) {
        const {draft,p}=pub.open(id);
        if (!draft.task || draft.restored || draft.created+7*day<=at) fail(400,'只能预约有效期内的内容草稿。');
        const row=task(draft.task);
        ctx.limits?.check(row.id);
        if (row.version!==draft.version || !['todo','doing'].includes(row.state)) fail(409,'任务已变化。');
        if (files.includes(p.file) || reserved.has(p.file)) fail(409,'该网址已有预约，每个网址只能安排一份草稿。');
        tasks.push(row.id);
        files.push(p.file);
        labels.push(p.label);
      }
      run("INSERT INTO auto_posts VALUES(?,?,?,?,'pending','等待发布')",scope,token(),at,JSON.stringify({batch,ids,tasks,files,labels}));
      return back;
    }
    function publishDue(now) {
      for (const post of pending()) {
        if (post.due>now) break;
        const payload=JSON.parse(post.payload);
        const update=(state,message)=>{
          run('UPDATE auto_posts SET state=?,message=? WHERE scope=? AND id=?',state,message,scope,post.id);
          ctx.reports?.notify(state==='published'?'published':'failure',post.id,
            payload.labels.join('、')+' · 预约时间 '+when(post.due)+' UTC。'+message,home+'?automation=1');
        };
        if (now-post.due>30*minute) {update('missed','迟到超过 30 分钟，已跳过'); continue;}
        try {
          for (const id of payload.tasks) ctx.limits?.check(id);
          const record=()=>update('published','已发布 · '+when(Date.now())+' UTC');
          if (payload.batch) {
            if (!ai) fail(409,'未启用 AI 审核。');
            ai.publishApproved(payload.ids,payload.batch,record);
          } else pub.publish(payload.ids,launch,record);
        } catch (e) {
          update('failed',e.status && e.status<500?'未发布 · '+e.message:'未发布，请检查服务与数据库。');
        }
      }
    }

    function generate(ranked,spec,now) {
      if (!ai || ai.disabled || spec.provider!==ai.provider) { log('AI 已跳过，请核对模型、服务商及授权。'); return; }
      const block=ctx.limits?.reason('',true);
      if (block) { log('AI 已跳过 · '+block); return; }
      const rows=[],files=new Set();
      const midnight=Math.floor(now/day)*day;
      const spent=one('SELECT count(*) n FROM auto_plans WHERE scope=? AND created>=?',scope,midnight).n;
      const blocked=locked();
      for (const id of ranked) {
        if (rows.length+spent>=spec.limit) break;
        const row=task(id),seed=JSON.parse(row.seed),p=pub.byId(seed.tool);
        if (row.state!=='todo' || blocked.has(id) || !p || p.path!==seed.path || files.has(p.file)) continue;
        if (one('SELECT 1 FROM auto_plans WHERE scope=? AND task=?',scope,id) ||
            one('SELECT 1 FROM seo_drafts WHERE task=? AND created>?',id,now-7*day) ||
            one("SELECT 1 FROM optimization_tasks WHERE scope=? AND state='watch' AND json_extract(seed,'$.tool')=?",scope,p.id)) continue;
        rows.push(row);
        files.add(p.file);
      }
      if (!rows.length) { log('AI 未提交 · 暂无符合条件的新任务或已达今日上限。'); return; }
      ai.automatic(rows,{
        active:()=>{const s=settings();return s.drafts && s.provider===ai.provider;},
        claim(batch,items) {
          for (const item of items) run('INSERT INTO auto_plans VALUES(?,?,?,?,NULL)',scope,item.id,now,batch);
          log('AI 已提交 '+items.length+' 项 · 完成后请逐篇审核',batch);
        },
        complete(id,plan,batch) {
          run('UPDATE auto_plans SET plan=? WHERE scope=? AND task=? AND batch=?',plan,scope,id,batch);
          run("UPDATE seo_ai_jobs SET summary=summary||? WHERE scope=? AND task=? AND batch=?",'\nAI 执行建议　'+plan,scope,id,batch);
        }
      });
    }

    // Enroll only newly published independent pages. Manual launches never acquire rollback rights.
    pub?.observe((p,draft,seq)=>{
      const spec=settings();
      if (!spec.rollback || pub.shared || !draft.task) return;
      const row=task(draft.task),seed=JSON.parse(row.seed);
      if (seed.tool===p.id && seed.path===p.path)
        run('INSERT INTO auto_watch VALUES(?,?,?,?,?,?)',scope,row.id,row.launched,p.key,seq,spec.policy);
    });
    function rate(data,key) {
      if (key==='use') return [data.ga4?.uses,data.ga4?.views];
      if (key==='ctr') return [data.gsc?.page?.clicks,data.gsc?.page?.impressions];
      return [data.conversion?.retained,data.conversion?.visits];
    }
    function evaluate(row,spec) {
      const before=JSON.parse(row.baseline),after=JSON.parse(row.result);
      const key=spec.metric,source={use:'ga4',ctr:'gsc',income:'conversion'}[key];
      const [a,n]=rate(before,key),[b,m]=rate(after,key);
      const fmt=v=>(v*100).toFixed(2)+(key==='use'?' 次':'%');
      const measured=[a,b,n,m].every(Number.isFinite) && n>0 && m>0;
      const change=measured && a>0?(b/m)/(a/n)-1:null;
      const summary=metrics[key]+' · '+(measured?fmt(a/n)+' → '+fmt(b/m):'样本缺失')+
        (change===null?'':' · 相对'+(change>=0?'上升 ':'下降 ')+Math.abs(change*100).toFixed(1)+'%');
      if (!measured || n<spec.min || m<spec.min || a<10) return {summary,reason:'样本不足，建议继续观察'};
      if (change>=0) return {summary,reason:'表现持平或改善'};
      if (-change*100+1e-8<spec.drop) return {summary,reason:'降幅未达阈值'};
      if (!spec.rollback || !pub || pub.shared) return {summary,reason:'建议人工复核'};
      const guard=one('SELECT * FROM auto_watch WHERE scope=? AND task=? AND launched=?',scope,row.id,row.launched);
      const p=pub.pages.find(t=>t.key===guard?.page);
      if (!p || guard.policy!==spec.policy || pub.current(p).last?.seq!==guard.seq)
        return {summary,reason:'未授权此版本或规则已变化'};
      const x=before[source],y=after[source],launchDay=Math.floor(row.launched/day)*day;
      if (x.syncFailed || y.syncFailed || x.scope!==y.scope || x.end-x.start!==27*day || y.end-y.start!==27*day ||
          x.end>=launchDay || x.end<launchDay-5*day || y.start<=launchDay || y.start>launchDay+3*day ||
          y.end<Date.now()-7*day || (key==='ctr' && x.page.url!==y.page.url))
        return {summary,reason:'数据周期或页面不一致'};
      if (source!=='conversion') {
        const state=analytics.sources.has(source) && sync.state(source);
        if (!state || state.disabled || state.last?.message!=='同步成功' || !(state.last.success>=Date.now()-3*day) ||
            analytics.snapshot(source)?.scope!==x.scope) return {summary,reason:'报表同步异常或数据源已更换'};
      } else if (!site.admin.conversion) return {summary,reason:'转化统计已关闭'};
      for (const k of Object.keys(metrics)) {
        if (k===key) continue;
        const [start,total]=rate(before,k),[end,count]=rate(after,k);
        if (total>=spec.min && count>=spec.min && start>=10 && end/count>=1.1*start/total)
          return {summary,reason:'其他指标显著上升，请人工判断'};
      }
      return {summary,p,seq:guard.seq};
    }
    function report(row) {
      const before=JSON.parse(row.baseline),after=JSON.parse(row.result);
      return [['gsc','rank','平均排名',n=>n.toFixed(1)],['ga4','sessions','全站会话',String],
        ['ga4','uses','成功使用',String],['conversion','rate','收入转化',n=>(n*100).toFixed(2)+'%']]
        .filter(([key])=>before[key]).map(([key,field,name,format])=>{
          const display=data=>Number.isFinite(data[key]?.[field])?format(data[key][field]):'—';
          return name+' '+display(before)+' → '+display(after);
        }).join('，');
    }
    function review(spec,now) {
      const rows=all("SELECT * FROM optimization_tasks WHERE scope=? AND state='watch'",scope);
      let count=0;
      for (const row of rows) {
        if (!ready(row)) continue;
        const result=evaluate(row,spec);
        const remember=message=>run('INSERT INTO auto_reviews VALUES(?,?,?,?,?)',scope,row.id,row.launched,now,message);
        const subject=JSON.parse(row.seed);
        const prefix=(subject.label||'全站')+(subject.keyword?'「'+subject.keyword+'」':'')+' · '+result.summary+'。'+report(row)+'。';
        if (result.p) {
          try {
            pub.undo(result.p,result.seq,row.id,(_,seq)=>{
              const outcome='已自动回滚 #'+result.seq+'，新版本 #'+seq+'。';
              remember(prefix+outcome);
              ctx.reports?.notify('rollback',String(seq),result.p.label+' · '+result.summary+'。'+outcome,home+'?history='+result.p.id);
            });
            count++;
            continue;
          } catch { result.reason='回滚未执行，请检查版本和页面内容'; }
        }
        db.exec('BEGIN IMMEDIATE');
        try {
          remember(prefix+result.reason+'，保留线上版本。');
          run("UPDATE optimization_tasks SET state='done',version=version+1,updated=? WHERE scope=? AND id=? AND state='watch'",now,scope,row.id);
          db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
        count++;
      }
      log('复盘完成 '+count+' 项 · 仍在等待完整数据 '+(rows.length-count)+' 项');
    }
    function daily(spec,now) {
      const ranked=refresh();
      if (spec.analysis) log('已分析同步数据 · '+ranked.length+' 项优化机会，按目标与行动去重');
      if (spec.review) review(spec,now);
      if (spec.analysis && spec.drafts) generate(ranked,spec,now);
    }
    function tick() {
      try {
        const cfg=config();
        if (!cfg) return;
        const spec=JSON.parse(cfg.spec),now=Date.now();
        if (spec.schedule) publishDue(now);
        if (!active(spec) || !cfg.due || cfg.due>now) return;
        if ([...analytics.sources.keys()].some(key=>sync.state(key).busy)) return;
        if (run('UPDATE auto_config SET due=? WHERE scope=? AND due=?',next(spec.time,now),scope,cfg.due).changes) daily(spec,now);
      } catch (e) {
        try { log(e.status && e.status<500?'本轮部分跳过 · '+e.message:'定时执行异常，请检查数据库及报表配置。'); }
        catch { console.error('Automation database unavailable'); }
      }
    }
    function change(f) {
      const action=f.get('action');
      if (action==='autoConfig') return configure(f);
      if (action==='autoCancel') {
        if (!run("UPDATE auto_posts SET state='cancelled',message='管理员已取消' WHERE scope=? AND id=? AND state='pending'",
          scope,f.get('post')||'').changes) fail(409,'预约状态已变化。');
        return back;
      }
      if (action==='autoSchedule') return schedule(f);
      fail(400,'无效的定时操作。');
    }
    function details(row) {
      const plan=one('SELECT plan FROM auto_plans WHERE scope=? AND task=?',scope,row.id);
      const report=row.launched && one('SELECT message FROM auto_reviews WHERE scope=? AND task=? AND launched=?',scope,row.id,row.launched);
      return (plan?.plan?'<p><strong>AI 执行任务</strong>　'+esc(plan.plan)+'</p>':'')+
        (report?'<p><strong>自动复盘</strong>　'+esc(report.message)+'</p>':'');
    }
    function scheduleList(user) {
      const rows=all(`SELECT * FROM auto_posts WHERE scope=? ORDER BY state='pending' DESC,
        CASE WHEN state='pending' THEN due ELSE -due END LIMIT 30`,scope);
      return rows.map(r=>`<article data-post="${r.state}"><strong>${esc(JSON.parse(r.payload).labels.join('、'))}</strong>
        <small>${when(r.due)} UTC · ${esc(r.message)}</small>
        ${r.state==='pending'?form(user,'admin/tasks',hiddenInput('post',r.id)+button('取消预约','autoCancel','class="secondary"')):''}</article>`).join('')||'<small>暂无预约。可在本地草稿预览或 AI 批次审核通过后指定时间。</small>';
    }
    function page(user) {
      const s=settings(),due=config()?.due;
      const toggle=(name,label,disabled=false)=>`<label><input type="checkbox" name="${name}" value="yes"${s[name]&&!disabled&&!(name==='drafts'&&changed)?' checked':''}${disabled?' disabled':''}> ${esc(label)}</label>`;
      const num=(name,label,min,max)=>`<label>${label}<input type="number" required name="${name}" min="${min}" max="${max}" value="${s[name]}"></label>`;
      const reports=all('SELECT * FROM auto_reviews WHERE scope=? ORDER BY at DESC LIMIT 20',scope);
      const logs=all('SELECT * FROM auto_runs WHERE scope=? ORDER BY at DESC,rowid DESC LIMIT 20',scope);
      const aiReason=!ai?'需先开启 AI 批量生成':ai.disabled;
      const changed=s.drafts && ai && s.provider!==ai.provider;
      return `<a href="${home}">← 任务列表</a><h2>定时优化与复盘</h2>
        <article style="background:#edf6f1"><strong>${due?'下次运行　'+when(due)+' UTC':'每日计划未开启'}</strong>
        <small>所有时间均为 UTC。服务器需持续运行。每分钟核对发布队列，迟到超过 30 分钟将跳过。</small>
        <a href="#queue">预约记录 ${pending().length}</a>　<a href="#reviews">复盘结论</a>　<a href="#runs">运行记录</a></article>
        ${form(user,'admin/tasks',hiddenInput('revision',s.revision)+`
          <article><strong>每日分析与 AI 草稿</strong>
          <div class="tiles"><label>每日执行时间（UTC）<input type="time" required name="time" value="${s.time}"></label>
          ${num('limit','AI 每日任务上限',1,5)}</div>
          ${toggle('analysis','定时分析最新报表并整理优化机会')}
          <small>沿用已同步的统计数据，保留原任务中心每 15 分钟刷新的功能。</small>
          ${changed?'<small>服务商或模型已变更，自动调用已暂停。请核对后重新授权。</small>':''}
          ${toggle('drafts','同意定时调用 AI 生成执行任务和英文草稿',!!aiReason)}
          <small>${aiReason?esc(aiReason):'需开启定时分析。向 '+esc(ai.provider)+' 发送筛选后的搜索词、汇总数据及公开页面内容，可能产生费用。仅选择当前有数据且已匹配工具的待处理任务，自动调用每项一次。草稿需人工审核。'}</small></article>
          <article><strong>发布与复盘</strong>
          ${toggle('schedule','允许手动预约已确认的草稿，关闭时取消全部待发布预约',!pub)}
          ${!pub?'<small>预约和回滚需开启内容发布。</small>':''}
          ${toggle('review','每日自动复盘已满观察期的任务')}
          <small>每项对比前后各 28 天，跳过上线日。完整数据到齐后保存结论。</small>
          <label>复盘主指标<select name="metric">${Object.entries(metrics).map(([k,v])=>
            '<option value="'+k+'"'+(s.metric===k?' selected':'')+'>'+v+'</option>').join('')}</select></label>
          <div class="tiles">${num('min','每期最少浏览、展示或访问',100,100000)}${num('drop','相对降幅阈值（%）',20,90)}</div>
          ${toggle('rollback','允许按上述规则自动回滚表现不佳的版本',!pub || pub.shared)}
          <small>需开启自动复盘，仅适用于此后由后台发布的独立工具页。两期分母均达标、优化前至少 10 次成功事件、主指标相对下降达到阈值才可回滚。换版、门槛变更、样本不足、数据异常或其他达标指标上升至少 10% 时保留原页。变化不一定由本次优化引起。</small>
          </article>`+button('保存自动化设置','autoConfig'))}
        <h2 id="queue">预约记录</h2>${scheduleList(user)}
        <h2 id="reviews">复盘结论</h2>${reports.map(r=>'<article>'+esc(r.message)+'<small>'+when(r.at)+' UTC</small></article>').join('')||'<small>尚无自动复盘结论。</small>'}
        <h2 id="runs">运行记录</h2>${logs.map(r=>'<article><small>'+when(r.at)+' UTC</small>'+esc(r.message)+
          (ai && r.batch && r.at>Date.now()-7*day?'　<a href="'+home+'?batch='+r.batch+'">查看批次 →</a>':'')+'</article>').join('')||'<small>暂无运行记录。</small>'}`;
    }
    setInterval(tick,minute).unref();
    return {change,page,tick,details,locked,scheduleFields};
  };
})(typeof window!=='undefined'?window:globalThis);
