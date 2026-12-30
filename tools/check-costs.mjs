// Generated private modules only, controlled clock and local receipts.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await load('tasks'),client=await load('ai-client');
const day=86400000,start=Date.UTC(2026,9,5);
let now=start+100000;
Date.now=()=>now;
const db=new DatabaseSync(':memory:');
const one=(sql,...v)=>db.prepare(sql).get(...v),all=(sql,...v)=>db.prepare(sql).all(...v),run=(sql,...v)=>db.prepare(sql).run(...v);
const site={base:'https://example.org/',admin:{ga4Sync:true,conversion:true,planner:true,roi:true,costs:true},
  insightTools:[{id:'json',path:'json/',label:'JSON',offers:[]}]};
const seeds=['改善操作流程','补充教程','优化高频操作'].map(goal=>({kind:'tool',goal,tool:'json',path:'json/',label:'JSON',reason:'',action:''}));
const digest=s=>createHash('sha256').update(s).digest('hex');
const env={DATA_DIR:mkdtempSync(tmpdir()+'/cost-check-'),SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'model',SEO_AI_API_KEY:'mock-test-secret'};
const ctx={site,db,one,run,all,base:new URL(site.base),live:true,env,store:'/_store/',digest,
  createPlanner:await load('planner'),createROI:await load('roi'),createCosts:await load('costs'),
  esc:String,form:(_u,_page,s)=>s,hiddenInput:(k,v)=>k+'='+v+' ',button:String,when:String,
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},insights:{candidates:()=>seeds},
  sync:{state:()=>({last:{success:now,message:'同步成功'}})},
  analytics:{sources:new Map([['ga4',{}]]),snapshot:()=>({scope:'ga4',start:Math.floor(now/day)*day-28*day,end:Math.floor(now/day)*day-day,
    data:JSON.stringify({traffic:[0,10],uses:[],pages:[['/json/',now>=start+29*day?160:100]]})}),
    taskConversions:()=>new Map([['json',{visits:100,retained:6,amounts:{USD:now>=start+29*day?11000:5000}}]])}};
let app=create(ctx);
const page=(query='plan=1')=>app.page({},new URL(site.base+'?'+query));
const [a,b,c]=all('SELECT * FROM optimization_tasks ORDER BY rowid').map(r=>r.id);
const row=id=>one('SELECT * FROM optimization_tasks WHERE id=?',id);
const version=()=>JSON.parse(one('SELECT spec FROM planner_config')?.spec||'{}').version||0;
const post=(action,extra={})=>app.change(new URLSearchParams({action,planVersion:version(),...extra}));
const costStamp=id=>page('focus='+id).match(/costStamp=([a-f0-9]+)/)[1];
const act=(id,action,extra={})=>post(action,{id,version:row(id).version,...extra});
const fee=(id,action,extra={})=>act(id,action,{costStamp:costStamp(id),...extra});
const config=(extra={})=>post('planConfig',{enabled:'yes',daily:'yes',weekly:'yes',tracking:'yes',minutes:120,budget:100,
  currency:'USD',hourly:30,growth:5,mode:'balanced',roi:'yes',...extra});
const on={costs:'yes',timer:'yes',meter:'yes',imports:'yes',pricing:digest(JSON.stringify([env.SEO_AI_BASE_URL,'model'])),
  inputPrice:10,outputPrice:20,cachedPrice:5};
let usage,policy=65;
globalThis.fetch=async (url,{body})=>{
  const payload=JSON.parse(JSON.parse(body).messages[1].content);
  if (!payload.groups) return {ok:true,json:async()=>({usage})};
  const adjustments=payload.groups.map(({group})=>({group,points:6,reason:'同组净收益为正',strategy:'优先验证简化后的输入流程',budgetPct:policy}));
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({adjustments})}}],usage:{cost:.06,currency:'USD'}})};
};
const call=(id,info)=>client({...ctx,costs:app.planner.costs}).send('draft',info||{},id);
const entries=()=>all('SELECT * FROM cost_entries ORDER BY id');
const actual=()=>one('SELECT actual FROM planner_results WHERE task=?',a).actual;
config();
await call(a);
assert.equal(entries().length,0);
config(on);
act(a,'start');
now+=10*60000;
app=create(ctx);
fee(a,'planTimer');
assert.equal(entries()[0].amount,5000000);
now+=30*60000;
fee(a,'planTimer');
now+=10*60000;
act(b,'start');
assert.equal(entries()[1].amount,5000000);
assert.equal(entries().filter(r=>r.stop==null).length,1);
act(b,'archive');
usage={prompt_tokens:10000,completion_tokens:2000,prompt_tokens_details:{cached_tokens:2000}};
await call(a);
const estimate=entries().at(-1);
assert.equal(estimate.amount,130000);
assert.equal(estimate.status,'estimated');
usage={cost:0.0012,currency:'USD'};
await call(a);
await call('',{period:'daily'});
assert.match(page(),/公共 AI 费用/);
usage={cost:2,currency:'EUR'};
await call(a);
const unknown=entries().at(-1);
assert.equal(unknown.amount,null);
const old=costStamp(a);
fee(a,'planExpense',{label:'排版',amount:4});
assert.throws(()=>act(a,'planExpense',{costStamp:old,label:'排版',amount:4}),{status:409});
act(a,'launch');
assert.equal(actual(),null);
fee(a,'planSettle',{entry:estimate.id,bill:.12});
fee(a,'planSettle',{entry:unknown.id,bill:.8788});
assert.equal(actual(),1500);
const receipt={id:'paid-1',currency:'USD',label:'外包校对',amount:25,task:a,cycle:1};
const path=env.DATA_DIR+'/expenses-live.jsonl';
writeFileSync(path,[receipt,receipt,{...receipt,id:'bad',currency:'CNY'},{...receipt,id:'bad-round',cycle:2}].map(v=>JSON.stringify(v)).join('\n'));
assert.match(page(),/跳过 2 条/);
assert.equal(actual(),4000);
app=create(ctx);
assert.equal(actual(),4000);
now=start+30*day;
assert.match(page(),/ROI \+50%/);
act(a,'planActual',{launched:row(a).launched,actual:20});
fee(a,'planExpense',{label:'加急',amount:1});
assert.equal(actual(),2000);
fee(a,'planAutoTotal');
assert.equal(actual(),4100);
const r=row(a),launched=start-60*day;
run("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,result) VALUES(?,?,?,'done',?,?,?,?)",'past',r.scope,r.seed,launched,launched,launched,r.result);
run("INSERT INTO planner_results SELECT scope,'past',?,estimate,observed,actual FROM planner_results WHERE task=?",launched,a);
const strategy={...on,adjust:'yes',adapt:'yes',allocate:'yes',roiProvider:digest(JSON.stringify([env.SEO_AI_BASE_URL+'/chat/completions','model']))};
config(strategy);
page(); await app.planner.roi.idle();
assert.match(page(),/优先验证简化后的输入流程/);
const plan=cycle=>JSON.parse(one('SELECT data FROM planner_periods WHERE cycle=? ORDER BY start DESC',cycle).data);
for (const [cycle,cap] of [['daily',6500],['weekly',32500]]) {
  const p=plan(cycle);
  assert.equal(p.buckets[0].limit,cap);
  assert.ok(p.buckets[0].used<=cap && p.cost<=p.budget);
  assert.equal(p.buckets.reduce((sum,b)=>sum+b.limit,0),p.budget);
}
now+=day; policy=125;
config({...strategy,mode:'traffic'});
page(); await app.planner.roi.idle();
assert.match(page(),/调整失败/);
assert.ok(!plan('daily').buckets);
act(c,'start');
now+=60000;
config({enabled:''});
assert.equal(entries().at(-1).amount,500000);
const count=entries().length;
await call(c);
assert.equal(entries().length,count);
config(strategy);
page();
act(c,'launch');
act(c,'planActual',{launched:row(c).launched,actual:120});
assert.match(page(),/已超出当前预算/);
assert.equal(plan('daily').cost,12000);
assert.equal(plan('daily').jobs.length,1);
assert.equal(plan('weekly').cost,12000);
assert.equal(actual(),4100);
// An interrupted request remains an unresolved bill. Settlement is scoped to that book.
usage=undefined;
await call('',{period:'monthly'});
const shared=entries().at(-1);
assert.equal(shared.status,'unknown');
const stamp=page().match(/sharedBook=\d+ costStamp=([a-f0-9]+)/)[1];
assert.throws(()=>post('planSettle',{costStamp:stamp,sharedBook:shared.book,entry:estimate.id,bill:1}),{status:409});
post('planSettle',{costStamp:stamp,sharedBook:shared.book,entry:shared.id,bill:.09});
assert.equal(entries().at(-1).amount,90000);
assert.equal(actual(),4100);
console.log('通过：工时切换与暂停、AI 费用核对、公共费用隔离、支出去重、手动优先、净收益策略、预算约束和关闭');
