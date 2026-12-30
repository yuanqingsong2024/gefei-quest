// Local provider responses for the actual server extracted from the generator.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
const plan='P-'+'A'.repeat(24);
Object.assign(process.env,{PAYPAL_PLAN_GUIDE:plan,DOWNLOAD_DIR:'./downloads',RESEND_API_KEY:'local',
  MAIL_FROM:'sender@example.org',MAIL_TEST_TO:'sandbox@example.org'});
mkdirSync('./downloads');
const bytes='0123456789'.repeat(250000);
writeFileSync('downloads/course-v1.zip',bytes);
let now=Date.UTC(2026,0,10);
Date.now=()=>now;
const amount={currency_code:'USD',value:'12.50'};
let stripe, paypal, failure=false, cancelCount=0, month=0, year=0, wrongPlan=true, wrongPrice=true;
const emails=[];
let cancelAttempts=0;
const pendingRefund={id:'ref_sub',status:'pending',payment_intent:'pi_1',currency:'usd',amount:300};
const json=obj=>({ok:true,json:async()=>obj});
export function mock(url,opts) {
  const path=url.pathname;
  if (url.host==='api.resend.com') {
    const body=JSON.parse(opts.body);
    assert.deepEqual(body.to,['sandbox@example.org']);
    assert.match(body.text,/private recovery code/);
    emails.push({key:opts.headers['Idempotency-Key'],body});
    if (emails.length===1) return {ok:false,status:503};
    return json({id:'mail-'+emails.length});
  }
  if (url.host==='api.stripe.com') {
    const params=opts.body;
    if (path==='/v1/refunds') {
      assert.equal(params.get('amount'),'300');
      assert.equal(params.get('payment_intent'),'pi_1');
      return json(pendingRefund);
    }
    if (path==='/v1/checkout/sessions') {
      assert.equal(params.get('mode'),'subscription');
      assert.equal(params.get('line_items[0][price_data][recurring][interval]'),'month');
      stripe=params.get('subscription_data[metadata][order]');
      assert.equal(stripe,params.get('client_reference_id'));
      return json({id:'cs_test',livemode:false,url:'https://checkout.stripe.com/mock'});
    }
    if (path==='/v1/checkout/sessions/cs_test')
      return json({id:'cs_test',livemode:false,client_reference_id:stripe,metadata:{order:stripe},mode:'subscription',
        status:'complete',subscription:'sub_1',currency:'usd',amount_total:1250});
    assert.equal(path,'/v1/subscriptions/sub_1');
    assert.equal(opts.headers['Stripe-Version'],'2024-06-20');
    if (params) {
      assert.equal(params.get('cancel_at_period_end'),'true');
      if (pendingRefund.status==='succeeded' && ++cancelAttempts===1) return {ok:false,status:503};
      cancelCount++;
      return json({id:'sub_1',cancel_at_period_end:true});
    }
    return json({id:'sub_1',livemode:false,metadata:{order:stripe},status:failure?'past_due':'active',
      items:{data:[{quantity:1,price:{unit_amount:1250,currency:'usd',recurring:{interval:'month',interval_count:1}}}]},
      latest_invoice:{status:failure?'open':'paid',subscription:'sub_1',currency:'usd',amount_paid:wrongPrice?500:1250,
        lines:{data:[{type:'subscription',period:{start:Date.UTC(2026,month,10)/1000,end:Date.UTC(2026,month+1,10)/1000}}]},
        payment_intent:{id:'pi_'+month,status:'succeeded',amount_received:1250,currency:'usd',
          latest_charge:{paid:true,captured:true,disputed:false,amount_refunded:0}}}});
  }
  assert.equal(url.host,'api-m.sandbox.paypal.com');
  if (path.endsWith('/plans/'+plan))
    return json({id:plan,status:'ACTIVE',billing_cycles:[{tenure_type:'REGULAR',total_cycles:0,
      frequency:{interval_unit:wrongPlan?'MONTH':'YEAR',interval_count:1},pricing_scheme:{fixed_price:amount}}]});
  if (path==='/v1/billing/subscriptions') {
    const params=JSON.parse(opts.body);
    assert.equal(params.plan_id,plan);
    paypal=params.custom_id;
    return json({id:'I-SUB',links:[{rel:'approve',href:'https://www.sandbox.paypal.com/subscribe'}]});
  }
  if (path==='/v2/payments/captures/SALE1/refund') {
    assert.deepEqual(JSON.parse(opts.body).amount,amount);
    return json({id:'paypalRefund',status:'COMPLETED',amount});
  }
  if (path.endsWith('/I-SUB/cancel')) { cancelCount++; return {ok:true,status:204}; }
  const time=new Date(Date.UTC(2026+year,2,10)).toISOString();
  if (path.endsWith('/I-SUB/transactions')) {
    assert(url.searchParams.has('start_time') && url.searchParams.has('end_time'));
    return json({transactions:[{status:'COMPLETED',time,id:'SALE'+year,amount_with_breakdown:{gross_amount:amount}}]});
  }
  assert(path.endsWith('/I-SUB'));
  return json({id:'I-SUB',custom_id:paypal,plan_id:plan,status:'ACTIVE',
    billing_info:{last_payment:{amount,time},next_billing_time:new Date(Date.UTC(2027+year,2,10)).toISOString()}});
}
export async function check({hit,store,stripeHook,ppHook,levels}) {
  if (levels) {
    const first=await hit(store+'admin');
    const {cookie}=await hit(store+'admin',first.cookie,'password=example-admin-local-only');
    const csrf=(await hit(store+'admin/levels',cookie)).body.match(/name="csrf" value="([^"]+)"/)[1];
    for (const step of ['action=level&name=Gold&rank=20','action=grant&sku=stripe-guide&rank=20','action=grant&sku=paypal-guide&rank=20'])
      assert.equal((await hit(store+'admin/levels',cookie,'csrf='+csrf+'&'+step)).status,303);
  }
  async function checkLevel(session,name,register,eligible) {
    if (!levels) return;
    if (name) {
      const result=await hit(store+(register?'register':'account'),session.cookie,
        'name='+name+'&password=member-local-pass&claim=yes');
      assert.equal(result.status,303,result.body);
      session.cookie=result.cookie;
    }
    const account=await hit(store+'account',session.cookie);
    assert.match(account.body,/Signed in as/);
    assert.equal(account.body.includes('Gold'),eligible);
  }
  async function start(provider,interval) {
    const path=store+'product/'+provider+'-guide';
    const page=await hit(path);
    const payload='request='+page.body.match(/name="request" value="([a-f0-9]+)"/)[1]+'&quote=USD1250'+interval;
    assert.equal((await hit(path,page.cookie,payload)).status,409);
    return hit(path,page.cookie,payload+'&renew=yes');
  }
  const s=await start('stripe','month');
  assert.equal(s.status,303,s.body);
  const order=store+'order/'+stripe, download=store+'download/'+stripe;
  const paid=()=>stripeHook('invoice.paid',{subscription:'sub_1',subscription_details:{metadata:{order:stripe}},payment_intent:'pi_'+month});
  assert.equal((await paid()).status,409);
  assert.equal((await hit(download,s.cookie)).status,403);
  wrongPrice=false;
  assert.equal((await paid()).status,204);
  assert.equal((await paid()).status,204);
  const receipt=await hit(order,s.cookie);
  assert.match(receipt.body,/Paid through/);
  await checkLevel(s,'customer1',true,true);
  assert.equal(emails.length,1);
  now+=60000;
  for (let i=0;i<40 && emails.length<2;i++) await sleep(100);
  assert.equal(emails.length,2);
  assert.deepEqual(emails[0],emails[1]);
  assert(emails[1].body.text.includes(receipt.body.match(/<code>(.+)<\/code>/)[1]));
  const range=async val=>hit(download,s.cookie,null,{range:'bytes='+val});
  const partial=await range('1000-1010');
  assert.equal(partial.status,206);
  assert.equal(partial.headers['content-range'],'bytes 1000-1010/2500000');
  assert.equal(partial.body,bytes.slice(1000,1011));
  assert.equal((await range('-25')).body,bytes.slice(-25));
  assert.equal((await range('2500000-')).status,416);
  assert.equal((await hit(download)).status,403);
  assert.equal((await hit(download,s.cookie)).body.length,bytes.length);
  failure=true;
  now=Date.UTC(2026,1,10,1);
  await stripeHook('invoice.payment_failed',{subscription:'sub_1'});
  await checkLevel(s,'customer1',false,false);
  assert.equal((await range('0-100')).status,403);
  month++;
  failure=false;
  assert.equal((await paid()).status,204);
  assert.equal((await range('0-100')).status,206);
  await checkLevel(s,null,false,true);
  const cancel=async(id,cookie)=>hit(store+'cancel/'+id,cookie,'confirm=yes');
  async function adminRefund(id,payment,amount) {
    const password='example-admin-local-only';
    const {cookie}=await hit(store+'admin',(await hit(store+'admin')).cookie,'password='+password);
    const orders=async()=>(await hit(store+'admin/orders',cookie)).body;
    const page=await orders();
    const csrf=page.match(/name="csrf" value="([^"]+)"/)[1];
    assert.match(page,/name="stop" value="yes" type="checkbox">/);
    const post=async data=>hit(store+'admin/orders',cookie,new URLSearchParams({csrf,password,id,payment,...data}).toString());
    const res=await post({action:'refund',stop:'yes',confirm:'yes',revision:'0',amount});
    assert.equal(res.status,303,res.body);
    if (payment==='pi_1') {
      assert.equal(cancelAttempts,0);
      pendingRefund.status='succeeded';
      assert.equal((await stripeHook('refund.updated',pendingRefund)).status,204);
      assert.equal((await stripeHook('refund.updated',pendingRefund)).status,204);
      assert.equal((await stripeHook('charge.refunded',{payment_intent:payment,amount_refunded:300,refunded:false})).status,204);
      assert.equal(cancelAttempts,1);
      const retry=await orders();
      assert.match(retry,/仅重试停止续费/);
      const request=retry.match(/name="request" value="([^"]+)"/)[1];
      assert.equal((await post({action:'retryCancel',request})).status,303);
      assert.equal(cancelAttempts,2);
    }
    assert.match(await orders(),/已停止续费/);
  }
  if (levels) await adminRefund(stripe,'pi_1','3.00');
  else assert.equal((await cancel(stripe,s.cookie)).status,303);
  assert.match((await hit(order,s.cookie)).body,/renewal is off/);
  assert.equal((await range('0-10')).status,206);
  now=Date.UTC(2026,2,10,1);
  await checkLevel(s,'customer1',false,false);
  assert.equal((await range('0-10')).status,403);
  assert.equal((await start('paypal','year')).status,409);
  wrongPlan=false;
  const p=await start('paypal','year');
  assert.equal(p.status,303,p.body);
  const sale=()=>ppHook('PAYMENT.SALE.COMPLETED',{billing_agreement_id:'I-SUB',id:'SALE'+year});
  assert.equal((await sale()).status,204);
  assert.equal((await sale()).status,204);
  assert.match((await hit(store+'order/'+paypal,p.cookie)).body,/2027/);
  await checkLevel(p,'customer2',true,true);
  now=Date.UTC(2027,2,10,1);
  year++;
  assert.equal((await sale()).status,204);
  await checkLevel(p,'customer2',false,true);
  assert.match((await hit(store+'order/'+paypal,p.cookie)).body,/2028/);
  if (levels) {
    await adminRefund(paypal,'SALE1','12.50');
    console.log('通过：Stripe 部分退款异步确认后停续费、重复通知与失败重试、PayPal 退清后取消订阅');
  } else assert.equal((await cancel(paypal,p.cookie)).status,303);
  assert.equal(cancelCount,2);
  assert.equal((await ppHook('PAYMENT.SALE.REFUNDED',{sale_id:'SALE1'})).status,204);
  await checkLevel(p,null,false,false);
  assert.equal((await hit(store+'download/'+paypal,p.cookie)).status,403);
  assert.equal(new Set(emails.map(e=>e.key)).size,4);
  console.log('通过：Stripe 月付、PayPal 年付、续费确认与取消、过期与退款、邮件失败重试去重、2.5 MB 文件及断点续传');
}
