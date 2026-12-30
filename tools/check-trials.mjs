// Exercise the actual private modules. No provider calls or real payments.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const tasks=await load('tasks'),client=await load('ai-client');
const day=86400000,start=Date.UTC(2026,11,31),midnight=start+day;
let now=midnight-1800000;
Date.now=()=>now;
const db=new DatabaseSync(':memory:');
const one=(sql,...v)=>db.prepare(sql).get(...v),all=(sql,...v)=>db.prepare(sql).all(...v),run=(sql,...v)=>db.prepare(sql).run(...v);
const seeds=['优化付费转化','改善操作流程','补充教程'].map((goal,i)=>({
  kind:'tool',goal,tool:'json',path:'json/',label:'JSON',reason:'',action:'',signal:i===2?{rank:true}:undefined}));
const digest=s=>createHash('sha256').update(s).digest('hex');
const site={base:'https://example.org/',admin:{ga4Sync:true,conversion:true,planner:true,roi:true,costs:true,limits:true,trials:true},
  insightTools:[{id:'json',path:'json/',label:'JSON',offers:[]}]};
const messages=[];
let revenue=5000,views=100;
const ctx={site,db,one,all,run,digest,base:new URL(site.base),live:true,store:'/_store/',
  env:{SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'model',SEO_AI_API_KEY:'test-key'},
  createTrials:await load('trials'),createPlanner:await load('planner'),createROI:await load('roi'),createCosts:await load('costs'),createLimits:await load('limits'),
  createReports:()=>({start(){},notify:(...args)=>messages.push(args)}),
  esc:String,form:(_u,_p,s)=>s,hiddenInput:(k,v)=>k+'='+v+' ',button:String,when:String,
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},insights:{candidates:()=>seeds},
  sync:{state:()=>({last:{success:now,message:'同步成功'}})},
  analytics:{sources:new Map([['ga4',true]]),snapshot:()=>({scope:'ga4',start:Math.floor(now/day)*day-28*day,end:Math.floor(now/day)*day-day,
    data:JSON.stringify({traffic:[10,20],uses:[],pages:[['/json/',views]]})}),taskConversions:()=>new Map([['json',{visits:50,amounts:{USD:revenue}}]])}};
let app=tasks(ctx),requests=0;
globalThis.fetch=async(url,options)=>{
  requests++;
  assert.doesNotMatch(options.body,/test-key|json\/|优化付费转化|备注/);
  return {ok:true,json:async()=>({usage:{currency:'USD',cost:1},choices:[{message:{content:'{"advice":"对比付费入口点击率"}'}}]})};
};
const ai=(id='')=>client({...ctx,costs:app.planner.costs}).send('draft',{},id);
const page=(q='plan=1')=>app.page({},new URL(site.base+'?'+q));
const [low,high,other]=all('SELECT * FROM optimization_tasks ORDER BY rowid').map(r=>r.id);
const row=id=>one('SELECT * FROM optimization_tasks WHERE id=?',id);
const post=(action,extra={})=>app.change(new URLSearchParams({action,planVersion:JSON.parse(one('SELECT spec FROM planner_config')?.spec||'{}').version||0,...extra}));
const act=(id,action,extra={})=>post(action,{id,version:row(id).version,...extra});
const expense=(id,amount)=>act(id,'planExpense',{amount,label:'校对',costStamp:page('focus='+id).match(/costStamp=(\w+)/)[1]});
const cfg=(extra={})=>post('planConfig',{enabled:'yes',tracking:'yes',roi:'yes',costs:'yes',meter:'yes',timer:'yes',
  daily:'yes',weekly:'yes',currency:'USD',hourly:60,growth:5,minutes:240,budget:100,mode:'balanced',
  limits:'yes',weekCap:120,monthCap:130,warnAt:80,aiReserve:2,minCases:2,roiFloor:0,stopLoss:'yes',pauseLow:'yes',profitFirst:'yes',...extra});
function history(id,ago,gain,amount=4000) {
  const r=row(id),launched=start-ago*day,key=id+'-'+ago;
  run("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,result) VALUES(?,?,?,'done',?,?,?,?)",
    key,r.scope,r.seed,launched,launched,launched,JSON.stringify({ga4:{views:150},conversion:{amounts:{USD:5000+gain}}}));
  run('INSERT INTO planner_results VALUES(?,?,?,?,NULL,?)',r.scope,key,launched,
    JSON.stringify({currency:'USD',type:'tool',key:'views',volume:100,base:5000,score:10}),amount);
}
const trials=()=>all('SELECT * FROM task_trials ORDER BY rowid');
const latest=()=>trials().at(-1);
const review={reviewLow:'yes',trialCap:5,trialGoal:20,trialRounds:2,timer:''};
const auto={...review,autoTrial:'yes',autoRestore:'yes'};
const plan=()=>JSON.parse(one("SELECT data FROM planner_periods WHERE cycle='daily' ORDER BY start DESC").data);
history(low,60,1000); history(low,100,0);
cfg(); assert.doesNotMatch(page(),/data-trials/);
assert.throws(()=>cfg({...review,trialRounds:0}),{status:400});
assert.throws(()=>cfg({...auto,trialAI:'yes',trialProvider:'stale'}),{status:400});
cfg(review); assert.match(page(),/可能原因/);
assert.equal(trials().length,0);
cfg({...auto,budget:4});assert.match(page(),/余额不足以预留整轮/);
assert.equal(trials().length,0);
cfg({...auto,stopLoss:''});page();assert.equal(trials().length,0);
const trialProvider=page().match(/trialProvider=(\w+)/)[1];
cfg({...auto,trialAI:'yes',trialProvider});page();
await new Promise(r=>setImmediate(r));
assert.equal(requests,1);
app=tasks(ctx);
assert.match(page(),/对比付费入口点击率/);
const a=latest().child;
assert.equal(trials().length,1);
assert.equal(requests,1);
assert.equal(plan().budget,9500);
assert.ok(!plan().jobs.some(j=>[low,a].includes(j.id)));
assert.throws(()=>act(low,'start'),/暂停/);
assert.throws(()=>act(low,'planResume',{evidence:latest().evidence}),{status:409});
cfg(review);page();assert.throws(()=>act(a,'start'),/暂停/);
cfg({...auto,currency:'EUR'});page();assert.throws(()=>act(a,'start'),/币种/);
cfg({...auto,budget:5});page();
assert.throws(()=>act(other,'start'),/自动止损/);
expense(a,3);
await assert.rejects(ai(a),/余额不足/);
act(a,'start');
act(a,'launch');
now+=28*day;revenue=8000;views+=10;page();
assert.equal(latest().state,'active');
revenue=5100;now+=day;page();
assert.equal(trials()[0].state,'retry');
const b=latest().child;
assert.notEqual(a,b);
assert.equal(latest().round,2);
assert.equal(requests,1);
assert.equal(JSON.parse(latest().stats).roiPct,-75);
assert.throws(()=>act(low,'start'),/暂停/);
act(b,'start');act(b,'launch');
now+=29*day;revenue+=600;views+=10;page();
assert.equal(latest().state,'active'); // no confirmed cost
act(b,'planActual',{launched:row(b).launched,actual:5});
cfg(auto);
assert.match(page(),/已自动恢复/);
assert.equal(latest().state,'restored');
app=tasks(ctx);page();
assert.equal(trials().length,2);
act(low,'start');assert.equal(row(low).state,'doing');
history(high,160,0);history(high,200,0);
page();
for (let i=1;i<=2;i++) {
  const t=latest();
  assert.equal(t.parent,high);assert.equal(t.round,i);
  act(t.child,'start'); expense(t.child,5);
  await assert.rejects(ai(t.child),/预算已用尽/);
  act(t.child,'launch');
  now+=29*day;revenue-=100;views-=5;page();
}
assert.equal(latest().state,'stopped');
app=tasks(ctx);now+=60*day;page();page();
assert.equal(trials().length,4);
assert.throws(()=>act(high,'start'),/已停止投入/);
assert.equal(requests,1);
// A passing trial stays paused when automatic restoration is not authorized.
history(other,240,0);history(other,280,0);
cfg({...auto,autoRestore:''});page();
const manual=latest();
assert.equal(manual.parent,other);
act(manual.child,'start');expense(manual.child,1);act(manual.child,'launch');
now+=29*day;revenue+=200;views+=40;page();
assert.equal(latest().state,'passed');
assert.throws(()=>act(other,'start'),/待确认/);
const release=page('focus='+other).match(/evidence=(\w+)/)[1];
act(other,'planResume',{evidence:release});page();
act(other,'start');
assert.equal(latest().state,'manual');
const addParent=goal=>{
  seeds.push({...seeds[1],goal});
  page();
  return latest();
};
cfg(auto);
const over=addParent('改进工具结果');
act(over.child,'start');act(over.child,'launch');
act(over.child,'planActual',{launched:row(over.child).launched,actual:6});
page();
assert.equal(latest().state,'stopped');
assert.match(latest().verdict,/超过限额/);
now+=29*day;
const shared=addParent('增加示例');
act(shared.child,'start');expense(shared.child,1);act(shared.child,'launch');
act(other,'launch');
now+=29*day;revenue+=200;views+=40;page();
assert.equal(latest().state,'stopped');
assert.match(latest().verdict,/重叠/);
assert.equal(requests,1);
console.log('通过：默认关闭、预留隔离、AI 授权和记账、重启去重、复测 28 天、成本待核、达标恢复、手动确认、持续亏损止损、超支与重叠拦截');

// Upgrade a running site. The historical rows above predate the knowledge module.
ctx.createStrategies=await load('strategies');
app=tasks(ctx);
assert.doesNotMatch(page(),/data-strategies/);
const learn={...review,learn:'yes',strategyMin:2};
const apply={...auto,...learn,reuse:'yes'};
const share={...apply,strategyAI:'yes',strategyProvider:trialProvider};
assert.throws(()=>cfg({...learn,strategyMin:1}),{status:400});
assert.throws(()=>cfg({...share,strategyProvider:'stale'}),{status:400});
cfg(learn);
assert.match(page(),/5 次有效复测/);
assert.doesNotMatch(page('focus='+shared.child),/data-lesson/);
assert.doesNotMatch(page('focus='+over.child),/data-lesson/);
assert.match(page('focus='+a),/排除这次复测/);
act(a,'planLesson',{lessonAction:'exclude'});
app=tasks(ctx);
assert.match(page(),/4 次有效复测/);
act(a,'planLesson',{lessonAction:'restore'});
assert.match(page(),/5 次有效复测/);
cfg({...learn,currency:'EUR'});assert.match(page(),/0 次有效复测/);
cfg({...learn,...auto});
function complete(t,gain,cost=2) {
  act(t.child,'start');expense(t.child,cost);act(t.child,'launch');
  now+=29*day;revenue+=gain;views+=30;page();
}
const successes=[];
for (let i=0;i<2;i++) {
  const first=addParent('示例测试 '+i);
  assert.equal(JSON.parse(row(first.child).seed).strategy,'example');
  complete(first,-50);
  const next=latest();
  assert.equal(next.round,2);
  assert.equal(JSON.parse(row(next.child).seed).strategy,'checkout');
  complete(next,i===0?400:900,i===0?1:3);
  successes.push(next.child);
}
const group='usage/views/tool';
assert.match(page(),/累计 ROI 225%/); // (1300 - 400) / 400
assert.match(page(),/避免复用 · 只在结果区增加付费示例/);
assert.match(page(),/优先复用 · 只简化购买入口/);
assert.equal(app.planner.strategies.guidance(JSON.parse(one('SELECT spec FROM planner_config').spec),{group,trafficDelta:20,incomeDelta:0}),undefined);
const before=trials().length;
cfg(learn);
addParent('改进工具说明');
assert.equal(trials().length,before);
assert.equal(requests,1);
const sent=[];
globalThis.fetch=async(url,{body})=>{
  const data=JSON.parse(JSON.parse(body).messages[1].content);
  sent.push(data);
  const reply=data.trial?{id:'checkout',advice:'核对入口点击与净收款'}:
    {adjustments:data.groups.map(s=>({group:s.group,points:0,reason:'按已验证方案执行'}))};
  return {ok:true,json:async()=>({usage:{cost:1,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]})};
};
cfg({...share,trialAI:'yes',trialProvider,adjust:'yes',roiProvider:trialProvider});
page();await new Promise(r=>setImmediate(r));
const selected=latest();
assert.equal(JSON.parse(row(selected.child).seed).strategy,'checkout');
assert.equal(sent[0].experience.selected.roiPct,225);
assert.equal(sent[0].experience.avoid[0].id,'example');
assert.doesNotMatch(JSON.stringify(sent),/改进工具说明|示例测试|json\/|test-key|备注/);
assert.match(page('focus='+selected.child),/核对入口点击与净收款/);
assert.equal(app.planner.strategies.forDraft(selected.parent).prefer[0].id,'checkout');
assert.equal(app.planner.strategies.forDraft(selected.parent).avoid[0].id,'example');
assert.equal(sent.filter(d=>d.trial).length,1);
act(selected.child,'archive');page();
// The same evidence reaches AI scoring for an eligible regular task, without a separate AI request.
now+=day;
cfg({...share,adjust:'yes',roiProvider:trialProvider,roiFloor:-100,autoTrial:''});
seeds.push({...seeds[1],goal:'改进使用引导'});
page();
await app.planner.roi.idle();
const scoring=sent.filter(d=>d.groups).at(-1);
assert.equal(scoring.groups.find(g=>g.group===group).experience.prefer[0].id,'checkout');
assert.equal(scoring.groups.find(g=>g.group===group).experience.avoid[0].id,'example');
assert.doesNotMatch(JSON.stringify(scoring),/改进使用引导|示例测试|json\/|备注/);
const regular=one("SELECT id FROM optimization_tasks WHERE json_extract(seed,'$.goal')='改进使用引导'");
act(regular.id,'archive');
cfg(share);
page();
const count=trials().length;
// Reconciled costs replace old outcomes. Both options now lose money, so no new allocation.
for (const id of successes) act(id,'planActual',{actual:12,launched:row(id).launched});
addParent('重新测试引导');
assert.equal(trials().length,count);
assert.match(page(),/均需避开/);
assert.equal(app.planner.strategies.forDraft(selected.parent).avoid.length,2);
app=tasks(ctx);page();assert.equal(trials().length,count);
cfg(review);
assert.doesNotMatch(page(),/data-strategies/);
assert.equal(app.planner.strategies.forDraft(selected.parent),undefined);
assert.equal(trials().length,count);
console.log('通过：历史经验、排除与恢复、累计 ROI、币种隔离、优先复用、AI 聚合授权、成本修订、全部亏损停止分配和关闭保留');
