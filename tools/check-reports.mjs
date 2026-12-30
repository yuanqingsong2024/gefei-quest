// Run against the generated private module, with a deterministic clock and no outbound requests.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const create=(await import(pathToFileURL(process.cwd()+'/reports.mjs'))).default;
const day=86400000,minute=60000,today=Date.UTC(2024,2,6);
let now=today+8*60*minute,missing=false,small=false,failMail=true;
Date.now=()=>now;
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE optimization_tasks(scope TEXT,created INTEGER,launched INTEGER)');
const run=(s,...a)=>db.prepare(s).run(...a),one=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a);
const requests=[],sent=[];
const env={RESEND_API_KEY:'fake',MAIL_FROM:'from@example.org',MAIL_TEST_TO:'sandbox@example.org',OPS_EMAIL:'admin@example.org'};
const ctx={env,db,one,all,run,scope:'sandbox',base:new URL('https://sample.example.org/Tools/'),
  store:'/Tools/_store/',home:'/Tools/_store/admin/tasks',live:false,digest:s=>createHash('sha256').update(s).digest('hex'),
  address:v=>!!v,when:t=>new Date(t).toISOString().slice(0,16),
  fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
  site:{admin:{growth:true,limits:true,ga4Sync:true,gscSync:true,seoAI:true,publishing:true,automation:true,revenue:true,conversion:true},insightTools:[{id:'json',label:'JSON'}]},
  analytics:{taskConversions:()=>new Map([[null,{visits:10,retained:2}]])},
  sync:{period:async(k,a,b)=>{
    requests.push([k,a,b]);
    if (k==='gsc') return {totals:['',2,10,0.2,5],queries:[['private search',2]]};
    if (missing==='error') throw new Error('unreachable');
    return {emptyTraffic:missing,traffic:[10,a===Math.floor(now/day)*day-8*day?(small?90:200):(small?1:140),500],uses:[['json',24]]};
  }},
  sales:(a,b)=>[{currency:'USD',gross:a===today-8*day?20000:11000,excluded:2000},
    {currency:'EUR',gross:9000,excluded:0}],
  api:async(url,headers,body)=>{
    sent.push([url,headers['Idempotency-Key'],JSON.parse(body)]);
    if (failMail) throw new Error('timeout');
    return {id:'sent'};
  }};
let app=create(ctx);
const settings=(options={})=>app.change(new URLSearchParams({revision:JSON.parse(one('SELECT spec FROM ops_config WHERE scope=?',ctx.scope)?.spec||'{}').revision||0,
  action:'reportConfig',time:'09:00',sessions:100,minimum:100,drop:30,...options}));
const inbox=()=>all('SELECT * FROM ops_outbox WHERE scope=? ORDER BY rowid',ctx.scope);
const history=()=>all('SELECT * FROM ops_reports WHERE scope=? ORDER BY rowid',ctx.scope);
await app.tick();
app.notify('draft','batch','off');
assert.equal(requests.length+inbox().length,0);
assert.throws(()=>settings({digest:'yes'}),{status:400});
assert.throws(()=>settings({drop:'0'}),{status:400});
const on={budgetAlert:'yes',daily:'yes',weekly:'yes',monthly:'yes',digest:'yes',traffic:'yes',income:'yes',draft:'yes',failure:'yes',rollback:'yes',published:'yes'};
settings(on);
await app.tick();
assert.equal(requests.length,0);
now+=60*minute;
await Promise.all([app.tick(),app.tick()]);
assert.deepEqual(history().map(r=>[r.kind,r.start,r.stop]),[
  ['daily',today-3*day,today-2*day],['weekly',today-9*day,today-2*day],['monthly',Date.UTC(2024,1,1),Date.UTC(2024,2,1)]]);
for (const row of history()) {
  for (const source of ['ga4','gsc']) assert(requests.some(([k,a,b])=>k===source && a===row.start && b===row.stop-day));
  assert.match(row.data,/20\.00%/);
  assert.match(row.data,/USD 90\.00/);
  assert.match(row.data,/private search/);
}
assert.equal(requests.length,8);
assert.deepEqual(inbox().map(r=>r.kind),['income','traffic','digest','digest','digest']);
assert.match(inbox()[0].body,/USD 180\.00 → 90\.00/);
assert.match(inbox()[1].body,/下降 30\.0%/);
for (const r of inbox()) assert.doesNotMatch(r.body,/private search|fake/);
await app.deliver();
app=create(ctx);
await app.tick();
await app.deliver();
assert.equal(sent.length,2);
assert.equal(requests.length,8);
failMail=false;
now+=minute;
for (let i=0;i<6;i++) await app.deliver();
assert.equal(sent.length,7);
assert.deepEqual(sent[0],sent[5]);
assert.deepEqual(sent[0][2].to,[env.MAIL_TEST_TO]);
assert.equal(sent[0][0],'https://api.resend.com/emails');
assert(inbox().every(r=>r.state==='sent' && !r.body));
await app.change(new URLSearchParams({action:'reportGenerate',kind:'daily'}));
assert.equal(history().length,3);
missing='error';
await assert.rejects(app.change(new URLSearchParams({action:'reportGenerate',kind:'daily'})),{status:409});
assert.match(history()[0].data,/活跃用户/);
missing=false;
assert.equal(inbox().length,5);
for (const k of ['draft','failure','published','rollback','budgetAlert']) {
  app.notify(k,'event','message');
  app.notify(k,'event','message');
}
assert.equal(inbox().length,10);
settings();
await app.deliver();
assert(inbox().slice(5).every(r=>r.state==='stopped'));
assert.equal(sent.length,7);
settings({growthDigest:'yes',growthAlert:'yes'});
for (const k of ['growthDigest','growthAlert']) {
  app.notify(k,'day','summary','/Tools/_store/admin/portfolio');
  app.notify(k,'day','summary','/Tools/_store/admin/portfolio');
  await app.deliver();
  assert.match(sent.at(-1)[2].text,/admin\/portfolio/);
}
assert.equal(inbox().length,12);
ctx.scope='live';ctx.live=true;
app=create(ctx);
assert.equal(inbox().length+history().length,0);
settings({draft:'yes',traffic:'yes'});
app.notify('draft','batch','live');
await app.deliver();
assert.deepEqual(sent.at(-1)[2].to,[env.OPS_EMAIL]);
for (const mode of ['error',true,false]) {
  missing=mode;
  small=!mode;
  now+=day;
  await app.tick();
  assert.equal(inbox().length,1);
}
app.notify('draft','next','pending');
ctx.env={...env,OPS_EMAIL:'changed@example.org'};
app=create(ctx);
await app.deliver();
assert.equal(inbox().at(-1).state,'stopped');
ctx.env={};
ctx.scope='local';
app=create(ctx);
assert.throws(()=>settings({draft:'yes'}),{status:400});
settings({weekly:'yes'});
await app.tick();
assert.equal(history().length,1);
assert.equal(inbox().length,0);
console.log('通过：默认关闭、闰月和跨周日期、按币种净收款、降幅门槛、缺失跳过、定时与手动去重、重启重试、关闭订阅和沙盒隔离');
