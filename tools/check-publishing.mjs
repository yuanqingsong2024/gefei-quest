// Exercise the private export without making HTTP requests.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const load=async module=>(await import(pathToFileURL(process.cwd()+'/'+module+'.mjs'))).default;
const publishing=await load('publishing'),tasks=await load('tasks');
const db=new DatabaseSync(':memory:');
const site=JSON.parse(readFileSync('private/catalog.json'));
const run=(sql,...args)=>db.prepare(sql).run(...args);
const one=(sql,...args)=>db.prepare(sql).get(...args);
const all=(sql,...args)=>db.prepare(sql).all(...args);
let nonce=0;
const keywords=process.argv[2]?site.insightTools.map(t=>t.id):['json','qr'];
const ctx={site,base:new URL(site.base),store:'/Tools/_store/',live:false,db,one,run,all,token:()=>String(++nonce),
  digest:s=>Buffer.from(s).toString('hex'),esc:String,when:String,
  form:(_u,_p,s)=>s,hiddenInput:()=>'',button:String,fail:(status,msg)=>{throw Object.assign(new Error(msg),{status});},
  analytics:{sources:new Map(),taskConversions:()=>new Map()},
  insights:{candidates:()=>keywords.map(tool=>({kind:'tool',tool,path:site.insightTools.find(t=>t.id===tool).path,
    goal:'补充教程',keyword:'how to use '+tool}))}};
function start() {
  ctx.publishing=publishing(ctx);
  return tasks(ctx);
}
let app=start();
const change=(action,data)=>app.change(new URLSearchParams({action,...data}));
const generate=tool=>{
  const {id,version}=one("SELECT * FROM optimization_tasks WHERE json_extract(seed,'$.tool')=?",tool);
  return change('seoGenerate',{id,version}).query.split('=')[1];
};
const publish=draft=>change('seoPublish',{draft,confirm:'yes'});
const render=file=>ctx.publishing.render(readFileSync('public/'+file,'utf8'),file);
const file='json-formatter/index.html',qrFile='qr-code-generator/index.html';
if (process.argv[2]) {
  const shared=process.argv[2]==='shared';
  assert.equal(keywords.length,shared?13:1);
  const html=()=>render('index.html');
  const original=html();
  const qr=shared && generate('qr');
  publish(generate('json'));
  assert.match(html(),/trailing comma fail/);
  if (shared) {
    assert.throws(()=>publish(qr),{status:409});
    publish(generate('qr'));
    assert.match(html(),/trailing comma fail/);
    const heading=html().match(/<title>.*?<\/title>/)[0];
    publish(restoreVersion(1));
    assert(html().includes(heading));
    assert.doesNotMatch(html(),/trailing comma fail/);
    assert.match(html(),/printed QR code/);
    for (const key of keywords.filter(t=>!['json','qr'].includes(t))) publish(generate(key));
    assert.equal(one('SELECT count(*) n FROM seo_versions').n,keywords.length+1);
  } else {
    assert.match(html(),/FAQPage/);
    publish(restoreVersion(1));
    assert.equal(html(),original);
  }
  function restoreVersion(seq) {return change('seoRestore',{target:'json',seq}).query.split('=')[1];}
  console.log(shared?'通过：单页十三工具发布、共用元数据冲突与跨工具回滚隔离':'通过：单独工具首页发布、同步问答与恢复');
  process.exit(0);
}
const original=render(file),other=render(qrFile);
const stale=generate('json'),draft=generate('json');
assert.throws(()=>change('seoPublish',{draft}),{status:400});
assert.throws(()=>change('seoEdit',{draft,title:'t',desc:'d',guide:'g',q0:'Q',a0:'A',q1:'q',a1:'a'}),{status:400});
site.admin.conversion=false;
assert.throws(()=>publish(draft),{status:400});
assert.equal(one("SELECT count(*) n FROM optimization_tasks WHERE state='todo'").n,2);
assert.equal(render(file),original);
site.admin.conversion=true;
publish(draft);
app=start();
assert.match(render(file),/trailing comma fail/);
assert.match(site.insightTools.find(t=>t.id==='json').title,/Format, Validate/);
assert.equal(render(qrFile),other);
assert.throws(()=>publish(stale),{status:409});
assert.throws(()=>publish(draft),{status:404});
assert.equal(one("SELECT count(*) n FROM optimization_tasks WHERE state='watch'").n,1);
const restore=(target,seq)=>change('seoRestore',{target,seq}).query.split('=')[1];
assert.throws(()=>restore('qr',1),{status:404});
publish(restore('json',1));
assert.equal(render(file),original);
assert.equal(one("SELECT count(*) n FROM optimization_tasks WHERE state='archived'").n,1);
publish(restore('json',2));
assert.match(render(file),/trailing comma fail/);
console.log('通过：未确认拒发、校验和事务回退、重启保留、旧草稿冲突、跨页隔离、回滚后恢复');
