// Private Node export. Each spoke posts its own replacement snapshot and pulls only its own plan.
(function(global) {
  global.QuestSitePortfolio=function portfolio(ctx) {
    const {env,site,scope,live,db,one,run,all,config,digest,esc,fail,limits,discovery,money,when}=ctx;
    const ai=aiClient(ctx),id=env.PORTFOLIO_ID||'',key=env.PORTFOLIO_KEY||'';
    const day=86400000,today=()=>Math.floor(Date.now()/day)*day,mode=live?'live':'sandbox',source=digest('experience/'+scope);
    const validId=v=>typeof v==='string' && /^[a-z][a-z0-9_-]{0,31}$/.test(v);
    const validKey=v=>typeof v==='string' && /^[A-Za-z0-9_-]{32,128}$/.test(v);
    const hash=v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v);
    const peers=new Map(),hub=!env.PORTFOLIO_HUB;
    let url='',ready=false;
    try {
      if (hub) {
        const entries=Object.entries(JSON.parse(env.PORTFOLIO_PEERS||'{}'));
        for (const [alias,k] of entries) {
          if (!validId(alias) || alias===id || !validKey(k) || [...peers.values()].includes(k)) throw Error();
          peers.set(alias,k);
        }
        ready=!key && peers.size>0 && peers.size<=20;
      } else {
        const base=new URL(env.PORTFOLIO_HUB);
        if (base.protocol==='https:' && !base.username && !base.password && !base.search && !base.hash) {
          url=base.href.replace(/\/+$/,'')+'/_store/portfolio/sync';
          ready=validKey(key) && !env.PORTFOLIO_PEERS;
        }
      }
    } catch { /* Incomplete server configuration keeps the module dormant. */ }
    ready=ready && validId(id);
    const binding=digest(JSON.stringify([scope,id,url,key,[...peers],ai.endpoint?.href,ai.model]));
    db.exec(`CREATE TABLE IF NOT EXISTS portfolio_settings(scope TEXT PRIMARY KEY,data TEXT);
      CREATE TABLE IF NOT EXISTS portfolio_peers(binding TEXT,id TEXT,stamp INTEGER,seen INTEGER,source TEXT,data TEXT,
        PRIMARY KEY(binding,id),UNIQUE(binding,source));
      CREATE TABLE IF NOT EXISTS portfolio_days(scope TEXT,day INTEGER,state TEXT,data TEXT,PRIMARY KEY(scope,day));
      CREATE TABLE IF NOT EXISTS portfolio_inbox(binding TEXT PRIMARY KEY,at INTEGER,data TEXT);`);
    const settings=()=>{
      const v=JSON.parse(one('SELECT data FROM portfolio_settings WHERE scope=?',scope)?.data||'{}');
      return ready && v.binding===binding?v:{version:v.version||0};
    };
    const inbox=()=>one('SELECT * FROM portfolio_inbox WHERE binding=?',binding);
    const active=(v,p)=>v.enabled && p.enabled && v.currency===p.currency;
    const eligible=p=>limits.enabled(p) && p.daily && p.stopLoss && p.meter;
    const grantFor=(v,p)=>digest(JSON.stringify([source,v.version,p.version]));
    const daily=()=>one('SELECT * FROM portfolio_days WHERE scope=? AND day=?',scope,today());
    const fmt=(n,c)=>n==null?'—':money(n,c);
    const roi=r=>r.cost>0 && r.income!=null?Math.round((r.income-r.cost)*1000/r.cost)/10:null;
    const count=n=>Number.isSafeInteger(n) && n>=0 && n<=1e12;
    const growth=ctx.createGrowth?.({...ctx,ai,hub,id,binding,today,settings,eligible,peers,fmt,roi,check,count});
    const playbook=ctx.createPlaybook?.({...ctx,experimentEvidence:(v,list)=>experiments?.evidence(v,list)||[],ai,hub,id,binding,today,settings,eligible,peers,fmt,check,growth});
    const recovery=ctx.createRecovery?.({...ctx,playbook,ai,hub,id,binding,today,settings,eligible,peers,fmt,check,count,hash,grantFor,growth});
    const experiments=ctx.createExperiments?.({...ctx,playbook,growth,recovery,ai,hub,id,binding,today,settings,eligible,peers,fmt,check});
    const decisions=v=>{
      const r=daily();
      if (!v.auto || r?.state!=='done') return [];
      const x=JSON.parse(r.data),p=config();
      if (x.binding!==binding || x.version!==v.version || x.plan!==p.version) return [];
      return x.items.filter(item=>{
        if (item.test?.stage) return experiments?.valid(item,v,rows(p,v));
        return item.test?recovery?.valid(item,v):!growth?.paused(item,v);
      });
    };
    function assignment(p,v=settings()) {
      if (!active(v,p) || !v.accept || !eligible(p)) return;
      const row=inbox();
      const plan=hub?decisions(v).find(x=>x.id===id):row && JSON.parse(row.data).plan;
      if (plan?.test?.stage && (!experiments || !v.joinIdeas || plan.test.stage==='rollout' && !v.joinRollout)) return;
      if (plan && plan.day===today() && plan.grant===grantFor(v,p) && plan.currency===p.currency) return plan;
    }
    // Accepted sites wait for a signed daily ceiling. Local week, month and stop-loss rules still apply.
    function cap(p) {
      const v=settings();
      if (active(v,p) && v.accept && limits.enabled(p) && p.stopLoss) return assignment(p,v)?.cap??0;
    }
    const priority=p=>assignment(p)?.tasks||[];
    function testTask(p) {
      const plan=recovery && assignment(p);
      return plan?.test?plan.tasks[0]:null;
    }
    function block(p,task) {
      const only=testTask(p);
      return only && only!==task?'本站正在小额复测，仅允许指定待办新增投入。':'';
    }
    function snapshot(p,v) {
      const end=today(),start=end-28*day,ga=ctx.capture({kind:'site'}).ga4;
      const income=ctx.revenue(ctx.ledger(start),site.admin.income?'total':'orders',p.currency,end);
      const cost=ctx.costs.active(p)?limits.spending(p,start,end):null;
      const accept=v.accept && eligible(p);
      const available=accept?limits.balances(p,undefined,true).dayLeft:0;
      const jobs=accept?ctx.candidates().filter(j=>j.cost<=available && j.minutes<=p.minutes):[];
      return {source,end,currency:p.currency,income,cost,...growth?.share(p,v,end),...recovery?.share(v,p,accept?grantFor(v,p):null,jobs),...playbook?.share(v,jobs,accept),...experiments?.share(v,accept),
        sessions:ga && !ga.syncFailed && ga.start===start && ga.end===end-day?ga.sessions??null:null,
        visits:site.admin.conversion?ctx.analytics.taskConversions(start,end).get(null)?.visits??null:null,
        packet:discovery.outgoing(p)||null,receive:!!p.poolIn,
        grant:accept?grantFor(v,p):null,available,minutes:accept?p.minutes:0,
        jobs};
    }
    function check(ok) { if (!ok) throw Error('Invalid snapshot'); }
    function clean(r) {
      const {source:origin,end,currency,income,cost,sessions,visits,grant,available,minutes,receive}=r;
      check(end===today() && hash(origin) && origin!==source && typeof currency==='string' && /^[A-Z]{3}$/.test(currency));
      check((income===null || count(Math.abs(income)) && typeof income==='number') &&
        (cost===null || Number.isFinite(cost) && cost>=0 && cost<=1e12) && [sessions,visits].every(n=>n===null || count(n)));
      check((grant===null || hash(grant)) && count(available) && count(minutes) && minutes<=1440 && typeof receive==='boolean');
      check(Array.isArray(r.jobs) && r.jobs.length<=6 && (grant || !r.jobs.length));
      const jobs=r.jobs.map(({id,cost,minutes,metric,score})=>{
        check(hash(id) && count(cost) && cost<=available && count(minutes) && minutes<=r.minutes &&
          ['clicks','sessions','views','visits'].includes(metric) && Number.isFinite(score) && score>=0 && score<=100);
        return {id,cost,minutes,metric,score};
      });
      const packet=r.packet && discovery.checkPacket(r.packet,currency);
      check(!packet || packet.source===origin);
      return {source:origin,end,currency,income,cost,...growth?.clean(r),...recovery?.clean(r),...playbook?.clean(r),...experiments?.clean(r),sessions,visits,grant,available,minutes,receive,jobs,packet:packet?JSON.stringify(packet):null};
    }
    const fresh=r=>r.seen>=Date.now()-3600000 && r.end===today();
    const remote=()=>all('SELECT * FROM portfolio_peers WHERE binding=? ORDER BY id',binding)
      .map(row=>({...JSON.parse(row.data),id:row.id,seen:row.seen}));
    const rows=(p,v)=>[{...snapshot(p,v),id,seen:Date.now()},...remote().filter(fresh)];
    function relay(list,recipient,currency) {
      const packets=[];
      let size=0;
      for (const r of list) if (r.id!==recipient && r.currency===currency && r.packet) {
        size+=r.packet.length;
        if (size<=700000) packets.push(r.packet);
      }
      return packets;
    }
    function packets(p) {
      if (!active(settings(),p) || !p.poolIn) return [];
      if (hub) return relay(remote().filter(fresh),id,p.currency);
      const row=inbox();
      return row && row.at>=Math.max(today(),Date.now()-3600000)?JSON.parse(row.data).packets:[];
    }

    const mac=(k,kind,raw)=>createHmac('sha256',k).update('portfolio/v1/'+mode+'/'+kind+'/'+raw).digest('hex');
    function encode(k,kind,data) {
      const raw=JSON.stringify(data);
      return JSON.stringify({raw,signature:mac(k,kind,raw)});
    }
    function decode(k,kind,{raw,signature}) {
      check(typeof raw==='string' && hash(signature) &&
        timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(mac(k,kind,raw),'hex')));
      return JSON.parse(raw);
    }
    async function receive(req,res) {
      const alias=req.headers['x-portfolio-id'],k=peers.get(alias);
      const body=await ctx.readBody(req),v=settings(),p=config();
      if (!hub || !active(v,p) || !k) fail(403,'Sync unavailable');
      let stamp,r;
      try {
        const data=decode(k,'push',JSON.parse(body.toString()));
        stamp=data.stamp;
        check(data.id===alias && Number.isSafeInteger(stamp) && Math.abs(stamp-Date.now())<=300000);
        r=clean(data.snapshot);
      } catch { fail(403,'Sync declined'); }
      const old=one('SELECT source,stamp FROM portfolio_peers WHERE binding=? AND id=?',binding,alias);
      if ((old && (stamp<=old.stamp || old.source!==r.source)) ||
          one('SELECT 1 FROM portfolio_peers WHERE binding=? AND source=? AND id<>?',binding,r.source,alias))
        fail(409,'Inconsistent snapshot');
      run('INSERT OR REPLACE INTO portfolio_peers VALUES(?,?,?,?,?,?)',binding,alias,stamp,Date.now(),r.source,JSON.stringify(r));
      growth?.watch({...r,id:alias},v);
      recovery?.update({...r,id:alias},v);
      experiments?.update({...r,id:alias},v);
      const plan=decisions(v).find(x=>x.id===alias && x.grant===r.grant && x.source===r.source) || null;
      const packets=r.receive?relay(rows(p,v),alias,r.currency):[];
      const advice=v.matchSites && r.book?.use?playbook?.advice({...r,id:alias},v,playbook.collect(v,rows(p,v)).groups):undefined;
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(encode(k,'pull',{stamp,id:alias,plan,packets,advice,paused:growth?.paused(r,v)}));
    }
    let lastStamp=inbox()?.at||0,notice='',running;
    async function push(p,v) {
      const stamp=lastStamp=Math.max(Date.now(),lastStamp+1),r=snapshot(p,v);
      const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
        headers:{'Content-Type':'application/json','X-Portfolio-Id':id},
        body:encode(key,'push',{id,stamp,snapshot:r})});
      check(response.ok);
      const data=decode(key,'pull',await response.json());
      check(data.stamp===stamp && data.id===id && Array.isArray(data.packets) && data.packets.length<=20);
      if (v.version!==settings().version || p.version!==config().version || r.end!==today()) return;
      const packets=r.receive?data.packets.map(raw=>JSON.stringify(discovery.checkPacket(raw,p.currency))):[];
      let plan=null;
      if (data.plan && r.grant) {
        const x=data.plan;
        check(x.id===id && x.source===source && x.currency===r.currency && x.day===r.end && x.grant===r.grant &&
          count(x.cap) && x.cap<=Math.round(p.budget*100) && Array.isArray(x.tasks) && x.tasks.length<=6 && x.tasks.every(hash));
        const test=x.test?recovery?.accept(x,v,p):null;
        if (!x.test || test) plan={day:x.day,grant:x.grant,currency:x.currency,cap:x.cap,test,
          tasks:test?x.tasks:x.tasks.filter(job=>r.jobs.some(j=>j.id===job))};
      }
      run('INSERT OR REPLACE INTO portfolio_inbox VALUES(?,?,?)',binding,Date.now(),JSON.stringify({packets,plan,advice:playbook?.accepted(data.advice,r),paused:data.paused===true}));
    }

    // Only candidate indices leave the controller. Money is apportioned in integer minor units locally.
    function divide(answer,list,p,v,end) {
      check(Array.isArray(answer.plans) && answer.plans.length>0 && answer.plans.length<=list.length);
      const seen=new Set();
      let weightTotal=0;
      const picks=answer.plans.map(({site,weight,tasks})=>{
        check(count(site) && list[site] && !seen.has(site) && count(weight) && weight>=1 && weight<=100);
        const row=list[site];
        check(Array.isArray(tasks) && tasks.length && tasks.length<=6 && new Set(tasks).size===tasks.length &&
          tasks.every(n=>count(n) && row.jobs[n]));
        seen.add(site);
        weightTotal+=weight;
        return {row,weight,tasks};
      });
      if (growth && v.dynamic) growth.apportion(v,picks);
      return picks.flatMap(({row,weight,tasks,cap:adjusted,basis})=>{
        const cap=adjusted??Math.min(row.available,Math.floor(v.budget*weight/weightTotal));
        const selected=[];
        let left=cap,time=row.minutes;
        for (const i of tasks) {
          const j=row.jobs[i];
          if (j.cost>left || j.minutes>time || selected.includes(j.id)) continue;
          selected.push(j.id);
          left-=j.cost;
          time-=j.minutes;
        }
        return cap && selected.length?[{id:row.id,source:row.source,day:end,currency:p.currency,grant:row.grant,cap,tasks:selected,basis,restored:row.restored}]:[];
      });
    }
    async function allocate(p,v) {
      if (!v.auto || !eligible(p) || ai.disabled || daily()) return;
      const end=today(),list=rows(p,v);
      if (list.length<=peers.size) { notice='等待所有站点同步当日数据';return; }
      const policy=playbook?.policy(v,list);
      const available=experiments && v.fundIdeas?list.filter(r=>!experiments.busy(r)):list;
      const tests=recovery?.reserve(v,available,policy)||[];
      const trial=experiments?.reserve(v,list);
      if (trial) tests.push(trial);
      const budget=v.budget-tests.reduce((s,x)=>s+x.cap,0);
      const candidates=available.filter(r=>r.source!==trial?.source && r.currency===p.currency && r.grant && r.available>0 && r.jobs.length && !growth?.paused(r,v))
        .map(r=>roi(r)>0?r:recovery?.restored(r,v)).filter(Boolean);
      if (!candidates.length && !tests.length) { notice='暂无满足收益与预算条件的站点';return; }
      if (!run("INSERT OR IGNORE INTO portfolio_days VALUES(?,?,'pending','{}')",scope,end).changes) return;
      let state='failed',data={};
      try {
        const items=[];
        if (candidates.length) {
          const sites=candidates.map(({income,cost,sessions,visits,available,minutes,jobs,restored},site)=>({
            site,income,cost,roiPercent:roi({income,cost}),sessions,visits,available,minutes,
            ...(restored?{recoveryDays:7}:{}),
            jobs:jobs.map(({cost,minutes,metric,score},index)=>({index,cost,minutes,metric,score,experience:policy?.hints(candidates[site],index)}))}));
          const response=await ai.send('根据近28日实际净收益、ROI和流量，优先支持高回报网站。含 recoveryDays 的站点收益和成本来自复测窗口，需谨慎恢复。有 experience 时优先考虑 prefer 或 verified 匹配的任务，避免 avoid 中的方向。选择能在剩余时间和预算内完成的高分任务。金额单位为分，按权重按比例分配每日总额。只返回 JSON {"plans":[{"site":站点索引,"weight":1到100的整数,"tasks":[任务索引]}]}，不可重复，可省略不适合的网站。',{portfolio:true,currency:p.currency,budget,sites});
          check(response.ok);
          const result=(await response.json()).choices[0];
          check(result.finish_reason==='stop');
          items.push(...divide(JSON.parse(result.message.content),candidates,p,{...v,budget},end));
        }
        const next=settings();
        if (next.version!==v.version || p.version!==config().version || end!==today()) state='cancelled';
        else {
          if (tests.length) {
            const latest=rows(p,v);
            for (const plan of tests) {
              const issuer=plan.test.stage?experiments:recovery;
              if (issuer.issue(plan,v,latest,p)) items.push(plan);
            }
          }
          state=items.length?'done':'empty';
          data={binding,version:v.version,plan:p.version,items};
        }
      } catch { /* An invalid reply or an exhausted local budget never creates a grant. */ }
      run('UPDATE portfolio_days SET state=?,data=? WHERE scope=? AND day=?',state,JSON.stringify(data),scope,end);
    }
    async function work() {
      const v=settings(),p=config();
      if (!active(v,p)) return;
      notice='';
      try {
        const end=today();
        const current=()=>v.version===settings().version && p.version===config().version && end===today();
        ctx.refresh();
        if (growth && v.trend) await growth.prepare(v,end);
        if (!current()) return;
        if (hub) {
          if (growth) {
            const list=rows(p,v);
            for (const r of list) {
              growth.watch(r,v);
              recovery?.update(r,v);
              experiments?.update(r,v);
            }
            if (playbook && v.library) {
              await playbook.learn(v,p,list,()=>rows(p,v));
              if (!current()) return;
            }
            if (experiments && v.newIdeas) {
              await experiments.discover(v,p,rows(p,v),()=>rows(p,v));
              if (!current()) return;
            }
            if (recovery) {
              await recovery.review(v,p,v.library?rows(p,v):list,()=>rows(p,v));
              if (!current()) return;
            }
            await growth.assess(v,p,recovery?rows(p,v):list);
            if (!current()) return;
          }
          await allocate(p,v);
          if (!current()) return;
          if (growth) growth.report(v,rows(p,v),decisions(v),daily()?.state);
        } else await push(p,v);
        ctx.refresh();
      } catch { notice='更新未完成，请检查网络、两端配置、时钟和数据源。稍后自动重试。'; }
    }
    function tick() {
      if (!running) running=work().finally(()=>{running=null;});
      return running;
    }
    function start() {
      if (!ready) return;
      tick();
      setInterval(tick,900000).unref();
    }
    async function change(f) {
      const v=settings(),p=config();
      if (f.get('version')!==String(v.version)|| f.get('binding')!==binding || f.get('planner')!==String(p.version))
        fail(409,'设置已变更，请刷新后重试。');
      if (f.get('action')==='sync') return tick();
      if (experiments && active(v,p) && f.get('action')==='closeIdea') return experiments.close(f,v);
      if (experiments && active(v,p) && f.get('action')==='confirmIdea') {
        const plan=assignment(p,v);
        if (!plan?.test?.stage || plan.test.code!==f.get('code')) fail(409,'试验授权已经变化。');
        recovery.confirm(plan);
        return tick();
      }
      if (playbook && active(v,p) && ['omit','include'].includes(f.get('action')))
        return playbook.toggle(f,v,rows(p,v));
      if (f.get('action')==='resume' && growth && active(v,p)) {
        const list=rows(p,v),r=list.find(x=>x.id===f.get('site'));
        growth.resume(f,v,list);
        recovery?.released(r,+f.get('since'));
        return tick();
      }
      if (f.get('action')!=='save') fail(400,'请检查操作。');
      const next={binding,version:v.version+1,enabled:f.get('enabled')==='yes',currency:p.currency};
      if (next.enabled) {
        if (!ready || !p.enabled) fail(409,'请检查服务器配对，并启用优化计划。');
        next.since=v.enabled?v.since||Date.now():Date.now();
        next.accept=f.get('accept')==='yes';
        next.auto=hub && f.get('auto')==='yes';
        if ((next.accept || next.auto) && !eligible(p)) fail(409,'请先启用每日计划、跟踪、ROI、成本账本、AI 计费、预算上限与自动止损。');
        if (next.auto) {
          if (ai.disabled) fail(409,ai.disabled);
          next.budget=ctx.number(f,'total',0.01,10000000,true);
        }
        growth?.configure(next,f,p);
        recovery?.configure(next,f);
        playbook?.configure(next,f,p);
        experiments?.configure(next,f);
        if (hub && next.accept && !next.auto) fail(409,'中心站参与分配时需同时开启 AI 分配。');
      }
      run('INSERT OR REPLACE INTO portfolio_settings VALUES(?,?)',scope,JSON.stringify(next));
      growth?.reset(next);
      recovery?.reset(next);
      experiments?.reset();
      run('DELETE FROM portfolio_inbox WHERE binding=?',binding);
      if (!next.enabled) run('DELETE FROM portfolio_peers WHERE binding=?',binding);
      notice='';
      ctx.refresh();
      if (next.enabled) await tick();
    }

    const pct=r=>roi(r)==null?'—':roi(r)+'%';
    const sum=(rows,key)=>rows.every(x=>x[key]!=null)?rows.reduce((n,x)=>n+x[key],0):null;
    function totals(rows) {
      const tile=(label,value,note)=>' <article><small>'+label+'</small><strong class="big">'+value+'</strong>'+note+'</article>';
      const traffic=(key,title)=>{
        const valid=rows.filter(x=>x[key]!=null);
        return tile(title,valid.length?sum(valid,key):'—',valid.length+' / '+rows.length+' 站有数据');
      };
      return '<div class="tiles">'+traffic('sessions','GA4 会话')+traffic('visits','同意统计的访问')+'</div>'+
        [...new Set(rows.map(r=>r.currency))].map(c=>{
          const group=rows.filter(r=>r.currency===c);
          const income=sum(group,'income'),cost=sum(group,'cost');
          return `<h2>${c} · ${group.length} 个网站</h2><div class="tiles">${tile('账本收入',fmt(income,c),'含已记录的广告与联盟收入')}
            ${tile('优化成本',fmt(cost,c),'按成本账本统计')}${tile('整体 ROI',pct({income,cost}),'（总收入 − 总成本）÷ 总成本')}</div>`;
        }).join('');
    }
    function banner(p) {
      const ceiling=cap(p);
      if (ceiling==null) return '';
      return (recovery?.banner(assignment(p))||'')+`<article><strong>多站分配 · 今日上限 ${fmt(ceiling,p.currency)}</strong>
        <p>${ceiling?'已优先安排中心选中的待办，仍须满足本站时间、预算和止损条件。':'当前无有效额度，暂停新增投入。'}</p>
        ${priority(p).map(id=>ctx.candidates().some(j=>j.id===id)?ctx.link(ctx.task(id),ctx.name(JSON.parse(ctx.task(id).seed))):'').join(' ')}</article>`;
    }
    function page(user,urlParams) {
      const v=settings(),p=config(),on=active(v,p);
      const form=html=>ctx.form(user,'admin/portfolio',ctx.hiddenInput('version',v.version)+ctx.hiddenInput('binding',binding)+ctx.hiddenInput('planner',p.version)+html);
      const option=(k,text)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+(v[k]?'checked':'')+'> '+text+'</label>';
      const setup=`<details ${on?'':'open'}><summary>同步与分配设置</summary>
        <p>${ready?'本站代号 '+id+' · '+(hub?'中心站，已配置 '+peers.size+' 个分站':'分站，发送到 '+esc(new URL(url).host)):
          '请先按部署说明配置 PORTFOLIO_ID。中心站设置 PORTFOLIO_PEERS，分站设置 PORTFOLIO_HUB 与 PORTFOLIO_KEY，重启服务后再授权。'}</p>
        <p><a href="${ctx.target}">打开优化计划 →</a> 启用计划并确认币种（当前 ${p.currency}）。接收和分享复测经验分别沿用知识库的开关。</p>
        ${form(option('enabled','启用跨服务器同步，每 15 分钟更新')+
          '<small>同步站点代号、流量、收入、成本和已授权的策略摘要。接收分配时会向中心提供任务代号、评分、工时、指标和预算。中心可将去标识的汇总及候选任务交给 AI。</small>'+
          (hub?option('auto','每天用 AI 分配各站优化预算与任务')+
            '<small>'+esc(ai.disabled || ai.endpoint.host+' · '+ai.model)+'</small>'+ctx.field('total','每日可分配总额 · '+p.currency,(v.budget||0)/100,0,1e7,.01)+
            '<small>等待所有配置站点同步后每天最多分析一次。常规分配要求同币种、正回报和可执行任务。中心分析费用另记本站账本，受本站预算约束。</small>':'')+
          option('accept','本站接受统一分配，未获额度时暂停新增投入')+
          '<small>需开启每日计划、实际效果跟踪、ROI、成本账本、AI 计费、预算上限和自动止损。额度按 UTC 日失效，重新保存设置会撤销当前授权下的计划。不自动付款或发布。</small>'+
          (growth?.settingsForm({...v,currency:p.currency},option)||'')+(recovery?.settingsForm({...v,currency:p.currency},option)||'')+(playbook?.settingsForm(v,option)||'')+(experiments?.settingsForm({...v,currency:p.currency},option)||'')+ctx.button('保存设置','save'))}</details>`;
      if (!on) return '<p>多站同步已关闭或配置已变化。请确认设置后启用。</p>'+setup;
      const list=rows(p,v),plans=decisions(v),state=daily()?.state;
      const status={pending:'分析中或上次分析中断',failed:'未生成，请检查模型和中心预算',done:'已完成',cancelled:'设置变化，已取消',empty:'无可执行的分配'};
      const entry=r=>{
        const plan=hub?plans.find(x=>x.id===r.id && x.grant===r.grant):assignment(p,v);
        const held=hub?growth?.paused(r,v):JSON.parse(inbox()?.data||'{}').paused;
        const reason=held?'连续亏损 · 已暂停新增优化投入':!r.grant?'本站自主安排':!hub?'等待中心分配':!v.auto?'中心未启用分配':
          r.currency!==p.currency?'与中心币种不同':roi(r)==null?'收入或成本数据不足':roi(r)<=0?'当前收益未达标':
          !r.available?'本站额度已用尽':!r.jobs.length?'暂无可执行的待办':'今日暂无分配';
        return `<article><strong>${r.id}${r.id===id?' · 本站':''}</strong><small>${when(r.seen)} · ${r.packet?'已分享策略':'未分享策略'}</small>
          <p>GA4 会话 ${r.sessions??'—'}　本站访问 ${r.visits??'—'}</p>
          <div class="tiles"><span>收入 ${fmt(r.income,r.currency)}</span><span>成本 ${fmt(r.cost,r.currency)}</span><strong>ROI ${pct(r)}</strong></div>
          <p>${plan?(plan.test?.stage?(plan.test.stage==='trial'?'新策略试验上限 ':'策略推广上限 '):plan.test?'复测上限 ':plan.restored?'恢复投入上限 ':'今日上限 ')+fmt(plan.cap,r.currency)+' · 优先 '+plan.tasks.length+' 项':reason}</p>${growth?.basis(plan)||''}</article>`;
      };
      return `<section data-portfolio><small>${hub?'中心站':'分站'} · ${id}　每 15 分钟更新 · 最近 28 个完整 UTC 日</small>
        ${totals(list)}<p class="muted">仅统计各站计划币种。两种访问口径分别汇总。缺数据、待核费用或零成本时相应指标显示 —。站点 ROI 反映账本收入相对优化成本的回报，无法证明增量收益。</p>
        ${growth?.panel(v,list,form,urlParams)||''}${recovery?.panel(v)||''}${playbook?.panel(v,list,form,inbox,urlParams)||''}${experiments?.panel(v,list,form,assignment(p,v))||''}
        <h2>${hub?'各站表现与今日分配':'本站表现'}</h2>${v.auto?'<p>AI · '+(status[state]||'等待数据')+'　已分配 '+fmt(sum(plans,'cap'),p.currency)+' / '+fmt(v.budget,p.currency)+'</p>':''}
        ${!hub?'<p>上次同步 · '+(inbox()?when(inbox().at):'尚未连接')+'</p>':''}
        ${notice?'<p role="status">'+notice+'</p>':''}${list.map(entry).join('')}
        ${[...peers.keys()].filter(alias=>!list.some(r=>r.id===alias)).map(alias=>{
          const last=remote().find(r=>r.id===alias);
          return '<article>'+alias+' · '+(last?'数据已过期，上次同步 '+when(last.seen):'等待首次同步')+'，未计入统计</article>';
        }).join('')}
        ${banner(p)}${form(ctx.button(hub?'刷新并检查分配':'立即同步','sync'))}${setup}</section>`;
    }
    return {page,change,start,tick,receive,cap,priority,packets,banner,block,testTask};
  };
})(typeof window!=='undefined'?window:globalThis);
