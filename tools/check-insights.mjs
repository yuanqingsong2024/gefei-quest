// Exercise ranking boundaries against the actual exported module with deterministic samples.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {default:create}=await import(pathToFileURL(process.cwd()+'/insights.mjs'));
const site={base:'https://shop.my-site.org/Tools/',admin:{ga4Sync:true,gscSync:true,conversion:true},insightTools:[
  {id:'json',label:'JSON Studio',path:'custom-json/',offers:['store'],title:'JSON Formatter'},
  {id:'qr',label:'QR Studio',path:'qr/',offers:[],title:'QR Creator'}
]};
const reports={ga4:{uses:[['json',24]],pages:[['/Tools/custom-json/',300]]},
  gsc:{queries:[['tiny',0,49,0,2],['grow',1,55,1/55,11],['clicks',2,120,2/120,6]],
    landings:[['clicks',2,120,2/120,6,site.base+'custom-json/']]}};
let age=0;
const stats=new Map();
const sources=new Map([['ga4',{title:'GA4'}],['gsc',{title:'GSC'}]]);
const page=()=>create({site,base:new URL(site.base),esc:String,store:'/_store/',
  analytics:{sources,snapshot:key=>({start:0,end:1,data:JSON.stringify(reports[key])}),toolConversions:()=>stats},
  sync:{state:()=>({last:{success:Date.now()-age,message:'同步成功'}})}
})();
assert.match(page(),/JSON Studio · 改善操作流程/);
assert.match(page(),/2 个关键词值得跟进/);
assert.match(page(),/tiny<\/strong> · 继续观察/);
assert.match(page(),/grow<\/strong> · 补充教程/);
assert.match(page(),/每 100 次浏览仅有 8.0 次/);
age=4*86400000;
assert.match(page(),/超过 72 小时/);
assert(!page().includes('custom-json/</strong>') && !page().includes('落地词'));
age=0;
for (const tool of site.insightTools) tool.path=null;
assert.match(page(),/工具箱共用网址/);
assert.doesNotMatch(page(),/300 次浏览|落地词/);
sources.clear();
assert.match(page(),/先积累数据/);
const set=(visits,paid,retained)=>stats.set('qr',{visits,paid:{size:paid},retained:{size:retained}});
set(29,0,0);
assert.doesNotMatch(page(),/测试付费入口/);
set(30,0,0);
assert.match(page(),/QR Studio · 测试付费入口/);
set(60,3,3);
assert.match(page(),/QR Studio · 扩大有效流量/);
set(60,3,1);
assert.match(page(),/QR Studio · 先排查退款/);
console.log('通过：单页不分摊、过期报表停用、定制路径、关键词筛选与收入转化样本边界');
