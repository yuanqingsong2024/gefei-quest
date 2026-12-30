// Exercise the exported modules with controlled history, clock and provider.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await load('tasks'),createPlanner=await load('planner'),createROI=await load('roi');
const day=86400000,start=Date.UTC(2026,11,7);
let offset=0;
Date.now=()=>start+(offset+0.5)*day;
const db=new DatabaseSync(':memory:');
const one=(sql,...v)=>db.prepare(sql).get(...v),all=(sql,...v)=>db.prepare(sql).all(...v),run=(sql,...v)=>db.prepare(sql).run(...v);
const site={base:'https://example.org/tools/',admin:{ga4Sync:true,conversion:true,planner:true,roi:true},
  insightTools:[{id:'json',path:'json/',label:'JSON',offers:[]}]};
const seeds=[
  {kind:'tool',goal:'改善操作流程',tool:'json',path:'json/',label:'JSON'},
  {kind:'query',goal:'改善点击',keyword:'private query',tool:null,path:null}
].map(s=>({...s,reason:'reason',action:'action'}));
const ctx={site,db,one,run,all,base:new URL(site.base),live:true,store:'/tools/_store/',createPlanner,createROI,
  env:{SEO_AI_API_KEY:'private-key',SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'model'},
  esc:String,form:(_user,_url,html)=>html,hiddenInput:()=>'',button:String,when:String,
  digest:s=>createHash('sha256').update(s).digest('hex'),
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
  insights:{candidates:()=>seeds},analytics:{sources:new Map(),taskConversions:()=>new Map([['json',{visits:10,amounts:{USD:5000}}]])}};
let calls=[],points=8,wait;
globalThis.fetch=async (url,{body})=>{
  const payload=JSON.parse(JSON.parse(body).messages[1].content);
  calls.push(payload);
  if (wait) await wait;
  const adjustments=payload.groups.map(({group})=>({group,points,reason:'流量与回报中位数均为正'}));
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({adjustments})}}]})};
};
let app=create(ctx);
const page=(query='plan=1')=>app.page({},new URL(site.base+'?'+query));
const review=()=>page('plan=1&returns=1');
const configVersion=()=>JSON.parse(one('SELECT spec FROM planner_config')?.spec||'{}').version||0;
const post=(action,extra={})=>app.change(new URLSearchParams({action,planVersion:configVersion(),...extra}));
const config=(extra={})=>post('planConfig',{enabled:'yes',daily:'yes',weekly:'yes',tracking:'yes',minutes:60,budget:30,
  currency:'USD',hourly:30,growth:5,mode:'balanced',...extra});
const [tool,search]=all('SELECT * FROM optimization_tasks ORDER BY rowid');
function sample(id,ago,actual,after=11000,currency='USD') {
  const launched=start-ago*day,estimate={currency,type:'tool',key:'views',volume:100,base:5000,score:43};
  const result={ga4:{views:160},conversion:{amounts:{[currency]:after}}};
  run(`INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,result,note)
    VALUES(?,?,?,'done',?,?,?,?,?)`,id,tool.scope,tool.seed,launched,launched,launched,JSON.stringify(result),'secret');
  run('INSERT INTO planner_results VALUES(?,?,?,?,NULL,?)',tool.scope,id,launched,JSON.stringify(estimate),actual);
}
const plan=k=>JSON.parse(one('SELECT data FROM planner_periods WHERE cycle=? ORDER BY start DESC',k).data);
const first=()=>app.planner.list('active',10,0)[0].id;
const consent={roi:'yes',adjust:'yes',adapt:'yes',roiProvider:ctx.digest(JSON.stringify(['https://mock.example/v1/chat/completions','model']))};
assert.match(page(),/当前已关闭/);
config();
for (const {id,version} of [tool,search])
  post('planEstimate',{id,version,estimateVersion:0,traffic:id===tool.id?14:20,income:50,difficulty:3,effort:60,extra:0});
sample('old',120,4000);
sample('outlier',180,300,100,'EUR');
sample('zero',240,0);
sample('missing',300,null);
sample('overlap-a',360,2000,1000);
sample('overlap-b',365,1000,9000);
sample('new',2,500);
assert.doesNotMatch(review(),/投入产出明细/);
assert.equal(plan('daily').jobs[0].id,search.id);
assert.throws(()=>config({...consent,roiProvider:'wrong'}),{status:409});
config(consent);
for (const label of ['ROI +50%','1.50 倍','ROI -300%','成本为零','请登记实际成本','观察期重叠','不在当前币种','等待 28 天','同类样本不足'])
  assert.ok(review().includes(label),label);
assert.equal(calls.length,0);
config({roi:'yes'});
sample('older',60,4000);
assert.match(page(),/仅本地复盘/);
assert.equal(calls.length,0);
config({...consent,adapt:''});
page(); page();
await app.planner.roi.idle();
assert.equal(calls.length,1);
assert.deepEqual(calls[0],{currency:'USD',mode:'balanced',groups:[{group:'usage/views/tool',count:2,flow:'工具页浏览',income:'关联首单净收款',
  trafficDelta:60,trafficPer100:150,actualCost:40,incomeDelta:60,roiPct:50,profitable:2}]});
assert.match(page(),/AI \+8 分/);
assert.equal(first(),tool.id);
post('planRebuild');
assert.equal(plan('daily').jobs[0].id,search.id);
config(consent);
page();
for (const cycle of ['daily','weekly']) {
  const p=plan(cycle);
  assert.equal(p.jobs[0].id,tool.id);
  assert.ok(p.used<=p.minutes && p.cost<=p.budget);
}
app=create(ctx);
assert.match(page(),/AI \+8 分/);
assert.equal(calls.length,1);
config({roi:'yes'});
page();
assert.equal(first(),search.id);
assert.equal(plan('daily').jobs[0].id,search.id);
config(consent);
page();
run("UPDATE planner_results SET actual=5000 WHERE task='old'");
assert.match(page(),/下个 UTC 日/);
assert.equal(first(),search.id);
assert.equal(calls.length,1);
offset++; points=11;
page(); await app.planner.roi.idle();
assert.match(page(),/调整失败/);
assert.equal(first(),search.id);
assert.equal(calls.length,2);
offset++; points=8;
let release;
wait=new Promise(resolve=>{release=resolve;});
page(); config({roi:'yes'}); release();
await app.planner.roi.idle();
assert.equal(one('SELECT state FROM roi_decisions ORDER BY day DESC').state,'discarded');
assert.equal(first(),search.id);
post('start',{id:search.id,version:search.version});
offset++;
page();
config(consent);
page(); await app.planner.roi.idle();
assert.match(page(),/AI \+8 分/);
assert.equal(plan('daily').jobs[0].id,search.id);
assert.equal(plan('weekly').jobs.filter(j=>j.id===search.id).length,1);
ctx.env.SEO_AI_MODEL='changed';
app=create(ctx);
assert.match(page(),/重新授权/);
assert.equal(calls.length,4);
// Traffic-only history can guide traffic work, without assigning a financial return.
ctx.env.SEO_AI_MODEL='model';
offset++;
points=-6;
for (const ago of [90,150]) {
  const launched=start-ago*day,id='query-'+ago;
  run(`INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,result)
    VALUES(?,?,?,'done',?,?,?,?)`,id,tool.scope,search.seed,launched,launched,launched,JSON.stringify({gsc:{clicks:10}}));
  run('INSERT INTO planner_results VALUES(?,?,?,?,NULL,?)',tool.scope,id,launched,
    JSON.stringify({currency:'USD',type:null,key:'clicks',volume:15,base:null,score:35}),1000);
}
run("UPDATE optimization_tasks SET state='todo' WHERE id=?",search.id);
app=create(ctx);
await app.planner.roi.idle();
assert.match(page(),/AI -6 分/);
assert.equal(calls.length,5);
const flow=calls.at(-1).groups.find(g=>g.group==='search/clicks/none');
assert.equal(flow.trafficDelta,-5);
assert.equal(flow.trafficPer100,-50);
assert.ok(!('roiPct' in flow) && !('incomeDelta' in flow));
assert.ok(!JSON.stringify(calls).includes('private query'));
console.log('通过：实际 ROI、重叠排除、聚合授权、AI 调分与日周排期、预算、重启、撤销和异常回退');
