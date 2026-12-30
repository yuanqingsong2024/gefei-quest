// Run against the exported server modules. Only the AI provider and current report data are simulated.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const load=async name=>(await import(pathToFileURL(process.cwd()+'/'+name+'.mjs'))).default;
const create=await load('tasks'),createAI=await load('ai-seo'),publisher=await load('publishing');
const site=JSON.parse(readFileSync('private/catalog.json'));
const db=new DatabaseSync(':memory:');
const run=(s,...v)=>db.prepare(s).run(...v);
const one=(s,...v)=>db.prepare(s).get(...v);
const all=(s,...v)=>db.prepare(s).all(...v);
const env={SEO_AI_API_KEY:'private-test-key',SEO_AI_BASE_URL:'https://fixture.example/v1',SEO_AI_MODEL:'local-sample'};
const now=Date.now(),day=86400000,end=Math.floor(now/day)*day-day;
const seeds=site.insightTools.filter(t=>['json','qr'].includes(t.id)).map(t=>({
  kind:'tool',tool:t.id,path:t.path,goal:'改善操作流程',keyword:'how to use '+t.id,landing:site.base+t.path
}));
const data={ga4:{traffic:[45,90,99],uses:[['json',30]],pages:[['/Tools/json-formatter/',85]]},
  gsc:{queries:[],landings:seeds.flatMap(s=>[[s.keyword,4,101,4/101,12,s.landing],['someone@example.org',1,72,0.01,3,s.landing]])}};
let nonce=0,age=0;
const ctx={site,base:new URL(site.base),store:'/Tools/_store/',live:false,env,db,one,all,run,createAI,
  token:()=>String(++nonce),digest:s=>Buffer.from(s).toString('hex'),esc:String,when:String,
  form:(_u,_p,s)=>s,hiddenInput:()=>'',button:String,fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
  analytics:{sources:new Map([['ga4',{}],['gsc',{}]]),taskConversions:()=>new Map(),
    snapshot:k=>({start:end-27*day,end,scope:k,data:JSON.stringify(data[k])})},
  sync:{state:()=>({last:{success:now-age}})},insights:{candidates:()=>seeds}};
ctx.publishing=publisher(ctx);
let app=create(ctx),calls=0,invalid=false;
const rows=all('SELECT * FROM optimization_tasks ORDER BY rowid');
const page=()=>app.page({},new URL(site.base+'?ai=1'));
function generate(i) {
  const f=new URLSearchParams({action:'aiGenerate',ticket:String(i).padStart(64,'0'),consent:'yes'});
  for (const {id,version} of rows) {
    f.append('selected',id);
    f.set('version-'+id,version);
    f.set('needs-'+id,'Explain the first step');
  }
  return app.change(f);
}
let experience;
const received=[];
ctx.createAI=options=>createAI({...options,strategies:{forDraft:id=>id===rows[0].id?experience:undefined}});
globalThis.fetch=async (url,opts)=>{
  ++calls;
  assert.equal(url,'https://fixture.example/v1/chat/completions');
  assert.equal(opts.redirect,'error');
  assert(!/someone@|private-test-key|private-notes|paid-only|<script>/.test(opts.body));
  const input=JSON.parse(JSON.parse(opts.body).messages[1].content);
  received.push(input.experience);
  assert.equal(input.metrics.search.queries.length,1);
  assert.equal(input.metrics.traffic.siteSessions,90);
  if (calls===1) return {ok:false,status:429};
  const value={title:input.tool+' Simple Guide',description:'Learn how to use '+input.tool+' with a verified step-by-step example.',
    steps:['Start with a sample.','Check the result.'],faq:[{question:'How?',answer:'Follow the steps.'},{question:'What?',answer:'Check the guide.'}]};
  if (invalid) value.faq.pop();
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(value)}}]})};
};
assert.match(page(),/沙盒请求已关闭/);
assert.throws(()=>generate(1),{status:400});
assert.equal(calls,0);
env.SEO_AI_IN_SANDBOX='true';
app=create(ctx);
run("UPDATE optimization_tasks SET note='private-notes'");
const list=()=>all('SELECT * FROM seo_ai_jobs ORDER BY rowid');
const settle=()=>new Promise(resolve=>setTimeout(resolve,20));
generate(1);
generate(1);
await settle();
assert.equal(calls,2);
assert.deepEqual(list().map(r=>r.state),['failed','review']);
invalid=true;
generate(2);
await settle();
assert.deepEqual(list().slice(-2).map(r=>r.state),['failed','failed']);
invalid=false;
assert.ok(received.every(value=>value===undefined));
experience={prefer:[{id:'faq',roiPct:35}],avoid:[{id:'title',roiPct:-40}]};
generate(3);
await settle();
assert.deepEqual(received.slice(-2),[experience,undefined]);
const [a,b]=list().slice(-2);
const post=(action,values)=>app.change(new URLSearchParams({action,...values}));
const submit=()=>{
  const f=new URLSearchParams({action:'aiPublish',batch:a.batch,confirm:'yes'});
  f.append('publish',a.draft);
  f.append('publish',b.draft);
  return app.change(f);
};
assert.throws(()=>post('seoPublish',{draft:a.draft,confirm:'yes'}),{status:400});
assert.throws(submit,{status:409});
post('aiReturn',{draft:a.draft});
assert.equal(list().at(-2).state,'returned');
post('aiApprove',{draft:a.draft});
post('aiApprove',{draft:b.draft});
post('seoEdit',{draft:a.draft,title:'Updated draft',desc:'A different introduction',guide:'First step'});
a.draft=list().at(-2).draft;
assert.equal(list().at(-2).state,'review');
assert.throws(submit,{status:409});
post('aiApprove',{draft:a.draft});
run('UPDATE optimization_tasks SET version=version+1 WHERE id=?',b.task);
assert.throws(submit,{status:409});
assert.equal(one('SELECT count(*) n FROM seo_versions').n,0);
assert.equal(one("SELECT count(*) n FROM optimization_tasks WHERE state='watch'").n,0);
assert.equal(list().at(-2).state,'approved');
age=4*day;
assert.doesNotMatch(page(),/全站会话 90|本页展示 101/);
console.log('通过：沙盒禁用、摘要脱敏、重复提交、限流与部分失败、审核重置、绕过审核拦截、跨页事务回退与过期报表');
