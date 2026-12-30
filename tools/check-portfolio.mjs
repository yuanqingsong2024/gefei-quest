// Three real exported task servers with separate databases, a signed in-memory transport and a mock provider.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const tasks=await load('tasks'),modules={};
for (const name of ['Planner','ROI','Costs','Limits','Trials','Strategies','Discovery','Portfolio']) modules['create'+name]=await load(name.toLowerCase());
const day=86400000;
let now=Date.UTC(2026,10,12,17);
Date.now=()=>now;
const digest=s=>createHash('sha256').update(s).digest('hex');
function server(host,pair,amount,live=true,extension={},tool='compress',offers=['service']) {
  const weekly=[2600,1900],traffic=[];
  const sales=(a,b)=>[{currency:'USD',gross:b-a===7*day?weekly[b===Math.floor(now/day)*day?0:1]+500:amount,excluded:500}];
  let revenue=5000;
  const db=new DatabaseSync(':memory:');
  const one=(s,...v)=>db.prepare(s).get(...v),all=(s,...v)=>db.prepare(s).all(...v),run=(s,...v)=>db.prepare(s).run(...v);
  const seed={kind:'tool',tool,path:'page/',label:'Private Keyword',goal:'改善操作流程',reason:'secret-note',action:''};
  const site={base:'https://'+host+'.example/',admin:{revenue:true,ga4Sync:true,conversion:true,planner:true,roi:true,costs:true,limits:true,trials:true,strategies:true,discovery:true},
    insightTools:[{id:tool,path:'page/',offers}]};
  const ctx={readBody:async req=>Buffer.from(req.body),sales,...modules,...extension,site,db,one,all,run,digest,base:new URL(site.base),live,store:'/_store/',
    env:{SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'model',SEO_AI_API_KEY:'secret-key',PORTFOLIO_ID:host,...pair},
    esc:String,button:String,when:String,form:(_u,_p,s)=>s,hiddenInput:(k,v)=>k+'='+v+' ',
    fail:(status,msg)=>{throw Object.assign(Error(msg),{status});},insights:{candidates:()=>[seed,{...seed,goal:'补充教程'}]},
    sync:{period:async (key,a,b)=>{traffic.push([a,b]);return {traffic:[10,b===Math.floor(now/day)*day-day?50:100]};},state:()=>({last:{success:now,message:'同步成功'}})},
    analytics:{sources:new Map([['ga4',true]]),snapshot:()=>({scope:'ga4',start:Math.floor(now/day)*day-28*day,end:Math.floor(now/day)*day-day,
      data:JSON.stringify({traffic:[10,20],uses:[[tool,18]],pages:[['/page/',100]]})}),taskConversions:()=>new Map([[null,{visits:42}],[tool,{visits:50,retained:2,amounts:{USD:revenue}}]])}};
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

  const post=(action,extra)=>app.change(new URLSearchParams({action,planVersion:JSON.parse(one('SELECT spec FROM planner_config')?.spec||'{}').version||0,...extra}));
  const setup=(extra={})=>{post('planConfig',{enabled:'yes',tracking:'yes',roi:'yes',costs:'yes',meter:'yes',
    currency:'USD',hourly:30,growth:5,minutes:240,budget:100,mode:'balanced',limits:'yes',weekCap:120,monthCap:130,
    warnAt:80,aiReserve:2,minCases:2,roiFloor:0,stopLoss:'yes',reviewLow:'yes',trialCap:5,
    trialGoal:20,trialRounds:2,learn:'yes',reuse:'yes',strategyMin:2,daily:'yes',weekly:'yes',poolIn:'yes',poolOut:'yes',pauseLow:'yes',...extra});return page();};
  const fleet=app.planner.portfolio;
  const view=()=>fleet.page({});
  const save=async fields=>{
    const form=new URLSearchParams(Object.fromEntries([...view().matchAll(/(version|planner|binding)=(\w+) /g)].map(m=>[m[1],m[2]])));
    for (const [k,v] of Object.entries({action:'save',enabled:'yes',...fields})) form.set(k,v);
    await fleet.change(form);
  };
  const expense=(amount,days=2)=>{
    const b=run('INSERT INTO cost_books(scope,task,cycle,currency) VALUES(?,?,?,?)',scope,digest(String(amount)),days,'USD').lastInsertRowid;
    run("INSERT INTO cost_entries(scope,book,kind,label,created,amount,status) VALUES(?,?,'other','private',?,?,'billed')",scope,b,now-days*day,amount==null?null:amount*10000);
  };
  return {one,all,view,setup,save,post,weekly,traffic,page,sample,expense,fleet,limits:app.planner.limits,config:()=>JSON.parse(one('SELECT spec FROM planner_config').spec)};
}
const pairing={east:'a'.repeat(64),west:'b'.repeat(64)};
let center=server('main',{PORTFOLIO_PEERS:JSON.stringify(pairing)},6500);
const peer=(id,key=pairing[id])=>server(id,{PORTFOLIO_KEY:key,PORTFOLIO_HUB:'https://controller.example/shop/'},id==='east'?10500:5500);
let east=peer('east'),west=peer('west');
let calls=0,pushes=0,request,answer,malformed=false;
async function transport(req) {
  let result;
  await center.fleet.receive(req,{writeHead:()=>{},end:body=>{result=JSON.parse(body);}});
  return result;
}
globalThis.fetch=async (url,{headers,body,redirect})=>{
  assert.equal(redirect,'error');
  assert.doesNotMatch(body,/secret-key|Private Keyword|secret-note|private|\.example/);
  if (url==='https://controller.example/shop/_store/portfolio/sync') {
    pushes++;
    request={headers:{'x-portfolio-id':headers['X-Portfolio-Id']},body};
    answer=await transport(request);
    assert.doesNotMatch(answer.raw,/"income"|"jobs"|"visits"/);
    return {ok:true,json:async()=>answer};
  }
  calls++;
  const data=JSON.parse(JSON.parse(body).messages[1].content);
  assert.equal(data.portfolio,true);
  assert.equal(data.sites.length,2);
  assert.equal(data.sites[0].roiPercent,400);
  assert.doesNotMatch(body,/east|west|main/);
  const plans=[{site:0,weight:3,tasks:[0]},{site:1,weight:2,tasks:[malformed?99:1]}];
  return {ok:true,json:async()=>({usage:{cost:0.2,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({plans})}}]})};
};
for (const s of [center,east,west]) {
  s.setup({hourly:12});
  await s.fleet.tick();
  assert.match(s.view(),/已关闭/);
}
assert.equal(pushes+calls,0);
east.sample(1,'benefits',900);east.sample(2,'benefits',600);
east.expense(2000);west.expense(3000);center.expense(1000);
await center.save({auto:'yes',total:100});
await east.save({accept:'yes'});
assert.equal(east.fleet.cap(east.config()),0);
assert.match(east.limits.reason('',true),/已用尽/);
assert.match(center.view(),/等待首次同步/);
await assert.rejects(transport(request),{status:409});
const originalFirst=JSON.parse(west.one("SELECT data FROM planner_periods WHERE cycle='daily'").data).jobs[0].id;
await west.save({accept:'yes'});
assert.equal(west.fleet.packets(west.config()).length,2);
assert.match(west.page(),/2 个外站摘要/);
assert.match(west.fleet.packets(west.config()).join(''),/benefits/);
await Promise.all([center.fleet.tick(),center.fleet.tick()]);
await east.fleet.tick();await west.fleet.tick();
assert.equal(calls,1);
assert.match(center.view(),/USD 210.00/);
assert.match(center.view(),/250%/);
assert.match(center.view(),/USD 100.00 \/ USD 100.00/);
assert.equal(east.fleet.cap(east.config()),6000);
assert.equal(west.fleet.cap(west.config()),4000);
assert.equal(west.limits.balances(west.config()).dayLeft,4000);
const job=west.fleet.priority(west.config())[0];
assert.ok(job);
assert.notEqual(job,originalFirst);
assert.equal(JSON.parse(west.one("SELECT data FROM planner_periods WHERE cycle='weekly'").data).jobs[0].id,job);
assert.equal(JSON.parse(west.one("SELECT data FROM planner_periods WHERE cycle='daily'").data).jobs[0].id,job);
assert.equal(center.one("SELECT amount FROM cost_entries WHERE label LIKE '多站分配%'").amount,200000);
await center.fleet.tick();
assert.equal(calls,1);
now+=3600001;
assert.match(center.view(),/数据已过期/);
assert.doesNotMatch(center.view(),/USD 210.00/);
assert.equal(west.fleet.packets(west.config()).length,0);
now+=day;
assert.equal(east.fleet.cap(east.config()),0);
malformed=true;
await east.fleet.tick();await west.fleet.tick();await center.fleet.tick();await west.fleet.tick();
assert.equal(calls,2);
assert.equal(west.fleet.cap(west.config()),0);
assert.match(center.view(),/未生成/);
await west.save({enabled:'no'});
assert.equal(west.fleet.cap(west.config()),undefined);
const n=pushes;
await west.fleet.tick();
assert.equal(pushes,n);
west.setup({currency:'EUR',poolOut:'',poolIn:''});
await west.save({});
assert.match(center.view(),/EUR · 1 个网站/);
assert.match(center.view(),/USD · 2 个网站/);
assert.equal(west.fleet.packets(west.config()).length,0);
east.expense(null,1);
await east.fleet.tick();
assert.match(center.view(),/成本 —/);
assert.equal(calls,2);
const disabled=server('other',{PORTFOLIO_HUB:'http://example.org/',PORTFOLIO_KEY:pairing.east},500);
disabled.setup();
await assert.rejects(disabled.save({}),{status:409});
console.log('Portfolio sync, strategy relay, real cost totals, daily grants, task plans and expiry passed.');

// Exercise the new extension with separate signed clients, actual week windows and the original local spending controls.
const growth=await load('growth');
const mail=[];
const extension={createGrowth:growth,createReports:()=>({start(){},notify:(...args)=>mail.push(args)})};
center=server('main',{PORTFOLIO_PEERS:JSON.stringify(pairing)},6500,true,extension);
[east,west]=['east','west'].map(id=>server(id,{PORTFOLIO_KEY:pairing[id],PORTFOLIO_HUB:'https://controller.example/shop/'},
  id==='east'?10500:5500,true,extension));
for (const s of [center,east,west]) {
  s.setup({hourly:12});
  s.expense(1000,2);
  s.expense(1000,9);
  assert.doesNotMatch(s.view(),/data-growth/);
}
let reviews=0,allocations=0,breakAI=false,delay,started;
const mock=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
  if (url.includes('controller.example')) return mock(url,options);
  const data=JSON.parse(JSON.parse(options.body).messages[1].content);
  assert.doesNotMatch(options.body,/main|east|west|Private Keyword|secret-note|\.example/);
  let answer;
  if (data.assess) {
    reviews++;
    assert.equal(data.sites.length,2); // No consent on the western site.
    assert.equal(data.sites[1].trafficChange,-50);
    if (delay) {started();await delay;}
    answer={reviews:data.sites.map(({site})=>({site,growth:breakAI?120:90,why:'流量下降，收入仍需复核',action:'核对渠道和付费漏斗'}))};
  } else {
    allocations++;
    answer={plans:data.sites.map(({site})=>({site,weight:50,tasks:[0]}))};
  }
  return {ok:true,json:async()=>({usage:{cost:0.1,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]})};
};
const enabled={trend:'yes',auto:'yes',total:80,alerts:'yes',drop:30,digest:'yes',assess:'yes',dynamic:'yes',pauseSites:'yes',floor:3};
const sync=async()=>{await east.fleet.tick();await west.fleet.tick();await center.fleet.tick();await east.fleet.tick();await west.fleet.tick();};
await assert.rejects(center.save({dynamic:'yes'}),{status:400});
await center.save(enabled);
await east.save({trend:'yes',shareAI:'yes',accept:'yes'});
await west.save({trend:'yes',accept:'yes'});
await sync();
assert.equal(reviews,1);
assert.equal(allocations,1);
assert.match(center.view(),/AI 增长潜力 90/);
assert.match(center.view(),/跨站运营日报/);
assert.match(center.view(),/未授权 AI 评估/);
const cap=s=>s.fleet.cap(s.config());
assert.ok(cap(east)>cap(west) && cap(east)+cap(west)<=8000);
assert.match(center.view(),/分配时 28 日 ROI 400%/);
assert.equal(center.one('SELECT COUNT(*) n FROM growth_reports').n,1);
assert.equal(center.one("SELECT COUNT(*) n FROM growth_events WHERE kind='traffic'").n,3);
assert.equal(center.one("SELECT COUNT(*) n FROM cost_entries WHERE label LIKE '多站盈利分析%'").n,1);
assert.equal(east.traffic.length,2);
assert.equal(east.traffic[0][0],east.traffic[1][1]+day);
east.weekly[0]=200;
await sync();
assert.ok(cap(east)>0); // A single bad week is not a sustained loss.
east.weekly[1]=500;
await sync();
assert.equal(cap(east),0);
assert.match(east.view(),/连续亏损/);
assert.match(east.limits.reason('',true),/已用尽/);
assert.match(center.view(),/投入已暂停/);
assert.equal(mail.filter(([kind,key])=>kind==='growthAlert' && key.endsWith('/pause')).length,1);
assert.equal(reviews,1);
assert.equal(allocations,1);
assert.equal(center.one("SELECT COUNT(*) n FROM growth_events WHERE kind='income'").n,1);
now+=day;
await sync();
assert.equal(cap(east),0);
assert.equal(cap(west),8000);
assert.equal(center.one('SELECT COUNT(*) n FROM growth_reports').n,2);
const hold=center.one('SELECT * FROM growth_holds');
await center.save({action:'resume',site:'east',source:hold.source,since:hold.since});
await sync();
assert.doesNotMatch(center.view(),/投入已暂停/);
assert.equal(cap(east),0); // Never issue an additional grant for the same day.
now+=day;
breakAI=true;
await sync();
assert.ok(cap(east)>0 && cap(east)<cap(west));
assert.match(center.view(),/分析失败/);
assert.equal(center.one("SELECT COUNT(*) n FROM growth_events WHERE kind='review'").n,1);
now+=3600001;
await center.fleet.tick();
assert.match(center.view(),/超过一小时未同步/);
assert.equal(center.one("SELECT COUNT(*) n FROM growth_events WHERE kind='offline'").n,2);
now+=6*day;
east.expense(null,1);
await sync();
assert.equal(cap(east),0);
assert.match(center.view(),/收入或成本不完整/);
assert.doesNotMatch(center.view(),/投入已暂停/);
const before=reviews;
await center.save({enabled:'no'});
await center.fleet.tick();
assert.equal(reviews,before);
assert.doesNotMatch(center.view(),/data-growth/);
// Revoking consent while a paid analysis is pending must not publish it or start another allocation.
now+=day;
breakAI=false;
let release;
delay=new Promise(resolve=>{release=resolve;});
const began=new Promise(resolve=>{started=resolve;});
await center.save(enabled);
await east.fleet.tick();await west.fleet.tick();
const pending=center.fleet.tick();
await began;
const previousAllocations=allocations;
await center.save({enabled:'no'});
release();
await pending;
assert.equal(allocations,previousAllocations);
assert.equal(center.one('SELECT state FROM growth_reviews ORDER BY day DESC LIMIT 1').state,'cancelled');

// Stress tiny budgets, site ceilings and redistribution of unused shares.
const allocator=growth({db:new DatabaseSync(':memory:'),roi:r=>r.roi});
for (let n=1;n<=500;n++) {
  const budget=n*97%5000+1;
  const picks=Array.from({length:n%21+1},(_,i)=>({
    weight:1+i*5%100,tasks:[0],row:{roi:1+(n+i)%300,available:1+(i+1)*n%3000,jobs:[{cost:1+(i*n)%500}]}
  }));
  allocator.apportion({budget},picks);
  assert.ok(picks.reduce((s,x)=>s+x.cap,0)<=budget);
  assert.ok(picks.every(x=>Number.isSafeInteger(x.cap) && x.cap>=0 && x.cap<=x.row.available &&
    (x.cap===0 || x.cap>=x.row.jobs[0].cost)));
}
console.log('Cross-site AI assessment, 500 allocation cases, persistent holds, review, consent, reports and alerts passed.');

// Site-level trials use one isolated task, then seven complete days of signed ledger observations.
const recovery=await load('recovery');
let serial=0,lossCalls=0,badLoss=false;
const extra={...extension,createRecovery:recovery,token:()=>digest('code'+ ++serial)};
globalThis.fetch=async (url,options)=>{
  if (url.includes('controller.example')) return mock(url,options);
  const data=JSON.parse(JSON.parse(options.body).messages[1].content);
  assert.doesNotMatch(options.body,/east|west|main|private|example|[a-f0-9]{64}/i);
  let answer;
  if (data.recovery) {
    lossCalls++;
    answer={cases:data.cases.map(({index,jobs})=>({index,why:'访问减少，收入不足以覆盖优化成本',step:'在输入框旁提供有效示例',measure:'比较每百次访问的使用次数和收入',
      job:badLoss?100:jobs.length?0:null}))};
  } else if (data.assess) answer={reviews:data.sites.map(({site})=>({site,why:'收入承压',action:'检查流量',growth:20}))};
  else answer={plans:data.sites.map(({site})=>({site,weight:50,tasks:[0]}))};
  return {ok:true,json:async()=>({usage:{cost:.01,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]})};
};
const controls={...enabled,reviewLoss:'yes',retest:'yes',restoreSites:'yes',poolPct:10,testCap:6,goal:25};
const permit={accept:'yes',trend:'yes',shareAI:'yes',allowTest:'yes',localTest:5};
const freshTrial=async(opts={},consent=permit)=>{
  now+=day;lossCalls=0;
  center=server('main',{PORTFOLIO_PEERS:JSON.stringify(pairing)},5500,true,extra);
  east=server('east',{PORTFOLIO_HUB:'https://controller.example/shop/',PORTFOLIO_KEY:pairing.east},1000,true,extra);
  west=server('west',{PORTFOLIO_HUB:'https://controller.example/shop/',PORTFOLIO_KEY:pairing.west},8500,true,extra);
  for (const s of [center,east,west]) { s.setup({hourly:3});s.expense(1100,2);s.expense(1200,10); }
  east.weekly[0]=300;east.weekly[1]=100;
  await center.save({...controls,...opts});
  await east.save(consent);await west.save({accept:'yes',trend:'yes'});
  await sync();
};
const trialCase=()=>JSON.parse(center.one("SELECT data FROM recovery_cases ORDER BY updated DESC LIMIT 1").data);
function launchTest(actual=4) {
  const job=trialCase().job;
  const action=(k,fields={})=>east.post(k,{id:job,version:east.one("SELECT version FROM optimization_tasks WHERE id=?",job).version,...fields});
  action('start');action('launch');
  if (actual!=null) action('planActual',{actual,launched:now});
}
await freshTrial();
assert.equal(lossCalls,1);
assert.equal(trialCase().state,'issued');
assert.equal(cap(east),500);
assert.equal(cap(west),7500);
assert.equal(east.limits.balances(east.config()).dayLeft,500);
assert.match(east.view(),/提供有效示例/);
assert.match(east.page(),/小额复测/);
assert.deepEqual(JSON.parse(east.one("SELECT data FROM planner_periods WHERE cycle='daily'").data).jobs.map(j=>j.id),[trialCase().job]);
assert.throws(()=>east.post('start',east.one('SELECT id,version FROM optimization_tasks WHERE id<>?',trialCase().job)),{status:409});
launchTest();
await sync();assert.equal(lossCalls,1);assert.equal(cap(east),500);
assert.equal(east.limits.balances(east.config()).dayLeft,100);
now+=7*day;east.weekly[0]=500;
await sync();
assert.equal(trialCase().state,'watch');assert.equal(cap(east),0);
now+=day;
await sync();
assert.equal(trialCase().state,'restored');
assert.equal(trialCase().result.roi,25);
assert.ok(cap(east)>0); // 28-day ROI remains negative. The confirmed trial result restores eligibility temporarily.
assert.equal(lossCalls,1);
await freshTrial();launchTest();now+=8*day;await sync();
assert.equal(trialCase().state,'stopped');
now+=day;await sync();
assert.equal(cap(east),0);assert.equal(lossCalls,1);
await freshTrial();launchTest(null);now+=8*day;await sync();
assert.equal(trialCase().state,'missing');
assert.equal(cap(east),0);
await freshTrial();now+=day;await sync();
assert.equal(trialCase().state,'missed');
assert.equal(cap(east),0);
await freshTrial({restoreSites:'no'});launchTest();now+=8*day;east.weekly[0]=1200;await sync();
assert.equal(trialCase().state,'passed');assert.equal(cap(east),0);
await freshTrial();launchTest(6);now+=8*day;east.weekly[0]=1200;await sync();
assert.equal(trialCase().state,'stopped');assert.equal(cap(east),0);
await freshTrial({}, {...permit,allowTest:'no'});
assert.equal(trialCase().state,'reviewed');assert.equal(cap(east),0);
await freshTrial({}, {...permit,shareAI:'no',allowTest:'no'});
assert.equal(lossCalls,0);assert.equal(cap(east),0);
badLoss=true;await freshTrial();await sync();
assert.equal(lossCalls,1);assert.equal(cap(east),0);
assert.equal(center.one('SELECT state FROM recovery_runs').state,'failed');
console.log('Site recovery grants, launch, observation, restoration, stop, missing costs and consent passed.');

// The controller can itself be a paused site. Both pilots together must respect the common pool.
badLoss=false;now+=day;
center=server('main',{PORTFOLIO_PEERS:JSON.stringify(pairing)},600,true,extra);
east=server('east',{PORTFOLIO_HUB:'https://controller.example/shop/',PORTFOLIO_KEY:pairing.east},600,true,extra);
west=server('west',{PORTFOLIO_HUB:'https://controller.example/shop/',PORTFOLIO_KEY:pairing.west},700,true,extra);
for (const s of [center,east,west]) {
  s.setup({hourly:2});s.expense(1300,2);s.expense(1000,10);
  s.weekly[0]=100;s.weekly[1]=50;
}
await center.save({...controls,...permit,localTest:4});
await east.save(permit);
await west.save(permit);
await sync();
assert.equal(cap(center),400);
assert.equal(cap(east)+cap(west),400);
assert.match(center.view(),/本站小额复测/);
assert.ok(center.one('SELECT COUNT(*) n FROM recovery_receipts').n===1);
const local=center.one("SELECT source,since FROM growth_holds WHERE source=?",digest('experience/'+center.one('SELECT scope FROM planner_config').scope));
await center.save({action:'resume',site:'main',...local});
assert.equal(cap(center),0);
assert.equal(JSON.parse(center.one('SELECT data FROM recovery_cases WHERE source=?',local.source).data).state,'cancelled');
await east.save({...permit,allowTest:'no'});
assert.equal(cap(east),0);
assert.equal(JSON.parse(center.one("SELECT data FROM recovery_cases WHERE json_extract(data,'$.id')='east'").data).state,'cancelled');
console.log('Controller self-test, shared pool ceiling and cancellation passed.');

// Feed two real, signed site trials into a third site. No mock rows in the knowledge tables.
const playbook=await load('playbook');
let books,lossPlans,invalidBook=false,attempt='sample',lastHint;
globalThis.fetch=async (url,options)=>{
  if (url.includes('controller.example')) return mock(url,options);
  const data=JSON.parse(JSON.parse(options.body).messages[1].content);
  assert.doesNotMatch(options.body,/east|west|main|private|example|[a-f0-9]{64}/i);
  let answer;
  if (data.playbook) {
    books.push(data);
    assert.doesNotMatch(options.body,/输入框旁|运营域名/);
    answer={lessons:data.lessons.map(({index,state})=>({index,note:state==='avoid'?'发现亏损，应改测其他方向。':'小样本达标，复核实际收入。'})),
      picks:data.sites.map(({index})=>({index,choice:invalidBook?99:0}))};
  } else if (data.recovery) {
    lossPlans++;
    lastHint=data.cases[0].jobs[0]?.experience;
    answer={cases:data.cases.map(({index,jobs})=>({index,why:'转化偏低',step:'在输入框旁提供有效示例',measure:'复核收入',
      strategy:attempt,job:jobs.length?0:null}))};
  } else if (data.assess) answer={reviews:data.sites.map(({site})=>({site,why:'成本需要控制',action:'检查渠道',growth:50}))};
  else answer={plans:data.sites.map(({site})=>({site,weight:50,tasks:[0]}))};
  return {ok:true,json:async()=>({usage:{cost:.01,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]})};
};
const network={...extra,createPlaybook:playbook};
const learner={...permit,shareResults:'yes',useResults:'yes'};
const bookConfig={...controls,...learner,total:100,library:'yes',distill:'yes',matchSites:'yes',minimum:2};
async function train(second,options={},targetTool='compress',offers=['service']) {
  books=[];lossPlans=0;now+=day;attempt='sample';
  center=server('main',{PORTFOLIO_PEERS:JSON.stringify(pairing)},7500,true,network,targetTool,offers);
  [east,west]=['east','west'].map(alias=>server(alias,{PORTFOLIO_HUB:'https://controller.example/shop/',PORTFOLIO_KEY:pairing[alias]},600,true,network));
  for (const s of [center,east,west]) {s.setup({hourly:2});s.expense(1100,2);s.expense(1200,10);}
  for (const s of [east,west]) {s.weekly[0]=300;s.weekly[1]=100;}
  await center.save({...bookConfig,...options});
  await east.save(learner);await west.save(learner);await sync();
  assert.equal(lossPlans,1);
  assert.equal(books.length,0);
  if (options.library==='no') assert.equal(lastHint,undefined);
  else {
    assert.equal(lastHint.tool,'compress');
    assert.equal(lastHint.offer,'paid');
    assert.equal(lastHint.layout,'single');
  }
  for (const s of [east,west]) {
    assert.equal(cap(s),500);
    const id=s.fleet.priority(s.config())[0];
    for (const action of ['start','launch','planActual'])
      s.post(action,{id,version:s.one('SELECT version FROM optimization_tasks WHERE id=?',id).version,launched:now,actual:s===east?3:4});
  }
  now+=8*day;
  east.weekly[0]=900;west.weekly[0]=second;
  await sync();
  await sync();
}
async function pauseCenter() {
  now+=day;
  center.weekly[0]=300;center.weekly[1]=100;
  center.expense(1400,1);
  await sync();
  return JSON.parse(center.one("SELECT data FROM recovery_cases WHERE json_extract(data,'$.id')='main'").data);
}
await train(600);
assert.equal(books.length,1);
assert.equal(books[0].lessons.length,1);
assert.equal(books[0].lessons[0].roi,114.3);
assert.equal(books[0].lessons[0].wins,2);
assert.equal(books[0].sites.length,3);
assert.match(center.view(),/小样本达标/);
assert.match(east.view(),/推荐 · 增加可运行示例/);
assert.doesNotMatch(east.view(),/小样本达标/);
assert.equal((await pauseCenter()).state,'issued');
assert.equal(lastHint.prefer,'sample');
assert.equal(books.length,1);
await train(100);
assert.equal(books[0].lessons[0].state,'avoid');
assert.match(west.view(),/避免重复 · 增加可运行示例/);
assert.equal((await pauseCenter()).lesson.blocked,true);
assert.ok(lastHint.avoid.includes('sample'));
assert.equal(cap(center),0);
assert.match(center.view(),/已拦截复测额度/);
const badCase=JSON.parse(center.one("SELECT data FROM recovery_cases WHERE json_extract(data,'$.id')='west'").data);
await center.save({action:'omit',code:badCase.code});
assert.doesNotMatch(center.view(),/data-policy="avoid"/);
assert.match(center.view(),/data-policy="watch"/);
await center.save({action:'include',code:badCase.code});
assert.match(center.view(),/data-policy="avoid"/);
await west.save({...learner,shareResults:'no'});
assert.doesNotMatch(center.view(),/data-policy="avoid"/);
await train(100);
attempt='compare'; // Merely relabeling a previously losing instruction does not fund it.
assert.equal((await pauseCenter()).lesson.blocked,true);
assert.equal(cap(center),0);
await train(600,{minimum:3});
assert.match(center.view(),/data-policy="watch"/);
assert.equal(books[0].sites.length,0);
await train(600,{library:'no',distill:'no',matchSites:'no'});
assert.equal(books.length,0);
assert.doesNotMatch(center.view(),/data-playbook/);
await train(600,{},'convert');
assert.equal(books[0].sites.length,2);
const unrelated=await pauseCenter();
assert.equal(lastHint.tool,'convert');
assert.equal(lastHint.prefer,null);
assert.equal(unrelated.lesson.blocked,false);
await train(600,{},'compress',['ad']);
assert.equal(books[0].sites.length,2);
await pauseCenter();
assert.equal(lastHint.offer,'ad');
assert.equal(lastHint.prefer,null);
invalidBook=true;
await train(600);
assert.equal(books.length,1);
assert.match(center.view(),/AI 分析失败/);
assert.doesNotMatch(east.view(),/推荐 · 增加可运行示例/);
console.log('Cross-site playbook: actual evidence, weighted ROI, AI picks, vetoes, exclusion, opt-out and invalid response passed.');

// Real signed experiment grants, independently launched tasks, seven complete days and staged rollout.
const experiments={...network,createExperiments:await load('experiments')};
const join={...learner,joinIdeas:'yes',joinRollout:'yes'};
const discoverConfig={...bookConfig,...join,newIdeas:'yes',fundIdeas:'yes',rollout:'yes',ideaCap:4,ideaPct:3,ideaGoal:30};
let proposals=[],badIdea=false;
const beforeIdeas=globalThis.fetch;
globalThis.fetch=async (url,opts)=>{
  if (!url.includes('controller.example')) {
    const data=JSON.parse(JSON.parse(opts.body).messages[1].content);
    if (data.experiments) {
      proposals.push(data);
      assert.doesNotMatch(opts.body,/main|east|west|private|example|[a-f0-9]{64}/i);
      const idea={index:badIdea?999:0,strategy:'guide',why:'会话下降，验证完成率',step:'增加可复制的操作步骤',measure:'核对每周收入和成功次数'};
      return {ok:true,json:async()=>({usage:{cost:.01,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({idea})}}]})};
    }
  }
  return beforeIdeas(url,opts);
};
const record=()=>JSON.parse(center.one('SELECT data FROM experiment_ideas WHERE json_extract(data,\'$.profile.tool\')=\'compress\' ORDER BY rowid LIMIT 1')?.data||'null');
const offer=s=>s.fleet.priority(s.config())[0];
async function lab(options={},westOptions={},tool='compress') {
  proposals=[];now+=day;
  center=server('main',{PORTFOLIO_PEERS:JSON.stringify(pairing)},7500,true,experiments);
  [east,west]=['east','west'].map(alias=>server(alias,{PORTFOLIO_HUB:'https://controller.example/shop/',PORTFOLIO_KEY:pairing[alias]},
    9000,true,experiments,alias==='west'?tool:'compress'));
  for (const s of [center,east,west]) {
    s.setup({hourly:2});s.expense(300,2);s.expense(200,10);
    assert.doesNotMatch(s.view(),/data-experiments/);
  }
  await center.save({...discoverConfig,...options});
  await east.save(join);await west.save({...join,...westOptions});
  await sync();
}
async function launchIdea(s,actual=2,confirm=true) {
  const id=offer(s),t=record().rounds.at(-1);
  assert.equal(t.job,id);
  const form={action:'confirmIdea',code:t.code};
  await assert.rejects(s.save(form),{status:409});
  for (const action of ['start','launch',...(actual==null?[]:['planActual'])])
    s.post(action,{id,version:s.one('SELECT version FROM optimization_tasks WHERE id=?',id).version,launched:now,actual});
  if (confirm) await s.save(form);
}
async function settleIdea(s,income=4000) {
  now+=day;
  await sync();
  assert.equal(record().state,'watch');
  assert.equal(cap(s),0);
  now+=7*day;
  s.weekly[0]=income;
  await sync();
}
await lab();
assert.equal(proposals.length,1);
assert.equal(proposals[0].candidates[0].latest.income,2600);
assert.equal(proposals[0].candidates[0].trafficChange,-50);
assert.equal(record().state,'trial');
assert.equal(cap(center),300);
assert.ok([center,east,west].reduce((n,s)=>n+cap(s),0)<=10000);
assert.match(center.view(),/增加可复制的操作步骤/);
await launchIdea(center);
await settleIdea(center);
assert.equal(record().rounds[0].result.delta,1400);
assert.equal(record().rounds[1].stage,'trial');
assert.equal(record().rounds[1].id,'east');
assert.match(east.view(),/增加可复制的操作步骤/);
assert.doesNotMatch(east.view(),/会话下降，验证完成率/);
await launchIdea(east);
await settleIdea(east);
assert.equal(record().rounds[2].stage,'rollout');
assert.equal(record().rounds[2].id,'west');
assert.equal(cap(west),300);
assert.match(west.page(),/已验证策略推广/);
await launchIdea(west);
await settleIdea(west,2700); // Strong existing revenue, but the incremental return is negative.
assert.equal(record().state,'stopped');
assert.equal(record().rounds[2].result.roi,-50);
assert.equal(proposals.length,2);
assert.ok(proposals[1].candidates.every(c=>!c.available.includes('guide')));
assert.equal(center.one('SELECT COUNT(*) n FROM experiment_ideas').n,1);
await lab();
await launchIdea(center,4);
await settleIdea(center);
assert.equal(record().state,'stopped');
assert.equal(record().rounds.length,1);
await lab();
await launchIdea(center,2,false);
now+=day;
await sync();
assert.equal(record().state,'missed');
await lab();
await launchIdea(center,null);
await settleIdea(center);
assert.equal(record().state,'missing');
await lab({fundIdeas:'no',rollout:'no'});
assert.equal(record().state,'ready');
assert.equal(record().rounds.length,0);
await center.save({action:'closeIdea',idea:record().code});
assert.equal(record().state,'closed');
await lab({newIdeas:'no',fundIdeas:'no',rollout:'no'});
assert.equal(record(),null);
assert.equal(proposals.length,0);
await lab({}, {joinRollout:'no'});
await launchIdea(center);await settleIdea(center);
await launchIdea(east);await settleIdea(east);
assert.equal(record().rounds.length,2);
assert.equal(record().state,'passed');
await lab({}, {},'json');
await launchIdea(center);await settleIdea(center);
await launchIdea(east);await settleIdea(east);
assert.equal(record().rounds.length,2);
await lab();
await launchIdea(center);await settleIdea(center);
await east.save(learner);
assert.equal(record().state,'cancelled');
assert.equal(cap(east),0);
await lab({rollout:'no'});
await launchIdea(center);await settleIdea(center);
await launchIdea(east);await settleIdea(east);
assert.equal(record().rounds.length,2);
assert.match(center.view(),/推广未开启/);
await lab();
await center.save({action:'closeIdea',idea:record().code});
assert.equal(cap(center),0);
assert.equal(record().state,'closed');
await lab();
await launchIdea(center);await settleIdea(center);
await center.save({...discoverConfig,joinIdeas:'no',joinRollout:'no'});
await sync();
assert.equal(cap(east),0);
assert.equal(record().state,'cancelled');
await lab({ideaCap:.01});
assert.equal(proposals.length,0);
assert.equal(record(),null);
await assert.rejects(center.save({...discoverConfig,ideaPct:11}),{status:400});
await assert.rejects(east.save({...join,useResults:'no'}),{status:400});
badIdea=true;
await lab();
assert.equal(record(),null);
assert.match(center.view(),/AI 响应无效/);
console.log('New strategy discovery, capped pilots, operator confirmation, incremental returns, staged rollout, consent and stop rules passed.');
