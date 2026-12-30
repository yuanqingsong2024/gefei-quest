// Simulate the 28-day windows against the generated modules and a private in-memory database.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
const exported=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await exported('tasks');
const db=new DatabaseSync(':memory:');
const run=(s,...v)=>db.prepare(s).run(...v);
const one=(s,...v)=>db.prepare(s).get(...v);
const all=(s,...v)=>db.prepare(s).all(...v);
const day=86400000,launch=Date.UTC(2026,4,1);
let offset=0;
Date.now=()=>launch+(offset+0.5)*day;
const site={base:'https://example.org/tools/',admin:{tasks:true,insights:true,conversion:true,ga4Sync:true,gscSync:true},
  insightTools:[{id:'json',label:'JSON',title:'JSON',path:'json/',offers:[]}]};
const ctx={site,base:new URL(site.base),store:'/tools/_store/',live:true,env:{GA4_PROPERTY_ID:'123'},
  db,run,one,all,digest:s=>Buffer.from(s).toString('hex'),esc:String,when:t=>new Date(t).toISOString().slice(0,10),
  form:(_user,_url,html)=>html,hiddenInput:()=>'',button:label=>label,
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
  sync:{state:()=>({last:{success:Date.now(),message:'同步成功'}})}};
db.exec(`CREATE TABLE orders(id TEXT,version TEXT,paid INTEGER,created INTEGER);
  CREATE TABLE products(version TEXT,spec TEXT);
  CREATE TABLE receipts(id TEXT,provider TEXT,payment TEXT);
  CREATE TABLE refund_entries(provider TEXT,payment TEXT,minor INTEGER,state TEXT);
  CREATE TABLE revoked(provider TEXT,payment TEXT);
  INSERT INTO products VALUES ('v','{"currency":"USD","minor":500}');`);
const analytics=ctx.analytics=(await exported('analytics'))(ctx);
ctx.insights=(await exported('insights'))(ctx);
function visits(start,paid) {
  for (let i=0;i<100;i++) {
    const id=start+'-'+i, at=start+i;
    run('INSERT INTO visits VALUES(?,?,?)',id,at,at);
    run('INSERT INTO visit_tools VALUES(?,?,?)',id,'json',at);
    if (i>=paid) continue;
    run("INSERT INTO orders VALUES(?,'v',?,?)",id,at+10,at+1);
    run("INSERT INTO receipts VALUES(?,'stripe',?)",id,id);
    run('INSERT INTO visit_orders VALUES(?,?)',id,id);
  }
}
visits(launch-28*day,5);
run("INSERT INTO refund_entries VALUES('stripe',?,500,'complete')",(launch-28*day)+'-1');
visits(launch,90); // Entire rollout day must be excluded.
visits(launch+day,6);
function reports(rank,sessions,uses) {
  const q=['json example',2,100,0.02,rank];
  for (const [key,{lag,signature}] of analytics.sources) {
    const end=launch+(offset-lag)*day;
    const data=key==='ga4'?{traffic:[40,sessions,300],pages:[['/tools/json/',200]],uses:uses==null?[]:[['json',uses]]}:
      {queries:[q],landings:[[...q,site.base+'json/']]};
    run('INSERT OR REPLACE INTO google_reports VALUES(?,?,?,?,?)',key,signature,end-27*day,end,JSON.stringify(data));
  }
}
reports(8.6,100,24);
assert.deepEqual(analytics.taskConversions(launch-28*day,launch,true).get('json').amounts,{USD:2000});
assert.equal(analytics.taskConversions(launch-28*day,launch).get('json').amounts,undefined);
let tasks=create(ctx);
const page=(state='active')=>tasks.page({},new URL(site.base+'?state='+state));
const first=()=>one('SELECT * FROM optimization_tasks ORDER BY rowid LIMIT 1');
const act=action=>tasks.change(new URLSearchParams({id:first().id,version:first().version,action}));
assert.equal(all('SELECT * FROM optimization_tasks').length,2);
assert.equal(JSON.parse(first().seed).goal,'改善操作流程');
assert.match(JSON.parse(first().seed).action,/检查手机端报错/);
act('archive');
tasks=create(ctx);
assert.equal(first().state,'archived');
assert.equal(all('SELECT * FROM optimization_tasks').length,2);
act('restore');
act('start');
act('launch');
const baseline=first().baseline;
assert.equal(JSON.parse(baseline).conversion.rate,0.04);
assert.equal(JSON.parse(baseline).gsc.rank,8.6);
offset=28;
reports(6,110,35);
page();
assert.equal(first().result,'{}');
assert.throws(()=>act('finish'),{status:400});
offset=29;
const ga=analytics.sources.get('ga4');
const initial=ga.signature;
ga.signature='another-property';
reports(5.3,120,40);
page();
assert.deepEqual(Object.keys(JSON.parse(first().result)),['conversion']);
ga.signature=initial;
reports(5.3,120,40);
assert.match(page(),/100 → 120/);
assert.equal(JSON.parse(first().result).gsc,undefined);
offset=31;
reports(4.1,900,80);
tasks=create(ctx);
const html=page('watch');
for (const expected of ['8.6 → 4.1','提升 4.5 位','100 → 120','24 → 40','4.00% → 6.00%','提升 2 个百分点','完成复盘'])
  assert(html.includes(expected),expected);
act('finish');
offset=60;
reports(10,1500,null);
assert.match(page('done'),/8.6 → 4.1/);
assert.equal(first().baseline,baseline);
assert.equal(first().state,'done');
assert.equal(all('SELECT * FROM optimization_tasks WHERE id=?',first().id).length,1);
console.log('通过：任务去重与恢复、跨月基线、跳过上线日、数据源隔离、排名方向、退款后收入转化百分点和复盘锁定');
