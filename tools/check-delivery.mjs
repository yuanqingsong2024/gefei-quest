// Run inside the freshly extracted test ZIP. Only the local HTTP server is real.
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {createHmac} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const site = JSON.parse(readFileSync('private/catalog.json','utf8'));
if (site.admin) process.env.ADMIN_PASSWORD='example-admin-local-only';
const {origin,pathname} = new URL(site.base);
const store = pathname+'_store/';
Object.assign(process.env,{PAYMENT_MODE:'sandbox',DATA_DIR:process.argv.includes('--browser')?'./browser-orders':'./test-orders',PORT:'0',HOST:'127.0.0.1',
  STRIPE_SECRET_KEY:'sk_test_local',STRIPE_WEBHOOK_SECRET:'local-only',PAYPAL_CLIENT_ID:'local',
  PAYPAL_CLIENT_SECRET:'mock',PAYPAL_WEBHOOK_ID:'webhook',PAYPAL_MERCHANT_ID:'merchant'});
let port, stripe, pp, captureCount=0, stripeState='pending', ppState='CREATED';
const members=process.argv.includes('--members') ? await import('./check-membership.mjs') : null;
const ops=process.argv.includes('--ops') ? await import('./check-operations.mjs') : null;
const json = obj => ({ok:true,json:async()=>obj});
globalThis.fetch = async (addr,opts) => {
  const url = new URL(addr);
  if (ops) {
    const result=ops.mock(url,opts);
    if (result) return result;
  }
  if (members && !url.pathname.startsWith('/v1/oauth2/') && !url.pathname.startsWith('/v1/notifications/')) return members.mock(url,opts);
  if (url.host === 'api.stripe.com') {
    if (opts.method === 'POST') {
      assert.equal(opts.body.get('line_items[0][price_data][unit_amount]'),ops?'1000':'1250');
      const id = opts.body.get('client_reference_id');
      assert.equal(opts.body.get('success_url'),site.base+'_store/order/'+id);
      stripe={id:'cs_local',client_reference_id:id,metadata:{order:id},livemode:false,mode:'payment',amount_total:1250,currency:'usd'};
      if (ops) { stripe.amount_total=1000; stripeState='paid'; }
      return json({...stripe,url:'https://checkout.stripe.com/test/'+id});
    }
    assert.equal(url.pathname,'/v1/checkout/sessions/cs_local');
    return json({...stripe,status:'complete',payment_status:stripeState, payment_intent:{id:'pi_local',amount_received:ops?1000:1250,
      currency:'usd',status:'succeeded',latest_charge:{paid:true,captured:true,amount_refunded:0,disputed:false}}});
  }
  assert.equal(url.host,'api-m.sandbox.paypal.com');
  if (url.pathname === '/v1/oauth2/token') return json({access_token:'local',expires_in:300});
  if (url.pathname === '/v1/notifications/verify-webhook-signature') {
    const event=JSON.parse(opts.body);
    return json({verification_status:event.webhook_id==='webhook' && event.transmission_sig==='confirmed' ? 'SUCCESS':'FAILURE'});
  }
  if (url.pathname === '/v2/checkout/orders') {
    pp=JSON.parse(opts.body);
    if (ops) ppState='APPROVED';
    assert.equal(pp.purchase_units[0].amount.value,'12.50');
    pp.purchase_units[0].payee={merchant_id:'merchant'};
    return json({id:'PP123',links:[{rel:'payer-action',href:'https://www.sandbox.paypal.com/test'}]});
  }
  if (url.pathname.endsWith('/capture')) {
    assert.equal(ppState,'APPROVED');
    captureCount++;
    ppState='COMPLETED';
    pp.purchase_units[0].payments={captures:[{id:'CAP123',status:'COMPLETED',amount:{currency_code:'USD',value:'12.50'}}]};
    return json({id:'PP123'});
  }
  assert.equal(url.pathname,'/v2/checkout/orders/PP123');
  return json({...pp,id:'PP123',status:ppState});
};
function hit(path,cookie='',body=null,headers={}) {
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port,path,method:body===null?'GET':'POST',
      headers:{cookie,origin,...headers}},res=>{
      const data=[];
      res.on('data',chunk=>data.push(chunk));
      res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(data).toString(),
        cookie:res.headers['set-cookie']?.[0].split(';')[0],location:res.headers.location,headers:res.headers}));
    });
    req.on('error',reject);
    req.end(body);
  });
}
async function buy(provider) {
  const path=store+'product/'+provider+'-guide';
  const page=await hit(path);
  assert.equal(page.status,200);
  assert(!page.body.includes('paid-only'));
  const form='request='+page.body.match(/name="request" value="([a-f0-9]+)"/)[1];
  assert.equal((await hit(path,page.cookie,form,{origin:'https://other.example'})).status,403);
  assert.equal((await hit(path,page.cookie,form+'&quote=USD100')).status,409);
  const res=await hit(path,page.cookie,form+'&quote=USD1250');
  assert.equal(res.status,303,res.body);
  const id=provider==='stripe'?stripe.client_reference_id:pp.purchase_units[0].custom_id;
  const receipt=store+'order/'+id, download=store+'download/'+id;
  assert.equal((await hit(path,page.cookie,form+'&quote=USD1250')).location,receipt);
  assert.equal((await hit(receipt)).status,403);
  assert.equal((await hit(download,page.cookie)).status,403);
  assert.match((await hit(receipt,page.cookie)).body,/Payment not confirmed/);
  return {receipt,download,cookie:page.cookie};
}
function stripeHook(type,obj,delta=0,valid=true) {
  const body=JSON.stringify({type,livemode:false,data:{object:obj}});
  const t=Math.floor(Date.now()/1000)+delta;
  const v=createHmac('sha256','local-only').update(t+'.'+body).digest('hex');
  return hit(store+'hooks/stripe','',body,{'stripe-signature':'t='+t+',v1='+(valid?v:'bad')});
}
function ppHook(event_type,resource,valid=true) {
  return hit(store+'hooks/paypal','',JSON.stringify({event_type,resource}),{
    'paypal-transmission-id':'test','paypal-auth-algo':'mock','paypal-cert-url':'https://api.sandbox.paypal.com/',
    'paypal-transmission-time':new Date().toISOString(),'paypal-transmission-sig':valid?'confirmed':'bad'});
}
async function check() {
  assert.equal((await hit(pathname)).status,200);
  assert.equal((await hit(pathname+'private/catalog.json')).status,404);
  assert.equal((await hit(pathname+'server.mjs')).status,404);
  const s=await buy('stripe');
  const completed=()=>stripeHook('checkout.session.completed',{id:stripe.id});
  assert.equal((await stripeHook('checkout.session.async_payment_succeeded',{id:stripe.id})).status,503);
  stripeState='paid';
  assert.equal((await stripeHook('checkout.session.completed',{id:stripe.id},0,false)).status,400);
  assert.equal((await stripeHook('checkout.session.completed',{id:stripe.id},-360)).status,400);
  stripe.amount_total=50;
  assert.equal((await completed()).status,409);
  assert.equal((await hit(s.download,s.cookie)).status,403);
  stripe.amount_total=1250;
  const events=await Promise.all([completed(),completed()]);
  assert.deepEqual(events.map(e=>e.status),[204,204]);
  const receipt=await hit(s.receipt,s.cookie);
  assert.match(receipt.body,/paid-only &lt;b&gt;/);
  const code=receipt.body.match(/<code>([a-f0-9]+)<\/code>/)[1];
  await completed();
  assert((await hit(s.receipt,s.cookie)).body.includes(code));
  assert.equal((await hit(s.download,s.cookie)).body,'paid-only <b>');
  assert.equal((await hit(s.download)).status,403);
  const other=await hit(store+'purchases');
  assert.equal((await hit(store+'restore',other.cookie,'code='+code)).location,s.receipt);
  assert.equal((await hit(s.download,other.cookie)).status,200);
  assert.equal((await stripeHook('charge.refunded',{payment_intent:'pi_local'})).status,204);
  await completed();
  assert.equal((await hit(s.download,other.cookie)).status,403);
  const p=await buy('paypal');
  const approved=valid=>ppHook('CHECKOUT.ORDER.APPROVED',{id:'PP123'},valid);
  ppState='APPROVED';
  assert.equal((await approved(false)).status,400);
  pp.purchase_units[0].payee.merchant_id='other';
  assert.equal((await approved(true)).status,409);
  assert.equal(captureCount,0);
  pp.purchase_units[0].payee.merchant_id='merchant';
  const result=await Promise.all([approved(true),hit(p.receipt,p.cookie)]);
  assert.equal(result[0].status,204);
  assert.match(result[1].body,/Payment confirmed/);
  assert.equal((await approved(true)).status,204);
  assert.equal((await ppHook('PAYMENT.CAPTURE.COMPLETED',{links:[{rel:'up',href:'https://api.sandbox.paypal.com/v2/checkout/orders/PP123'}]})).status,204);
  assert.equal(captureCount,1);
  assert.equal((await hit(p.download,p.cookie)).body,'private attachment');
  assert.equal((await ppHook('PAYMENT.CAPTURE.REFUNDED',{links:[{rel:'up',href:'https://api.sandbox.paypal.com/v2/payments/captures/CAP123'}]})).status,204);
  assert.equal((await hit(p.download,p.cookie)).status,403);
  console.log('通过：导出服务启动、验签、金额与商户校验、回调并发、付款前后访问、恢复码、文件和退款撤权');
}
const log=console.log;
const ready=new Promise(resolve=>{ console.log=msg=>{
  if (msg.startsWith('Listening on ')) {port=Number(msg.split(' ').at(-1));console.log=log;resolve();}
}; });
await import(pathToFileURL(process.cwd()+'/server.mjs'));
await ready;
if (ops) {
  const browser=process.argv.includes('--browser');
  await ops.check({hit,store,stripeHook,ppHook,browser,remote:()=>({s:stripe.client_reference_id,p:pp?.purchase_units[0].custom_id})});
  if (browser) console.log(port);
  else process.exit(0);
} else if (process.argv.includes('--browser')) {
  stripeState='paid';
  console.log(port);
} else {
  if (members) await members.check({hit,store,stripeHook,ppHook,levels:site.admin?.levels});
  else await check();
  if (site.admin) {
    const first=await hit(store+'admin');
    const login=await hit(store+'admin',first.cookie,'password=example-admin-local-only');
    assert.equal(login.status,303);
    assert.equal((await hit(store+'register')).status,site.admin.accounts?200:404);
    assert.equal((await hit(store+'admin/products',login.cookie)).status,404);
    const report=await hit(store+'admin/revenue',login.cookie);
    assert.equal(report.status,200);
    assert.match(report.body,/Stripe · 2 笔收款/);
    assert.match(report.body,/PayPal · 2 笔收款/);
    assert.match(report.body,/退款、撤销或争议 1 笔 · 原金额 USD 12.50/);
    assert.match((await hit(store+'admin/members',login.cookie)).body,/I-SUB/);
    console.log('通过：后台按模块关闭、订阅记录、重复回调与两平台续费及退款统计');
  }
  process.exit(0);
}
