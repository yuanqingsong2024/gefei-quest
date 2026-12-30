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
const site={base:'https://example.org/',admin:{ga4Sync:true,conversion:true,planner:true,roi:true,costs:true,limits:true},
  insightTools:[{id:'json',path:'json/',label:'JSON',offers:[]}]};
const messages=[];
const ctx={site,db,one,all,run,digest,base:new URL(site.base),live:true,store:'/_store/',
  env:{SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'model',SEO_AI_API_KEY:'test-key'},
  createPlanner:await load('planner'),createROI:await load('roi'),createCosts:await load('costs'),createLimits:await load('limits'),
  createReports:()=>({start(){},notify:(...args)=>messages.push(args)}),
  esc:String,form:(_u,_p,s)=>s,hiddenInput:(k,v)=>k+'='+v+' ',button:String,when:String,
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},insights:{candidates:()=>seeds},
  analytics:{sources:new Map(),taskConversions:()=>new Map([['json',{visits:50,amounts:{USD:5000}}]])}};
let app=tasks(ctx),requests=0;
globalThis.fetch=async()=>{requests++;return {ok:true,json:async()=>({usage:{currency:'USD',cost:1}})};};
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
const plan=cycle=>JSON.parse(one('SELECT data FROM planner_periods WHERE cycle=? ORDER BY start DESC',cycle).data);
assert.doesNotMatch(page(),/自动止损中/);
assert.throws(()=>cfg({monthCap:-1}),{status:400});
cfg();
page();
assert.equal(plan('weekly').budget,12000);
act(other,'start');
now=midnight+1800000;
page();
assert.equal(plan('daily').budget,6000); // Day has 70 left, week has only 60.
assert.equal(plan('weekly').jobs.find(j=>j.id===other)?.cost,0);
assert.equal(plan('weekly').budget,6000); // Thursday and Friday share the same week
act(other,'archive');
expense(high,39);
page();
assert.equal(plan('daily').budget,2100);
assert.ok(messages.some(m=>m[0]==='budgetAlert' && m[2].includes('本周预算已达预警线')));
const count=messages.length;
app=tasks(ctx); page();
assert.equal(messages.length,count);
expense(high,20);
await assert.rejects(ai(),/预留/);
assert.equal(requests,0);
expense(high,1);
assert.match(page(),/自动止损中/);
assert.throws(()=>act(low,'start'),/自动止损/);
await assert.rejects(ai(high),/自动止损/);
assert.equal(requests,0);
assert.equal(plan('daily').jobs.length,0);
expense(high,5); // Actual expenses may still arrive while stopped.
assert.match(page(),/本周预算已用尽/);
now=midnight+3*day+1; // Monday, January 4. January costs already total 95.
page();
assert.equal(plan('weekly').budget,3500);
assert.equal(plan('daily').budget,3500);
await ai();
page();
assert.equal(plan('weekly').budget,3400);
const settle=app.planner.costs.beginAI(high,'SEO 草稿','model');
page();
assert.equal(plan('weekly').budget,3200);
settle({currency:'USD',cost:2});
page();
assert.equal(plan('weekly').budget,3200);
expense(high,32);
assert.match(page(),/本月预算已用尽/);
now=Date.UTC(2027,1,1,1);
page();
assert.equal(plan('daily').budget,10000);
act(other,'restore');
act(other,'start');
expense(other,20);
act(other,'launch');
act(other,'planActual',{actual:35,launched:row(other).launched});
page();
assert.equal(plan('daily').budget,6500); // Manual total replaces the ledger.
function history(id,ago,gain,amount=4000) {
  const r=row(id),launched=start-ago*day,key=id+'-'+ago;
  run("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,result) VALUES(?,?,?,'done',?,?,?,?)",
    key,r.scope,r.seed,launched,launched,launched,JSON.stringify({ga4:{views:150},conversion:{amounts:{USD:5000+gain}}}));
  run('INSERT INTO planner_results VALUES(?,?,?,?,NULL,?)',r.scope,key,launched,
    JSON.stringify({currency:'USD',type:'tool',key:'views',volume:100,base:5000,score:10}),amount);
}
history(low,60,1000);
history(high,100,9000);
history(high,140,9000);
assert.doesNotMatch(page('focus='+low),/恢复此待办/);
history(low,200,1000);
assert.match(page(),/高收益优先/);
assert.equal(app.planner.list('todo',10,0)[0].id,high);
assert.ok(plan('weekly').jobs.some(j=>j.id===high));
assert.ok(!plan('weekly').jobs.some(j=>j.id===low));
const token=page('focus='+low).match(/evidence=(\w+)/)[1];
assert.throws(()=>act(low,'start'),/已暂停/);
await assert.rejects(ai(low),/已暂停/);
assert.equal(requests,1);
assert.throws(()=>act(low,'planResume',{evidence:'old'}),{status:409});
act(low,'planResume',{evidence:token});
app=tasks(ctx);
assert.match(page('focus='+low),/手动恢复/);
cfg({budget:'35.27'}); page();
assert.equal(plan('daily').budget,27);
cfg({budget:0}); page();
assert.throws(()=>act(low,'start'),/自动止损/);
cfg({limits:''});
assert.doesNotMatch(page(),/自动止损中/);
act(low,'start');
assert.equal(row(low).state,'doing');
console.log('通过：跨年工时、日周月余量、预警去重、费用预留、超支拦截与自动恢复、收益优先和手动恢复');
