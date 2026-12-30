// Test the exported modules without external services or real credentials.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await load('reports'),createReportAI=await load('report-ai');
const day=86400000,clock=Date.UTC(2024,2,6,10);
Date.now=()=>clock;
const digest=s=>createHash('sha256').update(s).digest('hex');
const env={SEO_AI_MODEL:'sample',SEO_AI_BASE_URL:'https://mock.example/v1',SEO_AI_API_KEY:'local-private-test'};
let mode='normal',beforeReply;
const calls=[];
globalThis.fetch=async(url,opts)=>{
  assert.equal(url,'https://mock.example/v1/chat/completions');
  assert.equal(opts.headers.Authorization,'Bearer '+env.SEO_AI_API_KEY);
  assert.doesNotMatch(opts.body,/private search|example\.org|Operator Note|local-private-test|Tool Label/);
  const input=JSON.parse(JSON.parse(opts.body).messages[1].content);
  calls.push(input);
  if (beforeReply) beforeReply();
  if (mode==='outage') return {ok:false};
  const findings=input.metrics.filter(r=>r.tool || r.query || r.metric==='订单净收款' && r.currency==='USD')
    .map(r=>({id:r.id,hypothesis:'可能需要改进引导',verify:'检查使用路径',title:'检查转化入口',action:'增加示例后核对数据'}));
  if (mode==='invalid') findings.at(-1).id=9999;
  if (mode==='unsafe') findings.at(-1).title='<b>link</b>';
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({findings})}}]})};
};
function fixture(live=true) {
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE optimization_tasks(id TEXT PRIMARY KEY,scope TEXT,seed TEXT,state TEXT,created INTEGER,updated INTEGER,launched INTEGER,note TEXT)`);
  const run=(s,...v)=>db.prepare(s).run(...v),one=(s,...v)=>db.prepare(s).get(...v),all=(s,...v)=>db.prepare(s).all(...v);
  const present=start=>mode==='flat' || [Date.UTC(2024,2,3),Date.UTC(2024,1,26),Date.UTC(2024,1,1)].includes(start);
  const ctx={db,run,one,all,env:{...env},scope:'site',home:'/admin/tasks',live,digest,createReportAI,
    site:{admin:{ga4Sync:true,gscSync:true,revenue:true,income:true},insightTools:[{id:'json',label:'Tool Label',path:'json/'}]},
    fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
    sync:{period:async(k,a)=>{
      if (mode==='missing') throw new Error('missing report');
      const current=present(a);
      if (k==='ga4') return {traffic:[40,current?120:100,120],uses:[['json',current?25:50]]};
      return {totals:['',30,400,0.075,5],queries:[['private search',20,50,0.4,current?3:6],
        ['foo@example.org',4,15,0.1,5],['small',1,3,0.3,7]]};
    }},
    sales:a=>[{currency:"USD",payments:present(a)?3:2,excluded:present(a)?250:50}],summary:(_,a)=>mode==='missing'?new Map():new Map([
      ['USD',{orders:present(a)?1500:1000,ad:100,affiliate:0}],['EUR',{orders:1000,ad:100,affiliate:100}]])};
  let app=create(ctx);
  const config=(extra={})=>app.change(new URLSearchParams({action:'reportConfig',
    revision:JSON.parse(one('SELECT spec FROM ops_config')?.spec||'{}').revision||0,time:'09:00',drop:30,minimum:100,sessions:100,
    provider:digest(JSON.stringify(['https://mock.example/v1/chat/completions','sample'])),...extra}));
  const data=k=>JSON.parse(one('SELECT data FROM ops_reports WHERE kind=?',k)?.data||'{}');
  return {config,data,ctx,run,tasks:()=>all('SELECT * FROM optimization_tasks'),tick:()=>app.tick(),restart:()=>{app=create(ctx);}};
}
const on={daily:'yes',analyze_daily:'yes',makeTasks:'yes'};
const f=fixture();
await f.tick();
assert.equal(calls.length,0);
assert.throws(()=>f.config({makeTasks:'yes'}),{status:400});
assert.throws(()=>f.config({...on,daily:'no'}),{status:400});
assert.throws(()=>fixture(false).config(on),{status:409});
f.config({...on,weekly:'yes',analyze_weekly:'yes',monthly:'yes',analyze_monthly:'yes'});
await Promise.all([f.tick(),f.tick()]);
assert.equal(calls.length,3);
assert.deepEqual(calls.map(c=>c.dates),[
  ['2024-03-02','2024-03-02','2024-03-03','2024-03-03'],
  ['2024-02-19','2024-02-25','2024-02-26','2024-03-03'],
  ['2024-01-01','2024-01-31','2024-02-01','2024-02-29']]);
assert.deepEqual(calls[2].metrics[0].daily,[3.23,4.14]);
for (const call of calls) {
  assert.equal(call.metrics.filter(m=>m.query).length,1);
  assert.equal(call.metrics.find(m=>m.query).delta,3);
  assert.equal(call.metrics.find(m=>m.tool).delta,-25);
  assert.equal(call.metrics.find(m=>m.metric==='退款与争议扣减').delta,2);
  assert.equal(call.metrics.find(m=>m.metric==='收款笔数').delta,1);
  assert.equal(call.metrics.find(m=>m.metric==='订单净收款' && m.currency==='USD').delta,5);
  assert.equal(call.metrics.find(m=>m.metric==='订单净收款' && m.currency==='EUR').delta,0);
  assert(f.data(call.period).analysis.findings.every(item=>item.task));
}
assert.equal(f.tasks().length,3);
assert(f.tasks().every(r=>r.state==='todo'));
assert(f.tasks().some(r=>JSON.parse(r.seed).keyword==='private search'));
f.run("UPDATE optimization_tasks SET state='doing',note='Operator Note'");
f.restart();
await f.tick();
assert.equal(calls.length,3);
assert(f.tasks().every(r=>r.state==='doing' && r.note==='Operator Note'));
const independent=fixture();
independent.config({...on,makeTasks:'no',weekly:'yes'});
await independent.tick();
assert.equal(independent.tasks().length,0);
assert(independent.data('daily').analysis.findings.length);
assert(!independent.data('weekly').analysis);
const cancelled=fixture();
beforeReply=()=>cancelled.config();
cancelled.config(on);
await cancelled.tick();
assert(!cancelled.data('daily').analysis && !cancelled.tasks().length);
beforeReply=null;
const changed=fixture();
changed.config(on);
changed.ctx.env.SEO_AI_MODEL='changed';
changed.restart();
const count=calls.length;
for (mode of ['missing','flat']) {
  const empty=fixture();
  empty.config(on);
  await empty.tick();
  assert.equal(empty.tasks().length,0);
}
mode='normal';
await changed.tick();
assert.equal(calls.length,count);
for (mode of ['invalid','outage','unsafe']) {
  const test=fixture();
  test.config(on);
  await test.tick();
  assert(test.data('daily').analysis.error);
  assert(test.data('daily').cards.length);
  assert.equal(test.tasks().length,0);
}
console.log('通过：日报、周报与闰月 AI 环比、关键词代号、分币种、撤销授权、故障保留、跨周期待办去重');
