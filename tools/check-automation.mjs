// Exercise the actual exported scheduler, queue, publication and review logic under a controlled UTC clock.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await load('tasks'),createAI=await load('ai-seo'),createAutomation=await load('automation'),publisher=await load('publishing');
const minute=60000,day=1440*minute,start=Date.UTC(2026,4,1);
let now=start,calls=0,nonce=0;
Date.now=()=>now;
globalThis.fetch=async (url,opts)=>{
  calls++;
  assert.equal(url,'https://mock.example/v1/chat/completions');
  const {messages}=JSON.parse(opts.body);
  assert(messages[0].content.includes('plan'));
  const {metrics}=JSON.parse(messages[1].content);
  assert.equal(metrics.traffic.pageViews,500);
  assert.equal(metrics.search.queries[0].q,'json example');
  const content=JSON.stringify({plan:'为 JSON 工具增加嵌套示例，复查使用次数。',title:'Format JSON With Nested Arrays',
    description:'Paste a nested object and check its syntax before downloading the result.',
    steps:['Paste a JSON object.','Click Format.'],faq:[{question:'Can I save it?',answer:'Download it.'},{question:'Can I copy it?',answer:'Yes.'}]});
  return {ok:true,json:async()=>({choices:[{message:{content}}]})};
};
function fixture(extensions={}) {
  now=start;
  const site=JSON.parse(readFileSync('private/catalog.json'));
  const db=new DatabaseSync(':memory:');
  const run=(s,...v)=>db.prepare(s).run(...v),one=(s,...v)=>db.prepare(s).get(...v),all=(s,...v)=>db.prepare(s).all(...v);
  const json=site.insightTools.find(t=>t.id==='json');
  const seed={kind:'tool',tool:'json',path:json.path,goal:'改善操作流程',keyword:'json example',landing:site.base+json.path};
  const stats={uses:100,views:500,clicks:40,visits:500,retained:50,failed:false};
  const events=[];
  const ctx={site,db,run,one,all,createAI,createAutomation,createReports:()=>({start(){},notify:k=>events.push(k)}),base:new URL(site.base),live:true,store:'/Tools/_store/',
    env:{SEO_AI_API_KEY:'local-key',SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_MODEL:'mock'},
    token:()=>String(++nonce).padStart(64,'0'),digest:s=>Buffer.from(s).toString('hex'),when:String,
    fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},esc:String,
    form:(_u,_p,s)=>s,hiddenInput:()=>'',button:String,
    sync:{state:()=>({last:{success:now,message:stats.failed?'获取失败':'同步成功'}})},
    insights:{candidates:()=>[seed]},
    analytics:{sources:new Map([['ga4',{}],['gsc',{}]]),
      taskConversions:()=>new Map([['json',{visits:stats.visits,retained:stats.retained}]]),
      snapshot:k=>{
        const end=Math.floor(now/day)*day-(k==='gsc'?3:1)*day;
        const data=k==='ga4'?{traffic:[100,200,700],pages:[['/Tools/'+json.path,stats.views]],uses:[['json',stats.uses]]}:
          {queries:[],landings:[[seed.keyword,stats.clicks,500,stats.clicks/500,9,seed.landing]]};
        return {start:end-27*day,end,scope:k,data:JSON.stringify(data)};
      }}
  };
  Object.assign(ctx,extensions);
  let app;
  function restart() { ctx.publishing=publisher(ctx);app=create(ctx); }
  restart();
  const row=()=>one('SELECT * FROM optimization_tasks');
  const post=(action,data={})=>app.change(new URLSearchParams({action,...data}));
  const tick=()=>app.automation.tick();
  const config=(extra={})=>post('autoConfig',{time:'01:00',limit:1,min:200,drop:30,metric:'use',review:'yes',schedule:'yes',rollback:'yes',
    revision:JSON.parse(one('SELECT spec FROM auto_config')?.spec||'{}').revision||0,...extra});
  const draft=()=>post('seoGenerate',{id:row().id,version:row().version}).query.slice(8);
  const vers=()=>all('SELECT * FROM seo_versions');
  const schedule=(id,minutes=90)=>post('autoSchedule',{draft:id,publishAt:new Date(now+minutes*minute).toISOString().slice(0,16),confirm:'yes'});
  return {events,one,all,run,post,tick,row,config,stats,vers,schedule,draft,restart};
}
// A previously approved post must still observe the spending limit when due.
{
  const guarded=fixture({createPlanner:await load('planner'),createCosts:await load('costs'),
    createROI:await load('roi'),createLimits:await load('limits'),sales:()=>[],summary:()=>new Map()});
  guarded.config();
  guarded.schedule(guarded.draft());
  guarded.post('planConfig',{planVersion:0,enabled:'yes',tracking:'yes',roi:'yes',costs:'yes',limits:'yes',
    stopLoss:'yes',budget:100,weekCap:500,monthCap:0,warnAt:80,aiReserve:1,roiFloor:0,minCases:3,
    currency:'USD',minutes:120,hourly:30,growth:5,mode:'balanced'});
  now+=90*minute;
  guarded.tick();
  assert.equal(guarded.one('SELECT state FROM auto_posts').state,'failed');
  assert.match(guarded.one('SELECT message FROM auto_posts').message,/自动止损/);
  assert.equal(guarded.vers().length,0);
  assert.equal(guarded.row().state,'todo');
}
const t=fixture();
const wait=()=>new Promise(r=>setTimeout(r,30));
t.tick();
assert.equal(calls,0);
assert.equal(t.one('SELECT * FROM auto_config'),undefined);
assert.throws(()=>t.config({analysis:'no',drafts:'yes'}),{status:400});
t.config({analysis:'yes',drafts:'yes'});
now+=60*minute;
t.tick(); t.tick();
await wait();
assert.equal(calls,1);
assert.match(t.one('SELECT plan FROM auto_plans').plan,/嵌套示例/);
const job=t.one('SELECT * FROM seo_ai_jobs');
assert.equal(job.state,'review');
assert.equal(t.vers().length,0);
const aiSchedule=()=>t.post('autoSchedule',{batch:job.batch,publish:job.draft,publishAt:'2026-05-01T03:00',confirm:'yes'});
assert.throws(aiSchedule,{status:409});
t.post('aiApprove',{draft:job.draft});
aiSchedule();
assert.throws(aiSchedule,{status:409});
t.restart();
assert.equal(t.vers().length,0);
now+=120*minute;
t.tick();t.tick();
assert.equal(t.vers().length,1);
assert.equal(t.row().state,'watch');
assert.equal(t.one('SELECT state FROM auto_posts').state,'published');
assert.equal(t.one('SELECT state FROM seo_ai_jobs').state,'published');
now+=28*day;
t.stats.uses=40;
t.tick();
assert.equal(t.row().state,'watch');
now+=3*day;
t.tick();t.tick();
assert.equal(t.vers().length,2);
assert.equal(t.vers()[1].restored,t.vers()[0].seq);
assert.equal(t.vers()[1].content,t.vers()[0].previous);
assert.match(t.one('SELECT message FROM auto_reviews').message,/自动回滚/);
assert.equal(t.row().state,'archived');
assert.deepEqual(t.events,['draft','published','rollback']);
assert.equal(calls,1);
for (const mode of ['cancel','late','disable','edit']) {
  const f=fixture();
  f.config();
  const id=f.draft();
  f.schedule(id);
  if (mode==='cancel') f.post('autoCancel',{post:f.one('SELECT id FROM auto_posts').id});
  if (mode==='disable') f.config({schedule:'no'});
  if (mode==='edit') f.post('seoEdit',{draft:id,title:'Edited',desc:'Updated',guide:'Step'});
  now+=minute*(mode==='late'?121:90);
  f.tick();
  assert.equal(f.vers().length,0);
  assert.notEqual(f.one('SELECT state FROM auto_posts').state,'pending');
  assert.deepEqual(f.events,['late','edit'].includes(mode)?['failure']:[],mode);
}
for (const mode of ['improved','small','competing','failed','policy','off','ctr','income','newer']) {
  const f=fixture();
  f.config({metric:['ctr','income'].includes(mode)?mode:'use',rollback:mode==='off'?'no':'yes'});
  f.post('seoPublish',{draft:f.draft(),confirm:'yes'});
  now+=31*day;
  f.stats.uses=mode==='improved'?120:40;
  if (mode==='small') Object.assign(f.stats,{views:75,uses:2});
  if (mode==='competing') f.stats.clicks=60;
  if (mode==='failed') f.stats.failed=true;
  if (mode==='ctr') f.stats.clicks=10;
  if (mode==='income') f.stats.retained=5;
  if (mode==='policy') {f.config({drop:35});now+=day;}
  if (mode==='newer') f.run("INSERT INTO seo_versions(page,created,previous,content) SELECT page,created+1,previous,content FROM seo_versions");
  f.tick();
  const rolled=['ctr','income'].includes(mode);
  assert.equal(f.row().state,rolled?'archived':'done',mode);
  assert.equal(f.vers().length,rolled || mode==='newer'?2:1,mode);
  assert.equal(f.all('SELECT * FROM auto_reviews').length,1);
}
console.log('通过：默认关闭、AI 任务与草稿、审核后预约、重启去重、撤销与超时、跨月复盘、三类指标回滚及样本和版本保护');
