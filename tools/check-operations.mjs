// Integration tests run against server.mjs from a freshly exported site. No external requests.
import assert from 'node:assert/strict';
Object.assign(process.env,{MAIL_TEST_TO:'sandbox@example.org',MAIL_FROM:'shop@example.org',RESEND_API_KEY:'local-test'});
import {readFileSync} from 'node:fs';
const extended=JSON.parse(readFileSync('private/catalog.json')).admin.partialRefunds;
const analytics=extended?await import('./check-analytics.mjs'):null;
if (extended) Object.assign(process.env,{PORTFOLIO_ID:'main',PORTFOLIO_PEERS:JSON.stringify({studio:'a'.repeat(64)}),SYNC_IN_SANDBOX:'true',SEO_AI_IN_SANDBOX:'true',SEO_AI_BASE_URL:'https://mock.example/v1',
  SEO_AI_MODEL:'seo-fixture',SEO_AI_API_KEY:'private-key-local-only',ADSENSE_CLIENT_ID:'local',ADSENSE_CLIENT_SECRET:'local',
  ADSENSE_ACCOUNT:'pub-1234567890123456',ADSENSE_DOMAIN:'my-site.org',ADSENSE_REFRESH_TOKEN:'local-refresh',
  AWIN_PUBLISHER_ID:'123',AWIN_TOKEN:'fake-awin'});
let emails=0,refunds=0,revision=false,bad=false,ads=0,affiliate=0;
const json=body=>({ok:true,json:async()=>body});
export function mock(url,opts) {
  if (url.host==='mock.example') {
    assert.equal(opts.headers.Authorization,'Bearer private-key-local-only');
    assert.equal(url.pathname,'/v1/chat/completions');
    const request=JSON.parse(opts.body);
    assert.equal(request.model,'seo-fixture');
    assert(!/private-key-local-only|reports-secret|private.input|添加了 JSON 示例|Original paid edition/.test(opts.body));
    const input=JSON.parse(request.messages[1].content),isQR=input.tool==='QR Code Generator';
    if (input.playbook && input.portfolio) {
      assert.equal(input.lessons.length,2);
      assert.equal(input.sites.length,1);
      assert(!/studio|my-site.org|sandbox@example|[c]{64}/.test(opts.body));
      const lessons=input.lessons.map(({index,state})=>({index,note:state==='avoid'?'调整权益说明后未覆盖成本，先检查付费入口的流失。':'两次试验均达标，建议核对示例对首次使用成功率的影响。'}));
      return json({usage:{cost:.02,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({lessons,picks:[{index:0,choice:0}]})}}]});
    }
    if (input.recovery && input.portfolio) {
      assert.equal(input.cases[0].jobs[0].experience.prefer,'sample');
      assert.equal(input.cases.length,1);
      assert(!/studio|my-site.org|sandbox@example|[e]{64}/.test(opts.body));
      const cases=[{index:0,strategy:'sample',why:'会话减少，收入跌幅超过成本降幅，可能存在首次使用流失。',step:'在输入框旁增加可运行的示例，保留原始操作入口。',measure:'观察每百次访问的成功使用次数、收入和优化成本。',job:0}];
      return json({usage:{cost:.03,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({cases})}}]});
    }
    if (input.assess && input.portfolio) {
      assert.equal(input.sites.length,2);
      assert(!/studio|my-site.org|sandbox@example/.test(opts.body));
      const reviews=[{site:0,growth:35,why:'成本样本不足，暂时无法确定盈利能力。',action:'先补齐费用记录，再评估新增投入。'},
        {site:1,growth:78,why:'会话减少，但收入上升，单次访问收益改善。',action:'按渠道拆分会话，复核高收益来源的转化率。'}];
      return json({usage:{cost:.06,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({reviews})}}]});
    }
    if (input.discovery) {
      const index=input.cases.findIndex(c=>c.x.tool==='json' && c.x.issue==='efficiency');
      assert(index>=0);
      assert(!/json formatter|JSON Studio|json-formatter|sandbox@example/.test(opts.body));
      const ideas=[{index,area:'input',method:'sample',metric:'uses',why:'浏览增加，但回报低于目标。新访客可能不知道如何开始。',step:'在输入框旁提供一键载入示例，比较每百次访问的成功使用次数。'}];
      const picks=input.cases[index].candidates.slice(0,1).map(r=>({index,id:r.id}));
      return json({usage:{cost:.07,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({ideas,picks})}}]});
    }
    if (input.groups) {
      assert.equal(input.groups.length,1);
      const [stats]=input.groups;
      assert.equal(stats.roiPct,50);
      assert.equal(stats.count,2);
      assert(!/json formatter|JSON Studio|json-formatter|sandbox@example/.test(opts.body));
      assert.equal(stats.netGain,20);
      const adjustments=[{group:stats.group,points:6,budgetPct:70,strategy:'优先验证手机端的首次输入流程',reason:'同类任务的浏览量和收入都有增长，净回报中位数为 50%。样本只有两项，建议小幅提高优先级。'}];
      return json({usage:{cost:.06,currency:'USD'},choices:[{finish_reason:'stop',message:{content:JSON.stringify({adjustments})}}]});
    }
    if (input.period==='daily') {
      assert(!/json formatter|format json online|qr code generator|sandbox@example/.test(opts.body));
      const usage=input.metrics.find(r=>r.tool==='json');
      assert.equal(usage.delta,-16);
      const query=input.metrics.find(r=>r.query && r.delta>0);
      assert.equal(query.delta,2.5);
      return json({choices:[{message:{content:JSON.stringify({findings:[
        {id:usage.id,title:'检查 JSON 格式化的首次操作',hypothesis:'会话增长，但成功使用减少，新访客可能在输入时遇到困难。',verify:'用手机粘贴含尾逗号的示例，检查错误提示是否指明位置。',action:'增加一键载入示例和纠错说明，复查每百次会话的成功使用次数。'},
        {id:query.id,title:'核对排名改善的落地页',hypothesis:'搜索结果与用户需求的匹配度可能有所提升。',verify:'按页面和设备拆分该词的展示与点击表现。',action:'对高展示页面测试更具体的标题，并复查同一关键词的点击率。'}
      ]})}}]});
    }
    assert.equal(input.metrics.search.queries[0].q,isQR?'make qr code':'format json online');
    assert.equal(input.metrics.traffic.siteSessions,96);
    assert.equal(input.metrics.traffic.pageViews,isQR?16:200);
    if (!isQR) assert.equal(input.metrics.traffic.successfulUses,24);
    assert.equal(input.needs,isQR?'需要打印前的扫码检查方法':'如何排查多余的逗号');
    const result=isQR?{
      title:'Make a QR Code for Print and Download a PNG',
      description:'Turn your link into a QR code. Preview the PNG, check it on a phone and scan a test print before sharing it.',
      steps:['Paste your complete URL, including https://.','Select a PNG resolution and generate your code.','Scan the preview, then print and test the downloaded PNG.'],
      faq:[{question:'How do I test a printed code?',answer:'Print one sample and scan it at the expected distance.'},{question:'Can I change the link?',answer:'Create a new code for the updated address.'}]
    }:{
      title:'Format JSON Online and Check for Syntax Errors',
      description:'Validate JSON, fix a trailing comma and choose indentation. Copy the result or download your formatted JSON file.',
      steps:['Paste JSON and select an indentation width.','Select Format. If you see an error, remove the comma in [1,2,] and try [1,2].','Copy or download your result.'],
      faq:[{question:'Why is a trailing comma invalid?',answer:'JSON requires a value after the comma.'},{question:'Can I minify the result?',answer:'Select Minify to remove spaces outside strings.'}]
    };
    return json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]});
  }
  const result=analytics?.mock(url,opts);
  if (result) return result;
  if (url.host==='oauth2.googleapis.com') {
    assert.equal(opts.body.get('refresh_token'),'local-refresh');
    return json({access_token:'local-google'});
  }
  if (url.host==='adsense.googleapis.com') {
    assert.equal(opts.headers.Authorization,'Bearer local-google');
    assert.equal(url.pathname,'/v2/accounts/pub-1234567890123456/reports:generate');
    assert.equal(url.searchParams.get('filters'),'OWNED_SITE_DOMAIN_NAME==my-site.org');
    const date=k=>Object.fromEntries(['year','month','day'].map(p=>[p,Number(url.searchParams.get(k+'.'+p))]));
    ads++;
    return json({headers:[{name:'DATE'},{name:'ESTIMATED_EARNINGS',type:'METRIC_CURRENCY',currencyCode:'USD'}],
      totalMatchedRows:bad?'2':'1',startDate:date('startDate'),endDate:date('endDate'),
      rows:[{cells:[{value:new Date(Date.now()-86400000).toISOString().slice(0,10)},{value:revision?'3.50':'2.50'}]}]});
  }
  if (url.host==='api.awin.com') {
    assert.equal(url.pathname,'/publishers/123/transactions/');
    assert.equal(url.searchParams.get('status'),'approved');
    assert.equal(url.searchParams.get('dateType'),'validation');
    assert.equal(opts.headers.Authorization,'Bearer fake-awin');
    affiliate++;
    const tx={id:42,commissionStatus:'approved',validationDate:url.searchParams.get('endDate'),commissionAmount:{currency:'USD',amount:3}};
    return json(bad?[tx,tx]:[tx]);
  }
  if (url.host==='api.resend.com') {
    const mail=JSON.parse(opts.body);
    assert.deepEqual(mail.to,['sandbox@example.org']);
    assert.match(mail.text,/USD 10.00/);
    emails++;
    return json({id:'sent'});
  }
  if (url.pathname==='/v1/refunds') {
    assert.equal(opts.body.get('amount'),'1000');
    assert.equal(opts.body.get('payment_intent'),'pi_local');
    assert(opts.headers['Idempotency-Key']);
    refunds++;
    return json({id:'re_mock',status:'pending',amount:1000,currency:'usd',payment_intent:'pi_local'});
  }
  if (url.pathname==='/v2/payments/captures/CAP123/refund') {
    assert.equal(opts.headers.Prefer,'return=representation');
    assert(opts.headers['PayPal-Request-Id']);
    const value=extended?(refunds===1?'2.25':'10.25'):'12.50';
    assert.deepEqual(JSON.parse(opts.body).amount,{currency_code:'USD',value});
    refunds++;
    return json({id:'pp_ref'+refunds,status:'COMPLETED',amount:{currency_code:'USD',value}});
  }
}
export async function check({hit,store,stripeHook,remote,browser}) {
  const get=(path,cookie)=>hit(store+path,cookie);
  const post=(path,cookie,data)=>hit(store+path,cookie,new URLSearchParams(data).toString());
  const password='example-admin-local-only';
  const admin=(await post('admin',(await get('admin')).cookie,{password})).cookie;
  let user=(await post('register',(await get('register')).cookie,{name:'reader',password:'long-sample-password'})).cookie;
  const value=(page,name)=>page.body.match(new RegExp('name="'+name+'" value="([^"]*)"'))[1];
  const csrf=value(await get('admin',admin),'csrf');
  if (extended) user+='; '+await analytics.visits(hit,store);
  else for (const section of ['analytics','insights','tasks']) assert.equal((await get('admin/'+section,admin)).status,404);
  async function act(section,data,status=303) {
    const res=await post('admin/'+section,admin,{csrf,...data});
    assert.equal(res.status,status,section+' '+data.action+' '+res.body.slice(-420));
  }
  await act('coupons',{action:'create',code:'FIRST20',pct:'20',sku:'stripe-guide'});
  const path='product/stripe-guide';
  const quote=await post(path,user,{action:'apply',coupon:'first20'});
  assert.match(quote.body,/USD 10.00/);
  const details={coupon:'FIRST20',quote:value(quote,'quote'),request:value(quote,'request')};
  assert.equal((await post('product/paypal-guide',user,{action:'apply',coupon:'FIRST20'})).status,400);
  await act('coupons',{action:'pause',code:'FIRST20'});
  assert.equal((await post(path,user,details)).status,400);
  await act('coupons',{action:'activate',code:'FIRST20'});
  assert.equal((await post(path,user,details)).status,303);
  const s=remote().s;
  assert.match((await get('order/'+s,user)).body,/Payment confirmed · USD 10.00/);
  assert.match((await get('admin/orders',admin)).body,/FIRST20/);
  await act('orders',{id:s,payment:'pi_local',previous:'',action:'resend'});
  await act('orders',{id:s,payment:'pi_local',previous:'',action:'resend'},409);
  assert.equal(emails,1);
  const pp=await get('product/paypal-guide',user);
  assert.equal((await post('product/paypal-guide',user,{quote:'USD1250',request:value(pp,'request')})).status,303);
  const p=remote().p;
  assert.match((await get('order/'+p,user)).body,/Payment confirmed/);
  await act('levels',{action:'level',rank:'10',name:'Premium'});
  await act('levels',{action:'grant',rank:'10',sku:'stripe-guide'});
  const owner=value(await get('admin/members',admin),'owner');
  const benefit='benefit-download/stripe-guide';
  assert.equal((await get(benefit,user)).status,403);
  await act('members',{action:'assign',rank:'10',owner});
  assert.match((await get('account',user)).body,/Premium/);
  assert.equal((await get(benefit,user)).body,'Original paid edition');
  await act('members',{action:'assign',rank:'0',owner});
  assert.equal((await get(benefit,user)).status,403);
  const today=new Date().toISOString().slice(0,10);
  const batch=today+',广告,AdSense,entry1,USD,15.00\n'+today+',联盟推广,Partner,entry2,USD,3.50\n'+today+',广告,Ads,entry3,EUR,4.21';
  await act('income',{action:'batch',batch});
  await act('income',{action:'batch',batch:today+',广告,Ads,unique,USD,100\n'+batch},409);
  const report=async()=>(await get('admin/revenue?days=7',admin)).body;
  assert.match(await report(),extended?/USD 46.50/:/USD 41.00/);
  if (extended) {
    assert.equal(ads,1);
    assert.equal(affiliate,1);
    assert.doesNotMatch((await get('admin/income',admin)).body,/fake-awin|local-refresh|local-google/);
  } else await act('income',{action:'sync',source:'adsense'},400);
  assert.match(await report(),/EUR 4.21/);
  if (browser) return;
  if (extended) {
    await analytics.check(get,act,admin);
    revision=true;
    const sync=source=>act('income',{action:'sync',source});
    await sync('adsense');
    await sync('awin');
    assert.match(await report(),/USD 47.50/);
    bad=true;
    await sync('adsense');
    await sync('awin');
    assert.match(await report(),/USD 47.50/);
    assert.match((await get('admin/income',admin)).body,/保留原记录/);
    assert.equal(ads,3);
    assert.equal(affiliate,3);
  }
  const req={action:'refund',id:s,payment:'pi_local',confirm:'yes',password,...(extended?{amount:'10.00',revision:'0'}:{})};
  if (!extended) await act('orders',{...req,amount:'1.00'},400);
  await act('orders',{...req,stop:'yes'},409);
  await act('orders',{...req,password:'incorrect'},403);
  assert.equal(refunds,0);
  await act('orders',req);
  await act('orders',req,409);
  assert.match((await get('admin/orders',admin)).body,/平台处理中/);
  assert.equal((await get('download/'+s,user)).status,200);
  const done={id:'re_mock',status:'succeeded',payment_intent:'pi_local',amount:1000,currency:'usd'};
  assert.equal((await stripeHook('refund.updated',done)).status,204);
  assert.equal((await stripeHook('refund.updated',done)).status,204);
  assert.equal((await get('download/'+s,user)).status,403);
  const pay={...req,id:p,payment:'CAP123'};
  if (extended) {
    const refund=(amount,revision,status)=>act('orders',{...pay,amount,revision},status);
    await refund('0','0',409);
    await refund('1.005','0',400);
    await refund('12.51','0',409);
    // Move to the next reauthentication window without weakening production limits.
    const clock=Date.now;
    Date.now=()=>clock()+61000;
    await refund('2.25','0');
    await refund('2.25','0',409);
    assert.equal((await get('download/'+p,user)).status,200);
    assert.match(await report(),/USD 35.25/);
    assert.match((await get('admin/analytics',admin)).body,/首笔收款扣减后 USD 10\.25/);
    await refund('10.26','1',409);
    await refund('10.25','1');
    const conversion=(await get('admin/analytics',admin)).body;
    assert.match((await get('admin/insights',admin)).body,/收入转化 0\/1/);
    assert.match(conversion,/收入转化率<\/small><strong class="big">0\.00%/);
    assert.match(conversion,/付费转化率<\/small><strong class="big">50\.00%/);
    console.log('通过：两平台启动同步、重新同步修订、报表不完整与重复行回滚、分次退款和余额校验');
  } else await act('orders',pay);
  assert.equal((await get('download/'+p,user)).status,403);
  assert.equal(refunds,extended?3:2);
  assert.match(await report(),extended?/USD 25.00/:/USD 18.50/);
  await act('income',{action:'void',entry:'2'});
  assert.match(await report(),extended?/USD 21.50/:/USD 15.00/);
  console.log('通过：优惠实付与停用、补发去重、等级授权撤回、收入导入回滚与撤销、分币种汇总、Stripe 异步和 PayPal 即时退款');
}
