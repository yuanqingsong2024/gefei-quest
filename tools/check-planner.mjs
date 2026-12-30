// The actual exported task center and planner, with a controlled clock and aggregate data.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await load('tasks'),createPlanner=await load('planner');
const day=86400000,start=Date.UTC(2026,11,31);
let offset=0,unavailable=false;
Date.now=()=>start+(offset+0.5)*day;
const db=new DatabaseSync(':memory:');
const one=(sql,...v)=>db.prepare(sql).get(...v),all=(sql,...v)=>db.prepare(sql).all(...v),run=(sql,...v)=>db.prepare(sql).run(...v);
const site={base:'https://example.org/tools/',admin:{ga4Sync:true,gscSync:true,revenue:true,conversion:true,planner:true},
  insightTools:[{id:'json',path:'json/',label:'JSON',offers:[]}]};
const seeds=[
  {kind:'tool',goal:'改善操作流程',tool:'json',path:'json/',label:'JSON'},
  {kind:'query',goal:'改善点击',keyword:'format json',tool:null,path:null},
  {kind:'site',goal:'检查收款',label:'全站',tool:null,signal:{currency:'USD'},report:{kind:'daily',start:start-day}}
].map(s=>({...s,reason:'reason',action:'action'}));
const ctx={site,db,one,run,all,base:new URL(site.base),live:true,store:'/tools/_store/',createPlanner,
  esc:String,form:(_user,_url,html)=>html,hiddenInput:()=>'',button:String,when:String,
  digest:s=>createHash('sha256').update(s).digest('hex'),
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
  insights:{candidates:()=>seeds},
  sales:(a,b)=>{
    if (unavailable) throw new Error('unavailable');
    assert.equal(b-a,28*day);
    const fresh=a===start+day;
    return [{currency:'USD',gross:fresh?18100:10100,excluded:100},{currency:'EUR',gross:900000,excluded:0}];
  },
  sync:{state:()=>({last:{success:Date.now(),message:'同步成功'}})},
  analytics:{sources:new Map([['ga4',{}],['gsc',{}]]),
    taskConversions:()=>new Map([['json',{visits:100,retained:6,amounts:{USD:offset>=29?6500:5000}}]]),
    snapshot:k=>{
      const end=start+(offset-(k==='ga4'?1:3))*day;
      const data=k==='ga4'?{traffic:[60,offset>=29?250:200,400],pages:[['/tools/json/',offset>=29?125:100]],uses:[['json',32]]}:
        {queries:[['format json',offset>=31?31:10,1000,0.01,7]],landings:[],totals:['',30,1400,0.02,5]};
      return {scope:k,start:end-27*day,end,data:JSON.stringify(data)};
    }}};
let app=create(ctx);
const page=(query='plan=1')=>app.page({},new URL(site.base+'?'+query));
const row=i=>all('SELECT * FROM optimization_tasks ORDER BY rowid')[i];
const configVersion=()=>JSON.parse(one('SELECT spec FROM planner_config')?.spec||'{}').version||0;
const post=(action,extra={})=>app.change(new URLSearchParams({action,planVersion:configVersion(),...extra}));
const config=(extra={})=>post('planConfig',{enabled:'yes',daily:'yes',weekly:'yes',tracking:'yes',minutes:120,budget:70,
  currency:'USD',hourly:30,growth:5,mode:'balanced',...extra});
const edit=(i,extra={})=>post('planEstimate',{id:row(i).id,version:row(i).version,
  estimateVersion:one('SELECT revision FROM planner_inputs WHERE task=?',row(i).id)?.revision||0,
  traffic:20,income:50,difficulty:3,effort:60,extra:0,...extra});
const act=(i,action)=>post(action,{id:row(i).id,version:row(i).version});
const plan=k=>JSON.parse(one('SELECT data FROM planner_periods WHERE cycle=? ORDER BY start DESC',k).data);
const order=()=>app.planner.list('active',10,0).map(x=>x.id);
assert.match(page(),/当前已关闭/);
assert.equal(all('SELECT * FROM planner_periods').length,0);
assert.throws(()=>config({currency:'xxx1'}),{status:400});
config();
const html=page();
assert.match(html,/搜索点击 \+20/);
assert.match(html,/工具页浏览 \+5/);
assert.match(html,/收入 \+USD 2.50/);
assert.match(html,/收入 \+USD 5.00/);
const firstDay=plan('daily'),firstWeek=plan('weekly');
assert.equal(firstWeek.jobs.length,3);
assert(firstDay.jobs.every(r=>firstWeek.jobs.some(x=>x.id===r.id)));
assert(firstDay.cost<=7000 && firstDay.used<=120);
app=create(ctx);
assert.deepEqual(plan('daily'),firstDay);
assert.throws(()=>edit(0,{difficulty:7}),{status:400});
edit(0,{traffic:100,income:1});
edit(1,{traffic:2,income:200});
edit(2,{traffic:0,income:0});
config({mode:'traffic'});
page();
assert.equal(order()[0],row(0).id);
config({mode:'income'});
page();
assert.equal(order()[0],row(1).id);
edit(0,{difficulty:1});edit(1,{difficulty:5});page();
assert.equal(order()[0],row(0).id);
edit(1,{difficulty:1});edit(0,{difficulty:1,extra:100});page();
assert.equal(order()[0],row(1).id);
post('planRebuild');
assert(!plan('daily').jobs.some(r=>r.id===row(0).id));
assert(!plan('weekly').jobs.some(r=>r.id===row(0).id));
assert.deepEqual(plan('daily').jobs.map(x=>x.id),[row(1).id,row(2).id]);
assert.equal(plan('daily').cost,6000);
act(0,'start');act(0,'launch');
act(1,'start');act(1,'launch');
post('planRebuild');
assert.equal(plan('daily').cost,6000);
act(2,'start');
unavailable=true;
assert.throws(()=>act(2,'launch'),/unavailable/);
assert.equal(row(2).state,'doing');
unavailable=false;
act(2,'launch');
assert.throws(()=>edit(0),{status:400});
assert.equal(all('SELECT * FROM planner_results').length,3);
const estimate=one('SELECT estimate FROM planner_results WHERE task=?',row(2).id).estimate;
post('planActual',{id:row(2).id,version:row(2).version,launched:row(2).launched,actual:'22.50'});
config({currency:'EUR',growth:50});
offset=1;
page();
assert.equal(all('SELECT * FROM planner_periods').length,3);
offset=4;
page();
assert.equal(all('SELECT * FROM planner_periods').length,5);
assert.equal(one("SELECT max(start) at FROM planner_periods WHERE cycle='weekly'").at,Date.UTC(2027,0,4));
offset=28;
assert.doesNotMatch(page(),/实际 \+USD 80.00/);
offset=29;
const after=page();
assert.match(after,/实际 \+USD 80.00/);
assert.match(after,/实际 \+USD 15.00/);
assert.match(after,/实际成本 USD 22.50/);
assert.match(after,/实际 \+25/);
assert.doesNotMatch(after,/实际 \+21\b/);
offset=31;
assert.match(page(),/实际 \+21\b/);
assert.equal(one('SELECT estimate FROM planner_results WHERE task=?',row(2).id).estimate,estimate);
config({enabled:'no'});
const previous=all('SELECT * FROM planner_periods');
offset=50;
app=create(ctx);
assert.match(page(),/当前已关闭/);
assert.deepEqual(all('SELECT * FROM planner_periods'),previous);
assert.equal(row(2).state,'watch');
console.log('通过：四因素优先级、计划预算与跨年重启、分币种、28 天预估锁定与实际效果、暂停保留');
