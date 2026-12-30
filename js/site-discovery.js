// Private Node export. Only fixed vocabulary and aggregated outcomes cross site boundaries.
(function(global) {
  global.QuestSiteDiscovery=function discovery(ctx) {
    const {db,one,all,run,scope,live,site,env,digest,config,esc,fail,submit,hiddenInput,button,
      catalog,issues,issueOf,summarize,active,reuse,metrics,when}=ctx;
    const {disabled,endpoint,model,key,send}=aiClient(ctx);
    const provider=disabled?'':digest(JSON.stringify([endpoint.href,model]));
    const day=86400000,mode=live?'live':'sandbox',source=digest('experience/'+scope);
    const dir=env.STRATEGY_POOL_DIR?.trim()||'',poolId=dir?digest(dir):'';
    const tools={compress:'图片压缩',convert:'图片转换',resize:'图片尺寸调整',crop:'图片裁剪',rotate:'图片旋转',pdf:'图片转 PDF',json:'JSON',qr:'二维码',timestamp:'时间戳',
      words:'字数统计',discount:'折扣',timer:'倒计时',percent:'百分比',site:'全站'};
    const layouts={single:'单工具',pages:'多页面',hub:'单页工具箱'};
    const offers={ad:'广告',affiliate:'联盟',paid:'付费',support:'赞助',none:'未配置变现'};
    const areas={intro:'简介',input:'输入区',result:'结果区',guide:'教程',faq:'常见问题',nav:'导航'};
    const methods={sample:'增加一个可验证的示例',shorten:'精简为一个关键步骤',compare:'增加操作前后对照',
      error:'补充常见错误的修复提示',next:'突出一个下一步操作',clarify:'明确适用条件与限制'};
    const schema={traffic:['clicks','views','visits','sessions'],conversion:['rate','income'],efficiency:['cost','income','uses']};
    const measures={...metrics,rate:'转化率',income:'收入增量',cost:'执行成本',uses:'工具使用次数'};
    function operation(id,issue) {
      if (!Object.hasOwn(catalog,issue) || typeof id!=='string') return;
      if (Object.hasOwn(catalog[issue],id)) return catalog[issue][id];
      const [kind,area,method,metric,...extra]=id.split('.');
      if (kind!=='idea' || extra.length || !Object.hasOwn(areas,area) || !Object.hasOwn(methods,method) ||
          !schema[issue].includes(metric)) return;
      return '在'+areas[area]+methods[method]+'，对比'+measures[metric];
    }
    function profile(tool) {
      const list=site.insightTools||[],t=list.find(v=>v.id===tool);
      const kinds=t?.offers||list.flatMap(v=>v.offers||[]);
      const offer=kinds.some(v=>['store','stripe','paypal','service'].includes(v))?'paid':
        kinds.includes('affiliate')?'affiliate':kinds.includes('ad')?'ad':kinds.includes('sponsor')?'support':'none';
      return {tool:t && Object.hasOwn(tools,t.id)?t.id:'site',layout:list.length<=1?'single':list.some(v=>v.path===null)?'hub':'pages',offer};
    }
    const signature=x=>[x.group,x.issue,x.tool,x.layout,x.offer].join('|');
    const context=x=>[tools[x.tool],layouts[x.layout],offers[x.offer],issues[x.issue]].join(' · ');
    const enabled=p=>active(p) && (p.poolIn || p.poolOut || p.discoverAI || p.matchAI || p.useIdeas);
    const authorized=p=>active(p) && !!provider && p.discoveryProvider===provider && p.meter && p.stopLoss;
    const shared=p=>active(p) && !!poolId && p.poolId===poolId && (p.poolIn || p.poolOut);
    db.exec(`CREATE TABLE IF NOT EXISTS strategy_ideas(scope TEXT,currency TEXT,segment TEXT,id TEXT,state TEXT,
        created INTEGER,detail TEXT,PRIMARY KEY(scope,currency,segment,id));
      CREATE TABLE IF NOT EXISTS discovery_runs(scope TEXT,day INTEGER,stamp TEXT,state TEXT,picks TEXT,PRIMARY KEY(scope,day));
      CREATE TABLE IF NOT EXISTS strategy_withdrawals(scope TEXT,pool TEXT,PRIMARY KEY(scope,pool));
      CREATE TABLE IF NOT EXISTS strategy_imports(scope TEXT,currency TEXT,source TEXT,at INTEGER,packet TEXT,
        PRIMARY KEY(scope,currency,source));`);
    run("UPDATE discovery_runs SET state='中断' WHERE scope=? AND state='分析中'",scope);
    let pool,packet,notice='',sources=0,matches=new Map(),pending,latestStamp='',status='',version;
    function configure(p,f) {
      for (const k of ['poolIn','poolOut','discoverAI','matchAI','useIdeas']) p[k]=f.get(k)==='yes';
      if ((p.poolIn || p.poolOut) && poolId) {
        if (f.get('poolId')!==poolId) fail(409,'共享目录已变更，请刷新后重新确认。');
        p.poolId=poolId;
      }
      if (!p.discoverAI && !p.matchAI) return;
      if (!provider || f.get('discoveryProvider')!==provider || f.get('meter')!=='yes' || !p.stopLoss)
        fail(400,'请开启 AI 费用记录和预算止损，并核对策略发现模型。');
      p.discoveryProvider=provider;
    }
    function settings(p) {
      const failed=one('SELECT 1 FROM strategy_withdrawals WHERE scope=?',scope);
      const toggle=(k,title,ai=false)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+
        (ai && disabled?'disabled':p[k] && (ai?authorized(p):k.startsWith('pool')?(p.poolId||'')===poolId:true)?'checked':'')+'> '+title+'</label>';
      return `<article><strong>AI 策略发现与多站共享</strong>${hiddenInput('discoveryProvider',provider)}${hiddenInput('poolId',poolId)}
        <div class="tiles">${toggle('discoverAI','AI 自动发现新策略',true)}${toggle('matchAI','AI 匹配高收益策略',true)}
          ${toggle('useIdeas','允许已审核新策略参与复测')}${toggle('poolOut','分享本站复测摘要')}${toggle('poolIn','接收其他站点经验')}</div>
        <small>先开启自动总结。AI 需启用费用记录和止损。每日 UTC 最多一次合并调用，发送工具类型、站点结构、变现类别和汇总表现。匹配时可附带接收到的经验，按公共费用记账。${esc(disabled || endpoint.host+' · '+model)}</small>
        ${failed?'<p>已停止写入，但旧摘要尚未撤回。请恢复原目录的写入权限，过期后接收方也会停止采用。</p>':''}
        <p>${dir?'已配置私有共享目录，开启后自动同步。':'可手动交换摘要。自动同步需配置 STRATEGY_POOL_DIR。'}</p>
        <small>同一私有目录仅限互相信任的站点。分享策略代号、工具和站点类型、复测次数、达标与亏损次数及 ROI。复用开关决定是否应用到后续任务，发布和预算仍按原规则执行。</small></article>`;
    }

    // An isolated file on a local volume, never the site's order or user database.
    function storage() {
      if (pool) return pool;
      if (!dir.startsWith('/') || dir.split('/').some(x=>x==='public' || x==='..')) throw Error('private directory required');
      const conn=new DatabaseSync(join(dir,'tool-strategies-'+mode+'.sqlite'));
      conn.exec('CREATE TABLE IF NOT EXISTS snapshots(source TEXT PRIMARY KEY,at INTEGER,packet TEXT)');
      pool=conn;
      return pool;
    }
    function withdraw(old,p) {
      if (!shared(old) || !old.poolOut || shared(p) && p.poolOut && old.currency===p.currency) return;
      run('INSERT OR IGNORE INTO strategy_withdrawals VALUES(?,?)',scope,poolId);
      retry();
    }
    function retry() {
      if (!poolId || !one('SELECT 1 FROM strategy_withdrawals WHERE scope=? AND pool=?',scope,poolId)) return;
      try {
        storage().prepare('DELETE FROM snapshots WHERE source=?').run(source);
        run('DELETE FROM strategy_withdrawals WHERE scope=? AND pool=?',scope,poolId);
      } catch { /* A missing volume must not prevent revocation of local consent. */ }
    }
    const validGroup=s=>typeof s==='string' && /^(usage|site|income|search)\/(visits|views|sessions|clicks)\/(total|ad|orders|affiliate|tool)$/.test(s);
    function parse(raw,p) {
      if (typeof raw!=='string' || raw.length>100000) throw Error();
      const x=JSON.parse(raw);
      if (x.format!==1 || x.mode!==mode || x.currency!==p.currency || x.source===source ||
          typeof x.source!=='string' || !/^[0-9a-f]{64}$/.test(x.source) || !Number.isSafeInteger(x.at) ||
          x.at>Date.now()+60000 || x.at<Date.now()-30*day || !Array.isArray(x.entries) || x.entries.length>100) throw Error();
      const seen=new Set();
      const entries=x.entries.map(({group,issue,id,tool,layout,offer,count,wins,losses,roi,state})=>{
        const item={group,issue,id,tool,layout,offer,count,wins,losses,roi,state};
        const k=signature(item)+'|'+id;
        if (!validGroup(group) || ![issue,tool,layout,offer].every(v=>typeof v==='string') ||
            !operation(id,issue) || !Object.hasOwn(tools,tool) || !Object.hasOwn(layouts,layout) || !Object.hasOwn(offers,offer) ||
            ![count,wins,losses].every(n=>Number.isSafeInteger(n) && n>=0 && n<=1000000) ||
            count<2 || wins+losses>count || !Number.isFinite(roi) || Math.abs(roi)>1e9 ||
            !(state==='prefer' && roi>0 && wins*2>count || state==='avoid' && losses>=1) || seen.has(k)) throw Error();
        seen.add(k);
        return item;
      });
      return {format:1,mode,source:x.source,currency:p.currency,at:x.at,entries};
    }
    function sync(p,records) {
      const now=Date.now(),peers=new Map();
      notice=''; packet=null;
      const read=raw=>{
        try {
          const x=parse(raw,p);
          if (!peers.has(x.source) || peers.get(x.source).at<x.at) peers.set(x.source,x);
        } catch { /* Old, incompatible and malformed packets are ignored. */ }
      };
      if (p.poolOut) {
        const entries=records.filter(r=>r.state!=='watch').slice(0,100);
        packet=JSON.stringify({format:1,mode,source,currency:p.currency,at:now,entries});
      }
      if (p.poolIn) for (const raw of ctx.networkPackets?.(p)||[]) read(raw);
      if (p.poolIn) for (const r of all('SELECT packet FROM strategy_imports WHERE scope=? AND currency=? AND at>=?',scope,p.currency,now-30*day)) read(r.packet);
      if (shared(p)) {
        try {
          const conn=storage();
          if (p.poolOut) conn.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?)').run(source,now,packet);
          if (p.poolIn) for (const r of conn.prepare('SELECT packet FROM snapshots WHERE source<>? AND at>=? ORDER BY source LIMIT 100').all(source,now-30*day)) read(r.packet);
          notice='私有目录同步正常';
        } catch { notice='共享目录不可用，请核对服务器路径和权限。本站仍可独立运行。'; }
      } else if (poolId && (p.poolIn || p.poolOut)) notice='共享目录已更改，请重新保存授权。';
      sources=peers.size;
      return [...peers.values()].flatMap(x=>x.entries);
    }

    function summaries(p,lessons) {
      const byTool=new Map();
      for (const l of lessons.values()) {
        if (l.excluded) continue;
        const k=signature({...l.profile,issue:l.issue,group:l.group})+'/'+l.id;
        if (!byTool.has(k)) byTool.set(k,[]);
        byTool.get(k).push(l);
      }
      return [...byTool.values()].map(items=>{
        const {group,issue,id,count,wins,losses,roi,state}=summarize(p,items);
        return {group,issue,id,...items[0].profile,count,wins,losses,roi:Math.round(roi*100)/100,state};
      });
    }
    const family=t=>['compress','convert','resize','crop','rotate','pdf'].includes(t)?'image':['discount','percent'].includes(t)?'math':['timestamp','timer'].includes(t)?'time':t;
    function rank(p,x,local,others) {
      const same=r=>r.group===x.group && r.issue===x.issue;
      const disabledIds=new Set(all("SELECT id FROM strategy_ideas WHERE scope=? AND currency=? AND segment=? AND state<>'approved'",scope,p.currency,signature(x)).map(r=>r.id));
      const own=local.filter(r=>same(r) && r.tool===x.tool && r.layout===x.layout && r.offer===x.offer);
      const peers=others.filter(r=>same(r) && r.count>=p.strategyMin && family(r.tool)===family(x.tool) &&
        (r.offer===x.offer || x.issue==='traffic' && r.tool===x.tool));
      const avoid=[...new Set([...own,...peers].filter(r=>r.state==='avoid').map(r=>r.id))];
      const scores=r=>(r.local?16:0)+(x.tool===r.tool?8:0)+(x.offer===r.offer?4:0)+(x.layout===r.layout?2:0);
      const candidates=[...own.map(r=>({...r,local:true})),...peers].filter(r=>r.state==='prefer' &&
        r.roi>=Math.max(p.roiFloor,p.trialGoal) && !avoid.includes(r.id) && !disabledIds.has(r.id) &&
        !own.some(s=>s.id===r.id && s.roi<0) && (!r.id.startsWith('idea.') || p.useIdeas));
      candidates.sort((a,b)=>scores(b)-scores(a) || b.roi-a.roi || b.count-a.count || a.id.localeCompare(b.id));
      const prefer=candidates.filter((r,i)=>candidates.findIndex(x=>x.id===r.id)===i).slice(0,5);
      return {x,prefer,avoid};
    }
    function refresh(p,lessons,queue,estimates,keyFor,byGroup,samples) {
      matches=new Map(); version=p.version; latestStamp=''; status='';
      if (!enabled(p)) return;
      const local=summaries(p,lessons),peers=sync(p,local),contexts=new Map();
      function add(seed,group) {
        const stats=byGroup.get(group),referenceOnly=stats?.roiPct==null || stats.count<p.strategyMin;
        // With too little local history, show peer matches without claiming a local loss or starting an experiment.
        const scenarios=referenceOnly?new Set(peers.filter(r=>r.group===group).map(r=>r.issue)):[issueOf(stats)];
        for (const issue of scenarios) {
          const x={group,issue,...profile(seed.tool)},segment=signature(x);
          if (contexts.has(segment)) continue;
          const match=rank(p,x,local,peers);
          if (referenceOnly && !match.prefer.length && !match.avoid.length) continue;
          matches.set(segment,{...match,referenceOnly});
          const m=ctx.capture(seed),ga=m.ga4?.syncFailed?null:m.ga4;
          const actual={samples:stats?.count||0,trafficDelta:stats?.trafficDelta,incomeDelta:stats?.incomeDelta,
            cost:stats?.actualCost,roiPct:stats?.roiPct,views:ga?.views,uses:ga?.uses,
            visits:m.conversion?.visits,conversionRate:m.conversion?.rate};
          const previous=local.filter(r=>signature(r)===segment);
          contexts.set(segment,{x,referenceOnly,actual,previous:previous.slice(0,8),candidates:p.matchAI?match.prefer:[],avoid:p.matchAI?match.avoid:[]});
        }
      }
      for (const r of queue) {
        const e=estimates.get(r.id),seed=JSON.parse(r.seed);
        if (!e.trial && !e.mismatch) add(seed,keyFor(seed,e));
      }
      for (const o of samples) if (!o.skip) add(o.seed,o.group);
      if (authorized(p)) analyze(p,[...contexts.values()].filter(c=>p.discoverAI && !c.referenceOnly || p.matchAI && c.candidates.length).slice(0,8));
      else if (p.discoverAI || p.matchAI) status='模型或授权已变化，请核对 AI 设置。';
    }
    const instruction='分析工具站运营数据。actual 的收入增量、成本、净 ROI 和流量变化来自同组已核实任务的中位数，其他为本站近期计数。'+
      '只返回 JSON {"ideas":[{"index":0,"area":"input","method":"sample","metric":"uses","why":"可验证假设","step":"具体单项改动"}],"picks":[{"index":0,"id":"候选原始代号"}]}。'+
      'index 从 0 开始。referenceOnly 为 true 时只能匹配候选，不生成新实验。discover 开启时根据实际数据提出最多三项不同于 previous 的新实验，每个场景最多一项。area 和 method 各从给定字典选一个，metric 必须来自该 issue 的指标列表。why 和 step 用简短中文纯文本，分别不超过 100 字。禁止链接、代码、隐私、支付操作或承诺收益。'+
      'match 开启时结合工具用途、页面布局、变现方式、样本量、亏损和 ROI，只从当前 candidates 选一项最合适的高收益方案，避开 avoid。不适用或功能未启用时返回空数组。';
    const clean=s=>typeof s==='string' && s.trim().length>=4 && s.length<=100 &&
      !/[<>\x00-\x1f@]|https?:|www\.|\d{8}|[a-z0-9-]+\.[a-z]{2,}/i.test(s) && !s.includes(key);
    async function request(p,data,stamp,date) {
      let state='生成失败，保留原方案',picks=[];
      try {
        const res=await send(instruction,data);
        if (!res.ok) throw Error();
        const answer=(await res.json()).choices[0],raw=answer.message.content;
        if (answer.finish_reason && answer.finish_reason!=='stop' || typeof raw!=='string' || raw.length>12000) throw Error();
        const parsed=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
        if (!Array.isArray(parsed.ideas) || !Array.isArray(parsed.picks) || parsed.ideas.length>3 || parsed.picks.length>data.cases.length) throw Error();
        const now=config();
        if (!authorized(now) || now.version!==p.version || stamp!==latestStamp) { state='设置或数据已变化，结果已丢弃'; return; }
        let count=0;
        const used=new Set();
        if (data.discover) for (const {index,area,method,metric,why,step} of parsed.ideas) {
          const c=data.cases[index],id=['idea',area,method,metric].join('.');
          if (!Number.isInteger(index) || !c || c.referenceOnly || used.has(index) || !operation(id,c.x.issue) || !clean(why) || !clean(step) ||
              c.previous.some(r=>r.id===id) || c.avoid.includes(id)) continue;
          used.add(index);
          const detail=JSON.stringify({x:c.x,actual:c.actual,why,step});
          count+=Number(run("INSERT OR IGNORE INTO strategy_ideas VALUES(?,?,?,?,'pending',?,?)",
            scope,p.currency,signature(c.x),id,Date.now(),detail).changes);
        }
        if (data.match) for (const {index,id} of parsed.picks) {
          const c=data.cases[index];
          if (Number.isInteger(index) && c && c.candidates.some(r=>r.id===id) && !picks.some(r=>r.index===index))
            picks.push({index,id});
        }
        state='新增 '+count+' 项待审核 · 匹配 '+picks.length+' 项';
      } catch { /* Never expose a model response or credentials in the dashboard. */ }
      finally {
        run('UPDATE discovery_runs SET state=?,picks=? WHERE scope=? AND day=? AND stamp=?',state,JSON.stringify(picks),scope,date,stamp);
        ctx.refresh();
      }
    }
    function analyze(p,cases) {
      if (!cases.length) { status='等待有可比流量、收入和已核实成本的同类样本。'; return; }
      const data={discovery:true,currency:p.currency,discover:p.discoverAI,match:p.matchAI,areas,methods,schema,builtins:catalog,cases};
      const stamp=latestStamp=digest(JSON.stringify([provider,data])),date=Math.floor(Date.now()/day);
      const last=one('SELECT * FROM discovery_runs WHERE scope=? ORDER BY day DESC LIMIT 1',scope);
      if (last?.stamp===stamp) {
        status=last.state;
        for (const {index,id} of JSON.parse(last.picks)) {
          const m=matches.get(signature(cases[index].x));
          if (m?.prefer.some(r=>r.id===id)) m.pick=id;
        }
        if (last.state.startsWith('新增')) return;
      }
      if (pending || last?.day===date) { status=status||'今日已分析，数据变化后次日再检查。'; return; }
      const blocked=ctx.blocked();
      if (blocked) { status=blocked; return; }
      if (run("INSERT OR IGNORE INTO discovery_runs VALUES(?,?,?,'分析中','[]')",scope,date,stamp).changes) {
        status='分析中';
        pending=request(p,data,stamp,date).catch(()=>{}).finally(()=>{pending=null;});
      }
    }

    function actions(p) {
      return active(p)?all('SELECT * FROM strategy_ideas WHERE scope=? AND currency=? ORDER BY created DESC,rowid DESC',scope,p.currency):[];
    }
    function suggestion(p,seed,group,issue,rejected=[]) {
      if (version!==p.version || !reuse(p) || !(p.poolIn || p.useIdeas || p.matchAI && authorized(p))) return;
      const x={group,issue,...profile(seed.tool)},segment=signature(x),match=matches.get(segment);
      const avoid=[...new Set([...rejected,...(match?.avoid||[])])];
      const candidates=match?.referenceOnly?[]:match?.prefer.filter(r=>!avoid.includes(r.id))||[];
      const best=candidates.find(r=>r.id===match.pick)||candidates[0];
      const idea=p.useIdeas && !match?.referenceOnly && all("SELECT id,detail FROM strategy_ideas WHERE scope=? AND currency=? AND segment=? AND state='approved' ORDER BY created DESC,rowid DESC",
        scope,p.currency,segment).find(r=>!avoid.includes(r.id) && (!best || r.id===best.id));
      const id=best?.id || idea?.id;
      const action=id && operation(id,issue);
      const reason=best?(best.id===match.pick?'AI 匹配':'同类匹配')+' · '+(best.local?'本站':'其他站点')+' '+best.count+' 次复测，ROI '+best.roi+'%':
        id?'已审核的新策略，等待本站复测':'';
      return {id,action,reason,avoid,step:id && idea?.id===id?JSON.parse(idea.detail).step:'',
        wait:status==='分析中' && p.matchAI && candidates.length>0};
    }
    function change(p,f) {
      if (!active(p) || version!==p.version) fail(409,'请刷新策略库。');
      const op=f.get('op'),segment=f.get('segment'),id=f.get('strategy');
      if (op==='import' && p.poolIn) {
        let x;
        try { x=parse(f.get('packet'),p); }
        catch { fail(400,'请核对摘要格式、有效期、币种和环境，不能导入本站摘要。'); }
        const result=run(`INSERT INTO strategy_imports VALUES(?,?,?,?,?) ON CONFLICT(scope,currency,source)
          DO UPDATE SET at=excluded.at,packet=excluded.packet WHERE excluded.at>strategy_imports.at`,scope,p.currency,x.source,x.at,JSON.stringify(x));
        if (!result.changes) fail(409,'已存在相同或更新的摘要。');
      } else if (op==='remove') {
        run('DELETE FROM strategy_imports WHERE scope=? AND currency=? AND source=?',scope,p.currency,f.get('source'));
      } else if (op==='approve' || op==='reject') {
        const next=op==='approve'?'approved':'rejected';
        if (!run('UPDATE strategy_ideas SET state=? WHERE scope=? AND currency=? AND segment=? AND id=? AND state=? AND state<>?',
          next,scope,p.currency,segment,id,f.get('previous'),next).changes) fail(409,'策略状态已变化，请刷新。');
      } else fail(400,'请核对策略操作。');
      ctx.refresh();
      return {query:'plan=1&saved=1#discovery'};
    }
    function panel(user,p) {
      if (!active(p)) return '';
      const ideas=actions(p),imports=all('SELECT source,at FROM strategy_imports WHERE scope=? AND currency=?',scope,p.currency);
      if (!enabled(p) && !ideas.length && !imports.length) return '';
      const form=(op,label,extra='')=>submit(user,p,hiddenInput('op',op)+extra+button(label,'planDiscovery','class="secondary"'));
      const ideaCard=r=>{
        const {x,actual,step,why}=JSON.parse(r.detail);
        const fields=hiddenInput('segment',r.segment)+hiddenInput('strategy',r.id)+hiddenInput('previous',r.state);
        return `<article data-idea="${r.state}"><small>${{pending:'待审核',approved:'已审核',rejected:'已停用'}[r.state]} · ${context(x)}</small>
          <strong>${operation(r.id,x.issue)}</strong><p>${esc(step)}</p>
          <small>AI 假设 · ${esc(why)}<br>发现依据 · 同组 ${actual.samples} 项，流量变化 ${actual.trafficDelta}，收入增量 ${p.currency} ${actual.incomeDelta}，ROI 中位数 ${actual.roiPct}%</small>
          <div class="tiles">${r.state!=='approved'?form('approve','审核通过',fields):''}${r.state!=='rejected'?form('reject','停用策略',fields):''}</div></article>`;
      };
      const rows=[...matches.values()].filter(m=>m.avoid.length || m.prefer.length);
      return `<section id="discovery" data-discovery><h2>AI 策略发现与多站共享</h2>
        <p>${ideas.filter(r=>r.state==='pending').length} 项待审核 · ${p.poolIn?sources+' 个外站摘要':'未接收外站摘要'} · ${p.currency}</p>
        <small>${esc([status,notice].filter(Boolean).join(' · '))}</small>
        ${ideas.length?'<details open><summary>新策略与审核记录（'+ideas.length+'）</summary>'+ideas.map(ideaCard).join('')+'</details>':''}
        ${rows.map(m=>{
          const r=m.prefer.find(v=>v.id===m.pick)||m.prefer[0];
          return '<article><small>'+context(m.x)+(m.referenceOnly?' · 本站样本不足，仅供参考':'')+'</small>'+(r?'<strong>'+(m.pick?'AI 匹配':'可参考')+' · '+operation(r.id,r.issue)+'</strong><p>'+
            (r.local?'本站':'其他站点')+' · '+r.count+' 次复测，'+r.wins+' 次达标，累计 ROI '+r.roi+'%</p>':'')+
            m.avoid.map(id=>'<small>避开亏损方案 · '+operation(id,m.x.issue)+'</small>').join('')+'</article>';
        }).join('')}
        ${p.poolOut && packet?'<details><summary>复制本站摘要</summary><textarea readonly rows="4" aria-label="本站策略摘要">'+esc(packet)+'</textarea></details>':''}
        ${p.poolIn?'<details><summary>从其他服务器导入</summary><p>仅粘贴可信站点的同币种摘要。30 天内有效，同一来源只采用最新一份。</p>'+
          form('import','导入摘要','<label>策略摘要<textarea name="packet" maxlength="100000" required rows="4"></textarea></label>')+'</details>':''}
        ${imports.map(r=>form('remove','移除手动摘要 · '+r.source.slice(0,8)+' · '+when(r.at),hiddenInput('source',r.source))).join('')}
        <small>外站数据不计入本站实绩。新方案需审核并开启复用及新策略复测，才会用于匹配的后续复测。不会自动发布。</small></section>`;
    }
    return {tools,layouts,offers,outgoing:p=>active(p) && p.poolOut && p.version===version?packet:null,
      checkPacket:(raw,currency)=>parse(raw,{currency}),settings,configure,refresh,withdraw,retry,profile,operation,suggestion,change,panel,idle:()=>pending};
  };
})(typeof window!=='undefined'?window:globalThis);
