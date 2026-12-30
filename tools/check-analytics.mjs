// Mock only external Google endpoints. Orders, session cookies and the report DB use the exported service.
import assert from 'node:assert/strict';
Object.assign(process.env,{GA4_PROPERTY_ID:'12345678',GSC_SITE_URL:'sc-domain:my-site.org',
  REPORT_CLIENT_ID:'local-reports',REPORT_CLIENT_SECRET:'reports-secret',REPORT_REFRESH_TOKEN:'reports-refresh'});
let broken=false, views=0, searches=0;
const json=obj=>({ok:true,json:async()=>obj});
export function mock(url,opts) {
  if (url.host==='oauth2.googleapis.com' && opts.body.get('client_id')==='local-reports') {
    assert.equal(opts.body.get('refresh_token'),'reports-refresh');
    return json({access_token:'google-reports-test'});
  }
  if (!['analyticsdata.googleapis.com','www.googleapis.com'].includes(url.host)) return;
  assert.equal(opts.headers.Authorization,'Bearer google-reports-test');
  const body=JSON.parse(opts.body);
  const dates=body.dateRanges?.[0]||body;
  const prior=dates.startDate===dates.endDate && dates.startDate===new Date(Date.now()-4*86400000).toISOString().slice(0,10);
  if (url.host==='analyticsdata.googleapis.com') {
    assert.equal(url.pathname,'/v1beta/properties/12345678:runReport');
    const filters=body.dimensionFilter.andGroup.expressions.map(x=>x.filter.stringFilter?.value);
    assert.deepEqual(filters.slice(0,2),['shop.my-site.org','/Tools/']);
    if (body.dimensions[0]?.name==='pagePath') {
      assert(body.dimensionFilter.andGroup.expressions[2].filter.inListFilter.values.includes('/Tools/json-formatter/'));
      const pages=[['json-formatter/',180],['json-formatter/index.html',20],['word-counter/',15],['qr-code-generator/',16]];
      return json({rowCount:pages.length,metricHeaders:body.metrics,dimensionHeaders:body.dimensions,rows:pages.map(([path,value])=>({
        dimensionValues:[{value:'/Tools/'+path}],metricValues:[{value:String(value)}]
      }))});
    }
    const events=body.dimensions.length;
    if (events) assert.equal(filters[2],'tool_use_');
    else views++;
    return json({rowCount:broken?5:1,metricHeaders:body.metrics,dimensionHeaders:body.dimensions,rows:[{
      dimensionValues:events?[{value:'tool_use_json'}]:[],metricValues:(events?[prior?'40':'24']:prior?['60','80','212']:['76','96','231']).map(value=>({value}))
    }]});
  }
  assert.equal(url.pathname,'/webmasters/v3/sites/sc-domain%3Amy-site.org/searchAnalytics/query');
  const filter=body.dimensionFilterGroups[0].filters[0];
  assert.equal(filter.operator,'includingRegex');
  assert(!new RegExp(filter.expression).test('https://shop.my-site.org/Tools2/'));
  assert(new RegExp(filter.expression).test('https://shop.my-site.org/Tools/json-formatter/'));
  if (broken) return {ok:false,status:403};
  if (!body.dimensions.length) searches++;
  if (body.dimensions.length===2) {
    assert.deepEqual(body.dimensions,['query','page']);
    return json({responseAggregationType:'byPage',rows:[
      {keys:['format json online','https://shop.my-site.org/Tools/json-formatter/'],clicks:2,impressions:400,ctr:0.005,position:5.4},
      {keys:['make qr code','https://shop.my-site.org/Tools/qr-code-generator/'],clicks:1,impressions:200,ctr:0.005,position:12.6},
      {keys:['stale link','https://shop.my-site.org/Tools/old-page/'],clicks:1,impressions:350,ctr:1/350,position:10.2}
    ]});
  }
  return json({responseAggregationType:'byPage',rows:body.dimensions.length?[
    {keys:['json formatter'],clicks:12,impressions:100,ctr:0.12,position:prior?6.1:3.6},
    {keys:['make qr code'],clicks:1,impressions:200,ctr:0.005,position:12.6},
    {keys:['format json online'],clicks:2,impressions:400,ctr:0.005,position:5.4},
    {keys:[process.argv.includes('--browser')?'qr code generator':'<b>qr</b>'],clicks:3,impressions:50,ctr:0.06,position:5.5}
   ]:[{clicks:20,impressions:800,ctr:0.025,position:4.2}]});
}
export async function visits(hit,store) {
  const visit=(cookie='',action='visit')=>hit(store+'visit',cookie,action);
  assert.equal((await hit(store+'visit','','visit',{origin:'https://other.org'})).status,403);
  const first=await visit();
  assert.equal(first.status,204);
  assert.match(first.cookie,/^__Host-visit-/);
  assert.equal((await visit(first.cookie)).cookie,first.cookie);
  assert.equal((await visit(first.cookie,'use:invalid')).status,400);
  for (const id of ['json','json','words']) assert.equal((await visit(first.cookie,'use:'+id)).status,204);
  await visit();
  const forgotten=await visit();
  await visit(forgotten.cookie,'use:json');
  await visit(forgotten.cookie,'forget');
  return first.cookie;
}
export async function check(get,act,admin) {
  const report=async()=>(await get('admin/analytics',admin)).body;
  const page=await report();
  assert.equal(views,1);
  assert.equal(searches,1);
  for (const value of ['231','24','json formatter','&lt;b&gt;qr&lt;/b&gt;','50.00%','2.50%']) assert(page.includes(value),value);
  assert(!page.includes('reports-secret'));
  assert.equal((await get('admin/insights')).status,403);
  const ideas=async()=>(await get('admin/insights',admin)).body;
  const list=await ideas();
  assert.match(list,/JSON Studio · 改善操作流程/);
  assert.match(list,/收入转化 1\/1/);
  assert.match(list,/200 次浏览 · 24 次成功使用/);
  assert.match(list,/2 个关键词值得跟进/);
  assert.match(list,/补充教程/);
  assert.match(list,/&lt;b&gt;qr&lt;\/b&gt;/);
  assert(!list.includes('stale link') && !list.includes('reports-secret'));
  assert.equal((await get('admin/analytics')).status,403);
  await act('analytics',{action:'sync',source:'awin'},404);
  await act('income',{action:'sync',source:'ga4'},404);
  await act('analytics',{action:'sync',source:'ga4'});
  await act('analytics',{action:'sync',source:'gsc'});
  assert.equal((await get('admin/tasks')).status,403);
  const tasks=async()=>(await get('admin/tasks',admin)).body;
  const pending=await tasks();
  assert.equal(pending.match(/data-task="todo"/g).length,3);
  const id=pending.match(/name="id" value="([^"]+)"/)[1];
  await act('tasks',{id,action:'launch',version:0},400);
  await act('tasks',{id,action:'start',version:0});
  await act('tasks',{id,action:'save',note:'overwritten',version:0},409);
  await act('tasks',{id,action:'launch',note:'<b>test</b>',version:1});
  assert.match(await tasks(),/&lt;b&gt;test&lt;\/b&gt;/);
  await act('tasks',{id,action:'finish',version:2},400);
  assert.equal(views,2);
  assert.equal(searches,2);
  broken=true;
  await act('analytics',{action:'sync',source:'ga4'});
  await act('analytics',{action:'sync',source:'gsc'});
  const after=await report();
  assert.match(after,/授权失败/);
  assert.match(after,/数据不完整/);
  assert(after.includes('231') && after.includes('json formatter') && after.includes('50.00%'));
  assert.match(await ideas(),/最近同步失败，沿用上次数据/);
  console.log('通过：工具与搜索页匹配、单次访问多工具归因、撤回清除明细、筛选排序与失败提示');
  console.log('通过：GA4 和 GSC 每日报表、路径过滤、失败保留快照、同次访问两笔订单仅转化一次、撤回授权');
}
