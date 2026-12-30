// Two real exported task servers with separate databases, a temporary local pool and a mock provider.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const tasks=await load('tasks'),modules={};
for (const name of ['Planner','ROI','Costs','Limits','Trials','Strategies','Discovery']) modules['create'+name]=await load(name.toLowerCase());
const day=86400000,dir=mkdtempSync(join(tmpdir(),'strategy-check-'));
let now=Date.UTC(2026,10,12,17);
Date.now=()=>now;
const digest=s=>createHash('sha256').update(s).digest('hex');
const poolId=digest(dir),discoveryProvider=digest(JSON.stringify(['https://mock.example/v1/chat/completions','model']));
const sent=[];
let delay;
globalThis.fetch=async (url,{body})=>{
  const data=JSON.parse(JSON.parse(body).messages[1].content);
  sent.push(data);
  if (delay) await delay;
  const answer={ideas:[{index:0,area:'input',method:'sample',metric:'uses',why:'输入格式不明可能影响成功使用',step:'为输入框增加一个最小可用示例'}],
    picks:[{index:0,id:'benefits'}]};
  return {ok:true,json:async()=>({usage:{cost:0.2,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]})};
};
function server(host,tool='compress',live=true,directory=dir,history=true) {
  let revenue=5000;
  const db=new DatabaseSync(':memory:');
  const one=(s,...v)=>db.prepare(s).get(...v),all=(s,...v)=>db.prepare(s).all(...v),run=(s,...v)=>db.prepare(s).run(...v);
  const seed={kind:'tool',tool,path:'page/',label:'Private Keyword',goal:'改善操作流程',reason:'secret-note',action:''};
  const site={base:'https://'+host+'.example/',admin:{ga4Sync:true,conversion:true,planner:true,roi:true,costs:true,limits:true,trials:true,strategies:true,discovery:true},
    insightTools:[{id:tool,path:'page/',offers:['service']}]};
  const ctx={...modules,site,db,one,all,run,digest,base:new URL(site.base),live,store:'/_store/',
    env:{SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'model',SEO_AI_API_KEY:'secret-key',STRATEGY_POOL_DIR:directory},
    esc:String,button:String,when:String,form:(_u,_p,s)=>s,hiddenInput:(k,v)=>k+'='+v+' ',
    fail:(status,msg)=>{throw Object.assign(Error(msg),{status});},insights:{candidates:()=>[seed]},
    sync:{state:()=>({last:{success:now,message:'同步成功'}})},
    analytics:{sources:new Map([['ga4',true]]),snapshot:()=>({scope:'ga4',start:Math.floor(now/day)*day-28*day,end:Math.floor(now/day)*day-day,
      data:JSON.stringify({traffic:[10,20],uses:[[tool,18]],pages:[['/page/',100]]})}),taskConversions:()=>new Map([[tool,{visits:50,retained:2,amounts:{USD:revenue}}]])}};
  let app=tasks(ctx);
  const {scope}=one('SELECT scope FROM optimization_tasks');
  const page=()=>app.page({},new URL(site.base+'?plan=1'));
  function sample(n,strategy,gain=2000) {
    const launched=now-n*45*day,id=digest(host+n),parent='parent'+n;
    const s=strategy?{...seed,trial:parent,strategy}:seed;
    const result={ga4:{views:160},conversion:{amounts:{USD:5000+gain}}};
    run("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,result) VALUES(?,?,?,'done',?,?,?,?)",
      id,scope,JSON.stringify(s),launched,launched,launched,JSON.stringify(result));
    const e={currency:'USD',type:'tool',key:'views',volume:100,base:5000,score:10};
    run('INSERT INTO planner_results VALUES(?,?,?,?,NULL,?)',scope,id,launched,JSON.stringify(e),strategy?300:4000);
    if (strategy) {
      run("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated) VALUES(?,?,?,'archived',?,?)",parent,scope,JSON.stringify(seed),launched,launched);
      const stats={group:'usage/views/tool',count:2,roiPct:-50,actualCost:40,incomeDelta:20,trafficDelta:60,flow:'工具页浏览'};
      run("INSERT INTO task_trials(scope,parent,round,child,currency,cap,goal,rounds,stats,state,created,outcome) VALUES(?,?,1,?,'USD',500,20,2,?,'stopped',?,?)",
        scope,parent,id,JSON.stringify(stats),launched,JSON.stringify({...stats,count:1,goal:20}));
    }
  }
  if (history) { sample(1);sample(2); }
  const post=(action,extra)=>app.change(new URLSearchParams({action,planVersion:JSON.parse(one('SELECT spec FROM planner_config')?.spec||'{}').version||0,...extra}));
  const setup=(extra={})=>{post('planConfig',{enabled:'yes',tracking:'yes',roi:'yes',costs:'yes',meter:'yes',
    currency:'USD',hourly:30,growth:5,minutes:240,budget:100,mode:'balanced',limits:'yes',weekCap:120,monthCap:130,
    warnAt:80,aiReserve:2,minCases:2,roiFloor:0,stopLoss:'yes',pauseLow:'yes',reviewLow:'yes',trialCap:5,
    trialGoal:20,trialRounds:2,learn:'yes',reuse:'yes',strategyMin:2,poolId,discoveryProvider,...extra});return page();};
  function completeTrial() {
    const {child:id}=one("SELECT child FROM task_trials WHERE state='active'");
    const act=(action,extra={})=>post(action,{id,version:one('SELECT version FROM optimization_tasks WHERE id=?',id).version,...extra});
    act('start');act('launch');
    act('planActual',{actual:3,launched:now});
    revenue+=900;
    now+=29*day;
    return page();
  }
  return {page,sample,one,all,setup,post,completeTrial,restart:()=>{app=tasks(ctx);},idle:()=>app.planner.strategies.discovery.idle()};
}
try {
  const a=server('alpha'),b=server('bravo','convert');
  a.sample(3,'benefits',900);a.sample(4,'benefits',600);a.sample(5,'faq',0);a.sample(6,'faq',-50);
  assert.doesNotMatch(a.setup(),/data-discovery/);
  assert.equal(sent.length,0);
  const html=a.setup({poolOut:'yes'});
  const packet=html.match(/aria-label="本站策略摘要">([^<]+)</)[1];
  assert.doesNotMatch(packet,/alpha|secret|Keyword|incomeDelta|5000/);
  assert.equal(JSON.parse(packet).entries.length,2);
  assert.throws(()=>a.post('planDiscovery',{op:'import',packet}),{status:400});
  const receive={poolIn:'yes'};
  const both={...receive,discoverAI:'yes',matchAI:'yes',useIdeas:'yes'};
  assert.match(b.setup(receive),/其他站点 · 2 次复测/);
  assert.match(b.page(),/避开亏损方案/);
  assert.doesNotMatch(server('gamma','json').setup(receive),/其他站点 · 2 次复测/);
  assert.doesNotMatch(server('trial','convert',false).setup(receive),/其他站点 · 2 次复测/);
  assert.doesNotMatch(b.setup({...receive,currency:'EUR'}),/其他站点 · 2 次复测/);
  assert.throws(()=>b.setup({...both,meter:''}),{status:400});
  assert.throws(()=>b.setup({...both,discoveryProvider:'stale'}),{status:400});
  b.setup({...both,budget:0});assert.equal(sent.length,0);
  b.setup(both);await b.idle();
  assert.match(b.page(),/AI 匹配 · 只调整付费服务/);
  assert.equal(sent[0].cases[0].actual.uses,18);
  assert.equal(sent[0].cases[0].candidates[0].tool,'compress');
  assert.deepEqual(sent[0].cases[0].avoid,['faq']);
  assert.doesNotMatch(JSON.stringify(sent),/secret|Keyword|alpha|bravo/);
  assert.match(b.page(),/待审核 · 图片转换/);
  b.restart();b.page();
  assert.equal(sent.length,1);
  assert.equal(b.one("SELECT amount FROM cost_entries WHERE kind='ai'").amount,200000);
  b.setup({...both,autoTrial:'yes'});
  assert.equal(JSON.parse(b.one("SELECT seed FROM optimization_tasks WHERE json_extract(seed,'$.trial') IS NOT NULL").seed).strategy,'benefits');
  const cold=server('cold','convert',true,dir,false);
  cold.setup({...both,autoTrial:'yes'});await cold.idle();
  assert.match(cold.page(),/本站样本不足，仅供参考/);
  assert.match(cold.page(),/AI 匹配 · 只调整付费服务/);
  assert.equal(cold.all('SELECT * FROM strategy_ideas').length,0);
  assert.equal(cold.all('SELECT * FROM task_trials').length,0);
  const c=server('charlie','json',true,'');
  c.setup({discoverAI:'yes',useIdeas:'yes'});await c.idle();
  assert.equal(c.all('SELECT * FROM task_trials').length,0);
  const {segment,id}=c.one("SELECT * FROM strategy_ideas WHERE state='pending'");
  const approval={op:'approve',segment,strategy:id,previous:'pending'};
  c.post('planDiscovery',approval);
  assert.throws(()=>c.post('planDiscovery',approval),{status:409});
  c.setup({useIdeas:'yes',autoTrial:'yes'});
  const chosen=JSON.parse(c.one("SELECT seed FROM optimization_tasks WHERE json_extract(seed,'$.trial') IS NOT NULL").seed);
  assert.equal(chosen.strategy,'idea.input.sample.uses');
  assert.match(chosen.action,/最小可用示例/);
  const d=server('delta','convert',true,'');
  d.setup(receive);
  const loadPacket=raw=>d.post('planDiscovery',{op:'import',packet:raw});
  for (const change of [{mode:'sandbox'},{currency:'EUR'},{at:now-31*day},{entries:[{id:'unknown'}]}])
    assert.throws(()=>loadPacket(JSON.stringify({...JSON.parse(packet),...change})),{status:400});
  loadPacket(packet);
  assert.match(d.page(),/其他站点 · 2 次复测/);
  assert.throws(()=>loadPacket(packet),{status:409});
  d.post('planDiscovery',{op:'remove',source:JSON.parse(packet).source});
  assert.doesNotMatch(d.page(),/其他站点 · 2 次复测/);
  a.setup();
  assert.doesNotMatch(b.page(),/其他站点 · 2 次复测/);
  assert.match(c.completeTrial(),/1 次有效复测/);
  assert.match(c.page(),/继续观察 · 在输入区增加一个可验证的示例/);
  assert.equal(c.one("SELECT state FROM task_trials").state,'passed');
  assert.deepEqual(JSON.parse(c.one("SELECT estimate FROM planner_results WHERE task=(SELECT child FROM task_trials)").estimate).profile,
    {tool:'json',layout:'single',offer:'paid'});
  let release;
  delay=new Promise(done=>{release=done;});
  d.setup({discoverAI:'yes'});d.setup();release();await d.idle();
  assert.equal(d.all('SELECT * FROM strategy_ideas').length,0);
  console.log('通过：AI 策略发现、审核再复测、跨站自动与手动共享、工具适配、亏损过滤、隔离、去重、止损、费用与撤销授权');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
