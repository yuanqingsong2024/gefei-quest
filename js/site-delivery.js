/* The private catalog is created only on explicit server ZIP download, never for static publishing. */
(function(global) {
  const currencies = ['USD','EUR','GBP','HKD','CAD','AUD'];
  const fileLimit = 524288;
  const value = input => typeof input === 'string' ? input : '';
  function read(source) {
    const f = source?.file;
    const file = f && typeof f.name === 'string' && /^[^/\\\x00-\x1f]{1,180}$/.test(f.name) &&
      typeof f.data === 'string' && f.data.length <= Math.ceil(fileLimit/3)*4 && /^[A-Za-z0-9+/]+=*$/.test(f.data)
      ? {name:f.name,data:f.data} : null;
    return {auto:source?.auto === true,sku:value(source?.sku),amount:value(source?.amount),
      currency:source?.currency ?? 'USD',text:value(source?.text),file,
      emailDelivery:source?.emailDelivery === true,largeFile:source?.largeFile === true,asset:value(source?.asset),
      membership:source?.membership === true,interval:source?.interval === 'year' ? 'year' : 'month'};
  }
  function validation(d) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(d.sku)) return {field:'sku',error:'商品编号请用 1–40 位小写字母、数字或中划线。'};
    if (!currencies.includes(d.currency) || !/^\d{1,6}(\.\d{1,2})?$/.test(d.amount) || Number(d.amount) < 1)
      return {field:currencies.includes(d.currency)?'amount':'currency',error:'金额须在 1 到 999999.99 之间，最多两位小数。'};
    if (d.largeFile && !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,119}$/u.test(d.asset))
      return {field:'asset',error:'请填服务器上的文件名，最多 120 字，不含目录、网址或特殊符号。'};
    if (!d.largeFile && !d.text.trim() && !d.file) return {field:'text',error:'请填写付费正文或上传一份数字商品。'};
    return {error:''};
  }
  function fields(d,esc,provider) {
    const toggle = (key,label,note) => `<label class="offer-toggle fld-wide"><input type="checkbox" data-delivery-option="${key}"${d[key] ? ' checked' : ''}><span>${label}<small>${note}</small></span></label>`;
    return `<label class="fld"><span>商品编号（同平台内唯一）</span><input data-offer-field="sku" maxlength="40" placeholder="pro-guide" value="${esc(d.sku)}"></label>
      <label class="fld"><span>收款币种</span><select data-offer-field="currency">${currencies.map(c=>'<option'+(d.currency === c ? ' selected' : '')+'>'+c+'</option>').join('')}</select></label>
      ${toggle('membership','会员订阅自动续费','买家确认后按周期扣款，可取消续费')}
      ${d.membership ? `<label class="fld"><span>扣款周期</span><select data-offer-field="interval"><option value="month">每月</option><option value="year"${d.interval === 'year' ? ' selected' : ''}>每年</option></select></label>` : ''}
      <label class="fld${d.membership ? '' : ' fld-wide'}"><span>${d.membership ? '每期收款金额' : '实际收款金额 · 一次性付款'}</span><input data-offer-field="amount" inputmode="decimal" placeholder="19.90" value="${esc(d.amount)}"></label>
      ${d.membership ? '<p class="hint fld-wide">取消续费后可使用至已付费期末。关闭此开关不会取消平台上的已有订阅。'+(provider === 'paypal' ? '请在服务器配置金额和周期一致的 PayPal 固定价格计划 ID。' : 'Stripe 将按此金额和周期创建订阅。')+'</p>' : ''}
      <label class="fld fld-wide"><span>付款后解锁的正文（纯文本）</span><textarea data-offer-field="text" rows="5" maxlength="30000" placeholder="例如完整教程、使用说明。无附件时也可下载为 TXT。">${esc(d.text)}</textarea></label>
      ${toggle('emailDelivery','邮件自动发货','通过 Resend 向付款邮箱发送领取入口和私人恢复码')}
      ${toggle('largeFile','大文件下载','使用服务器私有文件，支持断点续传')}
      ${d.largeFile ? `<label class="fld fld-wide"><span>私有目录中的文件名</span><input data-offer-field="asset" maxlength="120" placeholder="course-v1.zip" value="${esc(d.asset)}"><small>将同名文件单独上传到服务器 DOWNLOAD_DIR。文件不进入草稿或 ZIP，旧附件暂时停用。</small></label>` :
      `<div class="fld fld-wide"><label class="fld"><span>数字商品附件（选填，最多 512 KB）</span><input type="file" data-delivery-file></label>
        ${d.file ? '<div class="offer-result"><span>'+esc(d.file.name)+'</span><button type="button" class="btn btn-sm" data-delivery-clear>移除附件</button></div>' : ''}
        <small data-file-status aria-live="polite"></small></div>`}
      <p class="hint fld-wide">正文和内嵌附件保存在本机草稿、存档备份和私有部署包中。请勿公开这些文件。需 Node.js、持久磁盘与 HTTPS，部署时再设置商户密钥和 Webhook。</p>`;
  }
  async function upload(file) {
    if (!file.size || file.size > fileLimit || file.name.length > 180 || /[/\\\x00-\x1f]/.test(file.name))
      throw new Error('请使用文件名不超过 180 字、大小不超过 512 KB 的非空文件。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let data = '';
    for (let i=0;i<bytes.length;i+=8192) data += String.fromCharCode(...bytes.subarray(i,i+8192));
    return {name:file.name,data:btoa(data)};
  }
  function bundle(g,pages) {
    const products = g.design.offers.published.filter(o=>o.auto).map(o=>({
      key:o.key,provider:o.kind,title:o.title,description:o.description,minor:o.minor,
      currency:o.currency,text:o.text,file:o.largeFile ? null : o.file,
      ...(o.emailDelivery ? {emailDelivery:true} : {}),
      ...(o.largeFile ? {asset:o.asset} : {}),
      ...(o.membership ? {interval:o.interval,...(o.kind === 'paypal' ?
        {planEnv:'PAYPAL_PLAN_'+o.sku.toUpperCase().replace(/-/g,'_')} : {})} : {})
    }));
    const catalog = {base:g.base,brand:g.design.brand.trim(),color:g.design.color,products,files:pages.map(p=>p.name)};
    const admin=g.design.offers.admin;
    const operations=admin && ['refunds','resend','coupons','levels','income'].some(k=>admin[k]);
    if (operations) catalog.operations=true;
    const googleReports=admin && (admin.ga4Sync || admin.gscSync);
    const sync=admin && (googleReports || admin.adsenseSync || admin.awinSync);
    if (admin?.insights) {
      catalog.insightTools=g.design.items.map(({tool,label,seo})=>({
        id:tool.id,label,path:g.design.paged?seo.path:g.design.multi?null:'',
        title:g.design.paged?seo.title:g.title,
        offers:[...new Set(g.design.offers.published.filter(o=>['all','tools',tool.id].includes(o.scope)).map(o=>o.auto?'store':o.kind))]
      }));
    }
    if (admin?.publishing) {
      catalog.editor={homeTitle:g.title,homeDesc:g.desc,pages:g.design.items.map(({tool,content,seo,label})=>({
        id:tool.id,h1:seo?label:g.h1,keyword:tool.keyword,guide:tool.guide,
        initial:{title:seo?seo.title:g.title,desc:seo?seo.desc:g.desc,steps:content.steps,faq:content.faq}
      }))};
    }
    if (admin?.ga4Sync) catalog.toolNames=Object.fromEntries(g.design.items.map(item=>[item.tool.id,item.label]));
    const providers = new Set(products.map(p=>p.provider));
    const settings = ['PAYMENT_MODE=sandbox','DATA_DIR=./data','PORT=3000'];
    const instructions = [];
    if (admin) {
      catalog.admin=admin;
      settings.push('ADMIN_PASSWORD=');
      instructions.push(`网站管理后台
${g.base}_store/admin
在管理登录页只需输入管理员密码。仅在服务器设置 ADMIN_PASSWORD，使用密码管理器生成至少 16 位的独立随机密码。重启会退出管理员会话。请在反向代理限制登录、注册和后台请求频率，尽量限制后台来源。仅允许可信代码运行在本站域名，付款和账号页面禁止缓存。
${admin.accounts ? '用户可在 '+g.base+'_store/account 注册、登录、修改密码和关联当前浏览器的订单。请提前在账号页生成并保管一次性密码重置码，它与订单恢复码分开使用。' : '未开放用户注册登录。'}
后台只管理本站订单。订单暂停访问、冻结账号和商品下架都不会取消续费或发起退款。需在支付平台处理资金和存量订阅。请保护并备份 DATA_DIR，切换付款模式会切换数据库。
商品管理启用时，后台编辑优先于部署包中的同编号商品，历史订单始终保留购买时的版本。新增商品在 Shop 展示，支持已配置收款平台的一次性文字商品。原有订阅价格、附件和交付方式请在生成器用新商品编号配置。变更前请先备份。
订单按核实收款的 UTC 时间和原币种统计。每笔续费只计一次，已核实的部分退款按原收款日扣除实际退款额，争议、撤销或金额不明的退款暂扣整笔。外部付款链接、税费和平台费用不计入。历史续费可能缺少核实日期，请以平台账单为准。`);
      if (admin.refunds) instructions.push(`订单退款
仅在已核实的交易下提交原路退款。先在沙盒验证退款权限、回调和退款状态查询。正式环境重新输入管理密码并提交后会动用真实资金。订阅的各期付款独立处理，默认继续续费。Stripe 使用 PaymentIntent，PayPal 使用支持 Payments v2 退款的交易 ID。争议、平台不支持的交易和状态不明的请求，请先到支付平台核对。服务每 5 分钟复查已有平台编号的处理中退款。切勿重复提交。`);
      if (admin.partialRefunds) instructions.push('部分退款按每笔实际收款的剩余可退金额限制，最多两位小数。部分退款保留访问，退清后暂停该笔或该期访问。处理中或结果不明时禁止重复提交。请勿同时在平台操作同一交易。');
      if (admin.cancelAfterRefund) instructions.push('在订阅退款表单单独勾选停止续费。平台确认本次退款成功后，Stripe 设为期末终止，PayPal 取消后续扣款。部分退款也可勾选。失败时在订单中单独重试停续费，勿重复退款。停续费不会退回其他期次。');
      if (admin.resend) instructions.push('手动补发使用 Resend。仅对已付款且仍有领取权限的订单开放。向支付平台核实当前交易及付款邮箱，不接受自填收件人。待发任务会优先重试，补发间隔至少一分钟。');
      if (admin.coupons) instructions.push('优惠码适用于全站或指定的一次性商品。减免 1% 至 90%，折后最低 1 个货币单位。有效期截至所选日期的 UTC 当日结束。停用不影响已生成的平台结账单。');
      if (admin.levels) instructions.push('在「等级与权限」设置 1 至 99 级，关联订阅或在「会员管理」指定等级和有效期。以有效等级的最高值为准。会员可在 My account 领取对应的一次性商品。须以登录账号购买订阅或主动关联原购买浏览器的订单。恢复码不转移账号等级。');
      if (admin.income) instructions.push('在「广告与联盟」录入结算记录或粘贴表格。每行依次为 UTC 日期、广告或联盟推广、渠道、结算编号、三位币种、金额。以制表符或英文逗号分列，不含表头。最多 500 行。相同来源、渠道和结算编号不能重复导入。按原币种汇总。已自动同步的收入请勿重复录入。');
    }
    if (sync) settings.push('SYNC_IN_SANDBOX=false');
    if (admin?.analytics) instructions.push('流量与转化报表位于 '+g.base+'_store/admin/analytics 。仅管理员可访问。');
    if (admin?.insights) instructions.push(`优化建议
${g.base}_store/admin/insights
读取已启用的流量、搜索与转化数据，自动生成工具和关键词建议。无额外 AI 服务或密钥。升级后请先在「流量与转化」刷新 Google 报表，获取页面浏览和搜索词对应网址。单页工具箱共用网址，无法分摊各工具的浏览和搜索词。
若同时开启转化统计，访客同意后将首次成功使用的工具编号与该次访问关联，计入此后创建的本站验单订单。使用单独的同意选项版本，旧访问不回填。撤回时删除当前访问关联。工具编号关联与访问一起保留最多约 35 天，需在隐私说明中披露。结果反映关联，不能证明购买原因。建议不会改页、发布或收费。`);
    if (admin?.reports) {
      settings.push('OPS_EMAIL=');
      instructions.push(`运营报告与邮件通知
${g.base}_store/admin/tasks?reports=1
仅管理员可查看。常驻单实例 Node 与持久化 DATA_DIR。新站各项默认关闭，按 UTC 时间检查，重启补最近一个完整周期。周一为周首，月报按自然月。接入 Search Console 时报告截至前三天，否则截至昨天。Google 按资源时区取数，额外占用报表配额。收入按现有账本汇总，分币种核算。下降提醒比较昨日与上周同日的 GA4 会话和已核实订单净收款，广告、佣金不参与报警。
仅查看站内报告无需邮件配置。如需邮件，在 Resend 验证域名，设置 RESEND_API_KEY、纯邮箱 MAIL_FROM。正式环境 OPS_EMAIL 填运营人员邮箱，沙盒只发 MAIL_TEST_TO，依然会调用真实服务并可能收费。请勿使用顾客邮箱。邮件含运营摘要和后台链接，按需开启并核对投递记录。仅后台保留搜索词明细。切换环境或移除模块前请关闭通知，数据库和备份请妥善保管。`);
    }
    if (admin?.automation) instructions.push(`定时优化与复盘
${g.base}_store/admin/tasks?automation=1
各项默认关闭。使用单实例、常驻 Node 进程与持久化 DATA_DIR，校准服务器时间。后台时间均为 UTC，每分钟检查到期预约，重启后最多补发迟到 30 分钟的已确认预约。请在后台先取消预约或关闭定时发布，再移除模块。每日分析使用已有同步报表。启用定时 AI 将向已配置的服务商发送符合条件的搜索词、工具页内容和汇总指标，可能产生费用，每日最多 5 项，不自动批准或发布。请检查数据授权与运行记录。
复盘按上线前后各 28 天的汇总数据比较。自动回滚只保护启用后由本后台发布且仍在线的独立工具版本，样本不足、换版或报表缺失时保留页面。可在版本记录预览并恢复。`);
    if (admin?.seoAI || admin?.reportAI || admin?.roi) settings.push('SEO_AI_BASE_URL=https://api.openai.com/v1','SEO_AI_MODEL=','SEO_AI_API_KEY=','SEO_AI_IN_SANDBOX=false');
    if (admin?.reportAI) instructions.push(`AI 运营分析与优化任务
在服务器设置可信 HTTPS 的 SEO_AI_BASE_URL、SEO_AI_MODEL、SEO_AI_API_KEY。接口需兼容 /chat/completions 非流式 JSON 文本。与 AI 草稿共用配置，沙盒默认禁用，显式设置 SEO_AI_IN_SANDBOX=true 会产生真实请求并可能计费。
在「运营报告与邮件通知」中生成新报告，按前一天、上一周或上个自然月对比。两期数据会增加 Google 查询配额。可单次确认分析，或分别授权定时报告自动分析和自动创建待办。仅发送汇总指标（含分币种收入）、工具编号与代号化搜索词的指标。请核对服务商授权及隐私要求。每期最多三条建议，原因是待验证假设，任务不会自动发布。中断或失败时查看原报告，按需手动重试。`);
    if (admin?.seoAI) {
      instructions.push(`AI 批量生成与审核
在服务器私有环境设置 SEO_AI_BASE_URL（可信 HTTPS 接口根地址）、SEO_AI_MODEL 和 SEO_AI_API_KEY。使用 OpenAI 兼容的 /chat/completions 接口，模型需支持非流式文本、max_tokens 和 JSON 输出。不要在公开网页或仓库内保存密钥。沙盒默认禁止请求，显式设置 SEO_AI_IN_SANDBOX=true 后也会发送数据并可能付费。
在优化任务中心进入「AI 批量生成」，每批最多选 5 项。确认前核对所选搜索词、汇总数据、现有文案和自己提供的匿名需求能否发送给服务商。不会发送访客工具输入、订单或管理员备注。请按当地要求披露数据处理方式。每项单独请求，失败后可重新选择，服务重启不会自动重试扣费。
核对每篇的功能描述、示例、搜索意图和问答，可编辑、通过或退回。修改后需重新审核。确认后一次发布选中的已通过页面，每个网址一次仅能发布一份。草稿有效期 7 天。回滚请在版本记录中按工具分别操作。未配置 AI 时仍可使用本地模板。`);
    }
    if (admin?.publishing) instructions.push(`内容发布与回滚
管理员从任务生成英文草稿，核对搜索摘要、页面简介、教程和问答。未匹配到唯一工具的关键词须先指定目标。单页工具箱的标题和描述全站共用。编辑后先更新预览，再勾选确认并发布。发布会记录上线、锁定统计基线。可在任务中心的「版本记录」预览并回滚。仅更新本机 Node 服务输出，不修改代码仓库或静态文件。请将全部网址交给此服务，关闭 HTML 缓存。
版本和任务一起保存在 DATA_DIR，换包时保留并备份。相同站点、工具和路径优先展示后台已发布内容。关闭发布模块或更换路径会恢复导出包内容，历史保留在原数据库。`);
    if (admin?.roi) instructions.push(`投入产出比与 AI 调整计划
${g.base}_store/admin/tasks?plan=1
先开启优先级与效果跟踪，再选择本地 ROI、AI 调分、自动调整计划。三项默认关闭。可在任务详情登记实际成本，或按需启用自动记账。ROI =（28 天收入增量 − 实际总成本）÷ 实际总成本，仅供观察，不能证明因果。无成本或收入数据时不计算财务 ROI。
本地计算无需密钥。AI 复用服务端 SEO_AI_BASE_URL、SEO_AI_MODEL、SEO_AI_API_KEY，接口须兼容 /chat/completions 非流式 JSON 文本，沙盒额外要求 SEO_AI_IN_SANDBOX=true。仅发送分组汇总，可能产生费用。历史样本变化后按 UTC 每日最多调用一次。模型或接口变更须重新授权。AI 最多调整 10 分，仅重排未开始的工作，不修改时间和总预算，不触发发布。`);
    if (admin?.costs) instructions.push(`自动记账与 AI 预算分配
在计划设置启用排序、跟踪、本地 ROI 和任务账本。自动计时、AI 费用、支出导入、预算分配均默认关闭。开始处理时按当时时薪计时。离开时暂停，关浏览器仍计时。切换、搁置或上线时停止。旧任务不回填计时，手动总额优先。
SEO 草稿记入任务。全站分析记为公共费用。优先使用 usage.cost 数字和一致的 usage.currency。可配置每百万输入、输出及缓存 token 单价。估算或缺失的费用需核对，确认后才用于自动 ROI。
外部记账工具可向私有 DATA_DIR/expenses-sandbox.jsonl（正式为 expenses-live.jsonl）写入每行一笔的账单。最大 1 MB，刷新和后台每 15 分钟核对，按 id 去重。示例
{"id":"invoice-001","task":"替换为任务账本中的完整编号","cycle":1,"currency":"USD","amount":25.5,"label":"外包校对"}
AI 预算分配还需开启 AI 调分和重排计划。按净收益和回报分配剩余额度，未分配部分用于其他任务。只用于制定计划，不执行付款。`);
    if (admin?.portfolio) {
      settings.push('PORTFOLIO_ID=','PORTFOLIO_PEERS=','PORTFOLIO_HUB=','PORTFOLIO_KEY=');
      instructions.push(`多网站统一管理（默认关闭）
每个网站使用独立的 DATA_DIR。保留站点原有数据卷，选择一站作为中心。各站 PORTFOLIO_ID 使用 1 到 32 位小写字母、数字、下划线或短横线，以字母开头。分站与中心使用同一环境，校准系统时间。
中心只填 PORTFOLIO_ID 和 PORTFOLIO_PEERS，后者为 JSON 对象，例如 {"east":"替换为独立随机密钥","west":"替换为另一把随机密钥"}，最多 20 个分站。每站单独生成密钥，可用 openssl rand -hex 32，放在服务端私有环境变量里。不要提交、复用或放进网页。
分站只填 PORTFOLIO_ID、PORTFOLIO_KEY（对应密钥）、PORTFOLIO_HUB（中心网站 HTTPS 根地址，含部署子目录，例如 https://example.com/tools/）。反代需允许 POST 到中心站点下的 _store/portfolio/sync，禁止缓存和重定向。
重启后先在各站优化计划中开启排序，确认币种和成本记录，再到「多站总览」先中心后分站启用同步，点击立即同步检查。每 15 分钟自动更新。知识库的分享、接收开关分别控制策略摘要。站点仅交换汇总与授权候选，不同步订单、访客、用户、原始查询或登录权限。
先核对各站 28 日数据，再选择是否接受分配。中心开启 AI 分配需配置 SEO_AI 模型及每日总额，所有参与站需启用每日计划、跟踪、ROI、成本、AI 计费、预算上限和自动止损。中心等待全部分站数据有效后每天最多调用一次。仅按中心币种分配给正收益站点。无额度的参与站暂停新投入，中心分析费用另记中心账本。跨日重置，关闭分站接收可恢复本地计划。更换配置后需重新授权。`);
    }
    if (admin?.growth) {
      instructions.push(`多站盈利分析与运营报告（默认关闭）
中心和分站均在「多站总览」设置。先逐站分享最近两个完整 7 日的流量、收入与优化成本。GA4 每天额外读取两期报表。分站另行勾选是否允许匿名周数据用于中心 AI 分析。中心可启用按币种汇总的跨站日报（保留 90 日）和异常预警。流量与收入降幅、成本涨幅默认 30%，每天每站同类提醒一次。邮件需另行开启运营报告并在中心订阅跨站通知。
AI 盈利分析每天最多额外调用一次，使用中心模型、计费及本地止损。动态预算须同时开启 AI 分析和每日分配。优先近 28 日回报高、近期仍在盈利的站点，总额不能突破已批准额度。分析失败跳过增长评分。修改设置后当天已生成的分配不会重新签发。
开启亏损暂停后，两个不重叠的 7 日周期均达到成本门槛且持续亏损时，暂停该站新增优化投入。仅对同币种且接受分配的站点生效，分站下次成功同步时执行。网站访问、收款和履约继续运行。可在中心解除并观察 7 天。`);
    }
    if (admin?.recovery) {
      instructions.push(`亏损站点复盘与小额复测（默认关闭）
先更新中心和参试分站。中心打开每日分配、AI 盈利分析、连续亏损暂停和自动复盘。分站启用统一分配、周趋势与 AI 授权。可先只复盘。等各站当日数据齐备后，每天最多额外调用一次中心模型，处理最多 6 站，仅发送匿名指标和任务类别。
要试验时，中心开启小额复测，分站同意接收。单站默认上限 5 个计划币种单位，复测池占用日总额的默认 10%，最高 20%。双方上限和当地预算同时生效。每次暂停只试一次。指定任务须在签发当日 UTC 结束前执行并记录上线，核实实付成本。不会自动付款或因复盘自动发布。
观察次日起 7 个完整日，按观察期收入减去上线日及观察期的站点优化成本后计算净 ROI。默认目标 20%。只有在签发前已授权自动恢复、确认盈利、任务未超支且达标后，才恢复常规分配资格。近期 28 日仍亏损时可临时依据试验结果参与 7 天分配。未达标或未上线不再追加，费用缺失时暂停，28 天内可补账。请勿在试验期间重新保存授权或计划。`);
    }
    if (admin?.experiments) {
      instructions.push(`跨站新策略试验与推广（默认关闭）
在多站总览开启跨站知识库、AI 总结和匹配，再开启新策略发现。各参试站需允许统一分配、周趋势、AI 评估、限额复测、贡献结果、接收推荐和参与新策略。每天至多额外调用一次中心模型，按匿名运营汇总和候选类别提出建议。试投、推广和各站接收推广需分别授权。试投还需开启每日分配、盈利分析及连续亏损暂停。
每天最多一站。默认上限为日总额的 5% 且不超过 3 个计划币种单位，沿用各站复测和本地预算限制。在签发当天按步骤操作，在指定待办记录上线，回到多站总览确认按方案上线，核对实际成本。不会自动付款或发布。次日起观察 7 个完整 UTC 日，期间不再给该站分配投入。
按前后 7 日收入差扣除上线日及后 7 日优化成本，再除以该成本。默认至少 2 个不同站点分别达标 30% 才逐站推广。仅匹配同币种、工具、布局、变现和指标。每站最多一轮，超支、未达标或未确认即停止，缺账暂停。可手动停投，分站在下次同步或当日额度到期时生效。收入变化不能证明因果。`);
    }
    if (admin?.playbook) {
      instructions.push(`跨网站运营策略知识库（默认关闭）
中心和参试站都需升级 Node 包，保留各站原有私有数据目录。在多站总览里先启用中心建库。各站启用周趋势、AI 评估授权，再独立勾选贡献新复测结果或接收推荐。贡献需先开启接收复测。中心本站也须单独授权。请在开始新一轮复测前完成设置，避免重新授权导致原复测失效。
仅收录已实际执行、观察期完整、账单已确认且有站点特征的复测，旧版资料保留。默认 2 次全部达标后推荐，按工具、布局、主要变现方式和币种严格匹配。亏损或超支将阻止同类复测，管理员可以排除未按方案执行的样本并重新纳入。不会改变原预算上限或发布权限。
AI 总结、匹配需单独开启，每个 UTC 日最多额外发起一次中心模型请求。中心按站点角色核算匿名经营汇总。各站只会从知识库收到适用策略类别、网站特征和样本数。关闭贡献后请完成一次同步，过期来源将被排除。`);
    }
    if (admin?.discovery) {
      settings.push('STRATEGY_POOL_DIR=');
      instructions.push(`AI 策略发现与多站共享
各项默认关闭。在优化计划中启用知识库，按需开启 AI 发现、AI 匹配、分享本站或接收其他站点。AI 需单独授权模型，开启计费和止损，每个 UTC 日最多一次合并分析。新策略需审核后才可参与后续复测，复用与自动复测开关仍独立生效。
同一主机的可信站点可将 STRATEGY_POOL_DIR 设成同一个私有可写绝对目录，容器挂载同一台主机上的本地卷。不要使用网络文件系统或公开目录。每站 DATA_DIR 仍独立。另可通过后台复制、导入可信站点的摘要，跨主机无需共享磁盘。
共享样本数、达标与亏损次数、ROI、策略代号及工具和页面类型。不同币种与环境隔离。关闭分享会撤回当前目录的自动快照，换目录或移除模块前请先关闭分享。外部已复制的摘要需在接收方移除，30 天后停止采用。`);
    }
    if (admin?.strategies) instructions.push(`优化策略知识库
在优化计划中开启低收益复盘，再分别选择自动总结、复用和允许 AI 参考。仅总结不会生成新任务或请求 AI。首次开启会回看可核对的历史复测。按实际执行情况在来源任务中排除不符的样本。
复用仅影响后续方案，不提高预算。若同场景的候选都需避开，暂停分配该项。AI 参考需单独核对服务商并授权，相应 AI 功能仍须按需开启，沿用原有计费与审核规则。`);
    if (admin?.trials) instructions.push(`低收益复盘与小额复测
在优化计划中开启预算上限、暂停低收益待办、自动复盘。小额复测还需启用止损。单独勾选自动恢复、AI 复盘。全部默认关闭。每轮最多一次 AI 分析，仅发送汇总指标，需记录 AI 费用。
每站同时只分配一轮，从日、周、月余额预留，不自动付款。按任务中的改进方案执行后记录上线。按新一轮前后各 28 天的收入增量和核实成本计算净 ROI。缺数据、归因重叠时不放行。达到目标可自动恢复原待办，超支或轮次耗尽则停止。搁置复测可提前结束。外部费用与计时仍需自行控制。`);
    if (admin?.limits) instructions.push(`预算上限、预警与自动止损
默认关闭。在优化计划中启用任务账本、预算上限与提醒。日上限沿用每日总预算，周和月单独填写，0 表示不新增投入。按 UTC 日期、周一、自然月重置。同币种分别计入工时、任务与公共 AI 费用和其他支出。手动总额替代明细，计入上线日。
开启止损后，任一周期额度用完将阻止新开工、继续计时、AI 调用及预约发布。已开始的工作、已发起请求和外部支出仍会产生成本。被拦截的预约需重新预约。启用止损时调用 AI 必须开启 AI 费用记录并留出单次预留金额。请同时配置服务商限额。
可按同类实际 ROI 暂停低收益待办或优先安排高收益待办。样本不足时不自动暂停。可手动恢复，恢复不绕过预算限制。AI 调整预算需单独授权。已配置运营报告和邮件服务时可订阅成本预警。`);
    if (admin?.planner) instructions.push(`任务优先级与优化计划
${g.base}_store/admin/tasks?plan=1
各项默认关闭。启用排序后先核对币种、时薪和预算。可选每日计划、每周计划及效果跟踪。按 UTC 日期和周一划分，使用单实例常驻 Node 服务及持久化 DATA_DIR。在任务详情调整预估，记录上线时锁定。计划使用现有报表和本地计算，无须 AI 密钥。预测仅供安排工作，按实际数据复盘，不应把多项任务的全站变化相加。不会自动执行任务或发布。`);
    if (admin?.tasks) instructions.push(`优化任务中心
${g.base}_store/admin/tasks
同步后自动整理重点建议，每 15 分钟及打开时检查。开始处理后，请自行修改网站并部署，当天点击「记录上线」锁定基线。跳过上线当日，以后续首份符合条件的 28 天报表复盘。Google 报表按来源日历，本站按 UTC，通常约 29 至 32 天可比。未启用、无样本或资源变化时无法完整比较。保持服务运行和数据源一致。任务、备注、关键词及汇总快照长期存放在服务端数据库，升级请保留并备份 /data，避免在备注填写个人信息。关闭入口不会删除历史。`);
    if (admin?.conversion) instructions.push('付费转化按同意统计的本站访问计算，30 分钟无活动后算新访问。访问与结账用短期 Cookie 关联，服务器保留 35 天匿名访问编号摘要和订单关联，撤回时删除当前访问关联。一次访问不论下几单、续费几次，已验单付款最多计一次。付费转化率保留已退款的成交。收入转化率只计算扣除退款、撤销与争议后首笔收款仍有余额的访问。外部收款链接、广告和佣金不计入。请在隐私政策中说明上述处理并限制 /_store/visit 请求频率。');
    if (g.design.analytics.measurement) instructions.push('GA4 衡量 ID 已写入公开工具页。仅在正式 HTTPS 地址、非嵌入窗口、访客同意后加载。请在 GA4 网页数据流中关闭不需要的增强型衡量，尤其是表单、站内搜索、文件下载与历史记录监听，避免采集输入和重复浏览。上线后用实时报告核对 page_view 及 tool_use_ 开头的事件。沙盒使用单独的测试数据流。');
    if (g.design.analytics.verification) instructions.push('首页已包含 Google Search Console 验证标签。请在网址前缀资源完成验证并提交 '+g.base+'sitemap.xml 。');
    if (googleReports) {
      settings.push('REPORT_CLIENT_ID=','REPORT_CLIENT_SECRET=','REPORT_REFRESH_TOKEN=');
      instructions.push(`Google 只读报表
在 Google Cloud 启用下列对应 API，创建 OAuth Web 客户端并登记回调网址。用有读取权限的账号一次性授予所选只读范围，使用 access_type=offline 获取刷新令牌，在服务器配置 REPORT_CLIENT_ID、REPORT_CLIENT_SECRET、REPORT_REFRESH_TOKEN。上线前检查 OAuth 发布状态与令牌有效期，授权范围变化时重新取得令牌。
https://developers.google.com/identity/protocols/oauth2/web-server#offline
正式模式启动时检查，每天同步一次，也可在后台手动刷新。沙盒默认不拉取 Google 报表，明确设置 SYNC_IN_SANDBOX=true 会读取真实数据。该开关不控制公开页的 GA4 标签。失败保留上次成功快照。更换资源后请手动刷新。`);
      if (admin.ga4Sync) {
        settings.push('GA4_PROPERTY_ID=');
        instructions.push(`Google Analytics Data API · https://www.googleapis.com/auth/analytics.readonly
GA4_PROPERTY_ID 填 GA4 媒体资源的数字 ID，确认包含对应的 G- 网站数据流。按主机名和目录过滤，查询截至昨日的 28 天，报表按媒体资源时区。若使用现有采集脚本，工具成功事件名须为 tool_use_ 加工具编号。新数据可能延迟。
https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport`);
      }
      if (admin.gscSync) {
        settings.push('GSC_SITE_URL='+g.base);
        instructions.push(`Google Search Console API · https://www.googleapis.com/auth/webmasters.readonly
GSC_SITE_URL 填已验证的网址前缀（含末尾 /）或 sc-domain:example.com，必须覆盖本站。统计限定在本站 HTTPS 目录。读取截至 3 天前的 28 天网页搜索最终数据，按太平洋时区统计，隐私过滤可能隐藏部分搜索词。
https://developers.google.com/webmaster-tools/v1/searchanalytics/query`);
      }
    }
    if (admin?.adsenseSync || admin?.awinSync) {
      instructions.push(`收入同步
只在服务器设置凭据，配置后重启单实例服务。正式模式启动时检查并约每 24 小时刷新截至昨日的 30 天数据。沙盒默认不联网读取收入，明确设置 SYNC_IN_SANDBOX=true 后也会读取真实报表，数据保存到沙盒库。请在「广告与联盟」查看状态或手动刷新。失败保留旧数据，成功后按渠道替换对应日期范围。更早的账单变更或停机超过 30 天的缺口需另行核对。切换账号或统计范围请使用单独的 DATA_DIR，防止混入历史数据。手工记录独立保留，勿重复录入同一来源和期间。`);
      if (admin.adsenseSync) {
        settings.push('ADSENSE_ACCOUNT=','ADSENSE_DOMAIN='+new URL(g.base).hostname,'ADSENSE_CLIENT_ID=','ADSENSE_CLIENT_SECRET=','ADSENSE_REFRESH_TOKEN=');
        instructions.push(`Google AdSense Management API v2
在 Google Cloud 启用 AdSense Management API，创建 OAuth 客户端。使用有报表权限的 Google 账号授予离线只读权限 https://www.googleapis.com/auth/adsense.readonly 并保存刷新令牌。上线前完成 OAuth 应用发布配置，测试模式令牌可能过期。ADSENSE_ACCOUNT 填 pub- 后跟 16 位数字，ADSENSE_DOMAIN 填 AdSense 中已验证的站点域名（如 example.com，无协议和路径）。按账户报告日期和币种读取预估收入，可能与最终结算不同。此开关与前台自动广告独立。
https://developers.google.com/adsense/management/reference/rest/v2/accounts.reports/generate
https://developers.google.com/identity/protocols/oauth2/web-server#offline`);
      }
      if (admin.awinSync) {
        settings.push('AWIN_PUBLISHER_ID=','AWIN_TOKEN=');
        instructions.push(`Awin
填写数字发布商 ID 和有该账号交易读取权限的 API 令牌。读取该发布商整个账号的已批准佣金，按 UTC 审核日期和佣金币种入账，不等同于已打款。多个网站共用账号时请勿重复汇总。
https://help.awin.com/apidocs/api-authentication
https://help.awin.com/apidocs/returns-a-list-of-transactions-for-a-given-publisher`);
      }
    }
    if (providers.has('stripe')) {
      settings.push('STRIPE_SECRET_KEY=','STRIPE_WEBHOOK_SECRET=');
      instructions.push(`Stripe
在 Stripe 创建 Webhook，接收完整事件（snapshot）。地址
${g.base}_store/hooks/stripe
订阅 checkout.session.completed、checkout.session.async_payment_succeeded、charge.refunded、charge.dispute.created。
STRIPE_SECRET_KEY 使用对应环境的 sk_test_ 或 sk_live_ 密钥，STRIPE_WEBHOOK_SECRET 使用此端点的 whsec_ 签名密钥。使用 Stripe Checkout，不要填 Payment Link。`);
      if (admin?.refunds) instructions.push('Stripe 退款还需订阅 refund.created、refund.updated、refund.failed。');
      if (products.some(p=>p.provider==='stripe' && p.interval))
        instructions.push('Stripe 订阅还需订阅 invoice.paid、invoice.payment_failed、customer.subscription.created、customer.subscription.updated、customer.subscription.deleted。结账时直接创建按月或按年的固定价格订阅。请使用标准 Stripe Checkout 域名。');
    }
    if (providers.has('paypal')) {
      settings.push('PAYPAL_CLIENT_ID=','PAYPAL_CLIENT_SECRET=','PAYPAL_MERCHANT_ID=','PAYPAL_WEBHOOK_ID=');
      instructions.push(`PayPal
在同一个商户 REST 应用中配置 Webhook，地址
${g.base}_store/hooks/paypal
订阅 CHECKOUT.ORDER.APPROVED、PAYMENT.CAPTURE.COMPLETED、PAYMENT.CAPTURE.REFUNDED、PAYMENT.CAPTURE.REVERSED、CUSTOMER.DISPUTE.CREATED。
填写上述应用的 Client ID、Secret、收款商户 ID 和此端点的 Webhook ID。沙盒与正式环境分别设置。`);
    }
    const plans=products.filter(p=>p.planEnv);
    if (plans.length) {
      settings.push(...plans.map(p=>p.planEnv+'='));
      instructions.push(`PayPal 订阅还需订阅 PAYMENT.SALE.COMPLETED、PAYMENT.SALE.REFUNDED、PAYMENT.SALE.REVERSED、BILLING.SUBSCRIPTION.ACTIVATED、BILLING.SUBSCRIPTION.UPDATED、BILLING.SUBSCRIPTION.CANCELLED、BILLING.SUBSCRIPTION.SUSPENDED、BILLING.SUBSCRIPTION.EXPIRED、BILLING.SUBSCRIPTION.PAYMENT.FAILED。
在对应环境的 PayPal 商户下创建启用的无限期固定价格计划，单个常规周期，不设试用、数量选项、额外税费、开户费和欠费合并收取。将 P- 开头的计划 ID 写到以下环境变量，切换正式环境时一并更换。
${plans.map(p=>p.planEnv+'  '+p.title+' · '+p.currency+' '+(p.minor/100).toFixed(2)+' / '+p.interval).join('\n')}`);
    }
    if (products.some(p=>p.interval)) instructions.push(`会员期限按每次核实的到账周期计算。买家需勾选同意续费，可在 My purchases 打开订单并取消续费。续费失败不延长权限。请勿直接修改已有订阅的价格、套餐或周期。改价请新建商品及计划。下架、关开关或删除站点不会停止平台扣款！关站前请在平台核查和取消存量订阅。若继续服务已有会员，请保留原商户、订单服务、回调和商品文件。退款或争议后请在平台核对续费状态。上线前核对适用的税费、隐私、退款和自动续费告知要求。`);
    const orderMail=admin?.resend || products.some(p=>p.emailDelivery);
    if (orderMail || admin?.reports) settings.push('RESEND_API_KEY=','MAIL_FROM=','MAIL_TEST_TO=');
    if (orderMail) {
      instructions.push(`邮件交付
在 Resend 验证发信域名并创建发送密钥 RESEND_API_KEY，MAIL_FROM 填该域名下的纯邮箱。沙盒必须填受控测试邮箱 MAIL_TEST_TO，所有沙盒邮件只发给它，仍会调用真实邮件服务。正式模式按付款平台返回的邮箱发货。邮件包含购买记录入口和私人恢复码。每期成功付款发一次，失败时在 23 小时内自动重试。若平台未提供有效邮箱、邮件退信或重试用尽，顾客仍可在购买浏览器领取。查看服务器日志和 Resend 投递状态并核对订单后人工补发。恢复码和待发送邮箱保存在私有数据库中，请妥善保管。请在隐私政策中披露邮件服务商。`);
    }
    const assets=products.filter(p=>p.asset);
    if (assets.length) {
      settings.push('DOWNLOAD_DIR=./downloads');
      instructions.push(`大文件
单独把下列非空文件上传到服务器 DOWNLOAD_DIR 指定的私有目录，禁止放在 public/ 中。仅支持普通文件，不能用软链接。更新文件请更换文件名并保留旧版本。容器运行时在镜像名前添加 -e DOWNLOAD_DIR=/downloads -v /实际私有目录:/downloads:ro，确保 node 用户有读取权限。反向代理应转发 Range、If-Range、Content-Range 和 ETag，关闭文件缓冲及缓存。
${assets.map(p=>p.key+'  '+p.asset).join('\n')}`);
    }
    const guide = `私有部署包 · 请勿上传到静态空间、公开仓库或公开镜像库

1. 使用独立域名或可信同源环境。把整个目录部署到支持 Node.js 22.13+（推荐 24 LTS）、持久磁盘和 HTTPS 的单实例主机。反向代理 ${g.base} 的全部请求到 Node 端口，保留路径、请求体和签名头。禁止把项目根目录设置成静态目录，关闭 _store/ 的代理缓存，限制下单和回调请求频率。私有内容在 private/catalog.json 和订单数据库中，备份时加以保护。
2. 在服务端复制 .env.example 为 .env，按下文设置环境变量。先在解压目录运行 node --env-file=.env server.mjs --check，按提示补齐配置。检查只读取本机文件和环境变量，不写入数据库、不联网、不验证平台凭据。通过后运行 node --env-file=.env server.mjs。生产环境可用主机的环境变量管理并运行 node server.mjs。DATA_DIR 必须指向独立持久目录，更新时保留并备份，沙盒和正式订单分库。勿把密钥写入网页或提交仓库。
3. 容器部署也可使用 docker build -t tool-store . 以及 docker run --env-file .env -e DATA_DIR=/data -v store-data:/data -p 127.0.0.1:3000:3000 tool-store。镜像含付费内容，保持私有。前置 HTTPS 代理。
4. 沙盒请在限制访问的测试域名使用样例商品。先以 PAYMENT_MODE=sandbox 试单，测试跳转、关闭页面后回调、跨设备恢复、下载和退款撤权。测试通过后改为 live，换成正式凭据与对应端点配置并重启。单笔价格须符合平台和商户币种限制。网站地址更改后需重新导出和配置回调。

${instructions.join('\n\n')}

交付与售后
付款通过平台托管页完成，服务器查询确认后把数字商品放入 My purchases。支付浏览器通过安全 Cookie 领取。保存订单页的私人恢复码，换设备时在 ${g.base}_store/purchases 输入。恢复码等同访问权限，勿公开。Cookie 和恢复码均丢失时需联系卖家人工核对。
重复回调不会重复发货。退清、无法核对金额的退款、撤销或争议通知都会暂停此后的访问，已下载的副本无法收回。争议结案后是否恢复需人工处理。保留旧商品对应的商户配置、回调和服务，避免影响历史订单。
${g.design.offers.adsense.client ? '请将 public/ads.txt 合并到域名根目录的 ads.txt。' : ''}`;
    const bundleFiles = [
      ...pages.map(f=>({name:'public/'+f.name,text:f.text})),
      {name:'server.mjs',text:'await ('+global.QuestOrderServer.toString()+')();\n'},
      ...(admin ? [{name:'admin.mjs',text:'export default '+global.QuestSiteAdmin.toString()+'\n'}] : []),
      ...(admin?.seoAI || admin?.reportAI || admin?.roi ? [{name:'ai-client.mjs',text:'export default '+global.QuestAIClient.toString()+'\n'}] : []),
      ...(admin?.reportAI ? [{name:'report-ai.mjs',text:'import aiClient from "./ai-client.mjs";\nexport default '+global.QuestSiteReportAI.toString()+'\n'}] : []),
      ...(admin?.reports ? [{name:'reports.mjs',text:'export default '+global.QuestSiteReports.toString()+'\n'}] : []),
      ...(admin?.automation ? [{name:'automation.mjs',text:'export default '+global.QuestSiteAutomation.toString()+'\n'}] : []),
      ...(admin?.seoAI ? [{name:'ai-seo.mjs',text:'import aiClient from "./ai-client.mjs";\nexport default '+global.QuestSiteAISEO.toString()+'\n'}] : []),
      ...(admin?.publishing ? [{name:'publishing.mjs',text:'const pageBlocks='+global.QuestSiteTemplates.pageBlocks.toString()+';\nexport default '+global.QuestSitePublishing.toString()+'\n'}] : []),
      ...(admin?.discovery ? [{name:'discovery.mjs',text:'import aiClient from "./ai-client.mjs";\nimport {DatabaseSync} from "node:sqlite";\nimport {join} from "node:path";\nexport default '+global.QuestSiteDiscovery.toString()+'\n'}] : []),
      ...(admin?.portfolio ? [{name:'portfolio.mjs',text:'import aiClient from "./ai-client.mjs";\nimport {createHmac,timingSafeEqual} from "node:crypto";\nexport default '+global.QuestSitePortfolio.toString()+'\n'}] : []),
      ...(admin?.growth ? [{name:'growth.mjs',text:'export default '+global.QuestSiteGrowth.toString()+'\n'}] : []),
      ...(admin?.recovery ? [{name:'recovery.mjs',text:'export default '+global.QuestSiteRecovery.toString()+'\n'}] : []),
      ...(admin?.playbook ? [{name:'playbook.mjs',text:'export default '+global.QuestSitePlaybook.toString()+'\n'}] : []),
      ...(admin?.experiments ? [{name:'experiments.mjs',text:'export default '+global.QuestSiteExperiments.toString()+'\n'}] : []),
      ...(admin?.strategies ? [{name:'strategies.mjs',text:'import aiClient from "./ai-client.mjs";\nexport default '+global.QuestSiteStrategies.toString()+'\n'}] : []),
      ...(admin?.trials ? [{name:'trials.mjs',text:'import aiClient from "./ai-client.mjs";\nexport default '+global.QuestSiteTrials.toString()+'\n'}] : []),
      ...(admin?.limits ? [{name:'limits.mjs',text:'export default '+global.QuestSiteLimits.toString()+'\n'}] : []),
      ...(admin?.costs ? [{name:'costs.mjs',text:'import {readFileSync} from "node:fs";\nimport {join} from "node:path";\nexport default '+global.QuestSiteCosts.toString()+'\n'}] : []),
      ...(admin?.roi ? [{name:'roi.mjs',text:'import aiClient from "./ai-client.mjs";\nexport default '+global.QuestSiteROI.toString()+'\n'}] : []),
      ...(admin?.planner ? [{name:'planner.mjs',text:'export default '+global.QuestSitePlanner.toString()+'\n'}] : []),
      ...(admin?.tasks ? [{name:'tasks.mjs',text:'export default '+global.QuestSiteTasks.toString()+'\n'}] : []),
      ...(admin?.insights ? [{name:'insights.mjs',text:'export default '+global.QuestSiteInsights.toString()+'\n'}] : []),
      ...(admin?.analytics ? [{name:'analytics.mjs',text:'export default '+global.QuestSiteAnalytics.toString()+'\n'}] : []),
      ...(sync ? [{name:'sync.mjs',text:'export default '+global.QuestSiteSync.toString()+'\n'}] : []),
      ...(operations ? [{name:'operations.mjs',text:'export default '+global.QuestSiteOperations.toString()+'\n'}] : []),
    ];
    catalog.modules=bundleFiles.filter(f=>!f.name.startsWith('public/')).map(f=>f.name);
    return [
      ...bundleFiles,
      {name:'private/catalog.json',text:JSON.stringify(catalog,null,2)},
      {name:'.env.example',text:settings.join('\n')+'\n'},
      {name:'.gitignore',text:'.env*\nprivate/\ndownloads/\ndata/\n*.sqlite*\n'},
      {name:'Dockerfile',text:'FROM node:24-bookworm-slim\nWORKDIR /srv\nCOPY --chown=node:node public/ public/\nCOPY --chown=node:node private/ private/\nCOPY --chown=node:node '+catalog.modules.join(' ')+' ./\nRUN mkdir /data && chown node:node /data\nUSER node\nEXPOSE 3000\nCMD ["node","server.mjs"]\n'},
      {name:'.dockerignore',text:'.env*\ndownloads/\ndata/\n.git/\n*.sqlite*\n'},
      {name:'README.txt',text:guide}
    ];
  }
  global.QuestDelivery = {read,validation,validate:d=>validation(d).error,fields,upload,bundle};
})(typeof window !== 'undefined' ? window : globalThis);
