// Local, read-only recommendations. The generator includes this module only on explicit opt-in.
(function(global) {
  global.QuestSiteInsights=function insights({site,base,store,esc,analytics,sync}) {
    const day=86400000;
    const pct=n=>(n*100).toFixed(2)+'%';
    const date=ms=>new Date(ms).toISOString().slice(0,10);
    const tools=site.insightTools;
    const shared=tools.every(t=>t.path===null);
    const names=new Map(tools.map(t=>[t.id,t.label]));
    const byPath=new Map(tools.filter(t=>t.path!==null).map(t=>[base.pathname+t.path,t.id]));
    const pageId=path=>byPath.get(path.replace(/\/index\.html$/,'/'));
    const playbook={
      words:['How to count words and characters','用一段短文对照字数、字符数和阅读时间','投稿字数检查清单'],
      timer:['How to set a countdown timer','演示设置 5 分钟、暂停和重置','专注训练计划表'],
      percent:['How to calculate percentage change','用 80 到 100 演示涨幅，并说明起始值不能为零','增长率计算表'],
      discount:['How to calculate stacked discounts','用 100 元商品连续打八折和九折演示实付 72 元','多商品折扣对比表'],
      compress:['How to compress an image','展示同一张图在两档质量下的文件大小和清晰度','电商图片压缩参数表'],
      pdf:['How to combine photos into one PDF','演示多图排序、纸张和输出预览','扫描件打印检查清单'],
      crop:['How to crop a profile photo','对比居中裁剪和手动取景的不同效果','头像构图示例'],
      rotate:['How to rotate or mirror a photo','用有文字的示例区分旋转和镜像','照片方向修正清单'],
      resize:['How to resize an image without cropping','对比等比缩放、补边和居中裁剪后的图片','社交平台图片尺寸清单'],
      convert:['How to convert PNG to WebP','对照 PNG 和 WebP 的透明背景与文件大小','多平台图片交付规范'],
      json:['How to format JSON','提供一组可复制的嵌套 JSON，展示缩进效果和错逗号修复','接口调试样例包'],
      qr:['How to create a QR code','演示网址转码、下载 PNG，并用手机扫码复核','可打印二维码海报模板'],
      timestamp:['How to convert a Unix timestamp','用同一时刻对照秒、毫秒、UTC 和本地时间','日志时间排查清单']
    };
    function read(key,notes) {
      if (!analytics.sources.has(key)) return;
      const source=analytics.sources.get(key);
      const row=analytics.snapshot(key),{disabled,last}=sync.state(key);
      const label=source.title;
      if (!row) {
        const message=last?.message==='同步成功'?'资源已变更，请重新同步':last?.message;
        notes.push(label+' · '+(disabled||message||'等待同步'));
        return;
      }
      if (!last?.success || Date.now()-last.success>3*day) {
        notes.push(label+' · 超过 72 小时未成功同步，已暂停采用');
        return;
      }
      const warning=disabled || (last.message==='同步成功'?'':'最近同步失败，沿用上次数据');
      notes.push(label+' · '+date(row.start)+' 至 '+date(row.end)+(warning?' · '+warning:''));
      return JSON.parse(row.data);
    }

    // Rank real queries by explicit opportunity bands. Do not infer a landing page from the query text.
    function classify([q,clicks,impressions,ctr,pos]) {
      let tier=0,tag='继续观察',action='先积累展示，暂不新增页面。';
      if (impressions>=50 && pos>0) {
        if (pos<=10 && ctr<0.03) {
          tier=3; tag='改善点击';
          action='对照搜索结果，把查询意图和可得到的结果写入标题与描述。保持网址不变，复查同等排名下的点击率。';
        } else if (pos>10 && pos<=20) {
          tier=2; tag='补充教程';
          action='把这项任务写成小标题，补一组完整操作示例，并从相关工具的教程加一条站内链接。复查排名能否进入前 10。';
        } else if (pos<=10) {
          tier=1; tag='保持表现';
          action='保留标题和网址，在答案下加一个相关问题与下一步工具入口，观察成功使用次数。';
        } else {
          tag='核对意图';
          action='先确认现有工具能否完成该查询任务。需求匹配时先补 FAQ，避免批量建相近页面。';
        }
      }
      return {q,clicks,impressions,ctr,pos,tier,tag,action};
    }
    const compare=(a,b)=>b.tier-a.tier || b.impressions-a.impressions || b.clicks-a.clicks || a.q.localeCompare(b.q);
    function searchData(gsc) {
      const links=new Map(),perTool=new Map();
      for (const row of gsc?.landings||[]) {
        const [q,,,,,url]=row;
        let page;
        try { page=new URL(url); } catch { continue; }
        if (page.origin!==base.origin) continue;
        const id=pageId(page.pathname);
        if (!id) continue;
        if (!links.has(q)) links.set(q,new Set());
        links.get(q).add(id);
        const item={...classify(row),url};
        if (!perTool.has(id) || compare(item,perTool.get(id))<0) perTool.set(id,item);
      }
      const keywords=(gsc?.queries||[]).map(classify).sort(compare);
      return {keywords,links,perTool};
    }
    function keywordCard(k,links) {
      const targets=[...(links.get(k.q)||[])].map(id=>esc(names.get(id)));
      const target=targets.length?targets.join('、'):shared?'工具箱共用页':'暂未匹配工具页';
      const extra=targets.length>1?' 有多个页面出现，先确认主页面，其他页用相关链接引导。':
        !targets.length && k.tier>1?' 先在 Search Console 核对实际落地页。':'';
      return `<article><strong>${esc(k.q)}</strong> · ${k.tag}
        <small>${k.impressions} 次展示 · ${k.clicks} 次点击 · 点击率 ${pct(k.ctr)} · 平均排名 ${k.pos.toFixed(1)}</small>
        <p>${target} · ${k.action}${extra}</p></article>`;
    }
    function assess(t,ga,query,stats) {
      const views=ga?.pages && t.path!==null?ga.pages.reduce((n,[path,v])=>n+(pageId(path)===t.id?v:0),0):null;
      const uses=ga?.uses.find(([id])=>id===t.id)?.[1];
      const visits=stats?.visits||0, retained=stats?.retained.size||0;
      const rate=visits?retained/visits:null;
      const weakUse=views>=100 && uses!=null && uses*5<views;
      const popular=uses>=20;
      const seo=query?.tier>=2;
      const enough=visits>=30;
      const strong=enough && retained>=3 && rate>=0.05;
      const weak=enough && rate<0.02;
      const lost=enough && stats.paid.size>=3 && retained*2<stats.paid.size;
      const signals=[weakUse,popular,seo,strong||weak||lost].filter(Boolean).length;
      const goal=lost?'先排查退款':weakUse?'改善操作流程':weak?'测试付费入口':strong?'扩大有效流量':
        seo?query.tag:popular?'优化高频操作':'继续观察';
      return {t,views,uses,visits,rate,retained,query,signals,goal,weakUse,weak,strong,lost,popular,seo};
    }
    function advice(item) {
      const {t,query,weakUse,popular,strong,weak,lost,seo,views,uses}=item;
      const [heading,example,product]=playbook[t.id];
      const term=query && query.impressions>=50?'围绕「'+query.q+'」核对意图，':'';
      let search=term+example+'。';
      if (shared) search='先在「多页面」给此工具独立网址，再'+example+'。';
      else if (seo && query.tier===3) search=term+'对照当前标题「'+t.title+'」，试写「'+t.label+' – '+heading+'」。描述首句说明输入和输出，比较同排名点击率。';
      else if (seo) search=term+'在教程新增 “'+heading+'”，'+example+'。从一个相关工具链接过来，跟踪排名。';
      else if (strong) search+='从流量最高的相关页面引导到此工具，跟踪新增访问的收入转化率。';
      const hasStore=t.offers.includes('store');
      const reason=lost?'多数付费访问已无保留收入。':weakUse?'每 100 次浏览仅有 '+(uses/views*100).toFixed(1)+' 次成功使用。':
        weak?'首次使用后收入转化率低于 2%。':strong?'已有至少 3 次访问带来收入，且收入转化率达到 5%。':
        seo?(query.tier===3?'已进入前十，但点击率不足 3%。':'平均排名接近前十。'):'本期成功使用达到 20 次。';
      let money=hasStore?'保留原商品，测试在结果下展示价格和一张交付预览。':'先在结果下测试「'+product+'」的赞助或付费服务入口，标明交付范围。';
      if (lost) money='优先核对退款和争议订单，检查商品说明、领取链接和交付内容。暂停扩大推广，观察退款后留存的成交。';
      else if (weakUse) money='先添加示例并检查手机端报错。如有首屏推广，将它挪到结果下。比较每百次浏览的成功使用次数，再决定是否增加广告。';
      else if (strong) money='保留当前成交路径，将「'+product+'」作为一个可选增购实验，按币种比较每次访问收入和退款率。';
      else if (weak) money=(hasStore?'把购买按钮放在结果下，展示实际售价和「'+product+'」一页样例。':'先试售「'+product+'」，使用本站验单并标注价格。')+'一次只改一个条件，复查收入转化率。';
      else if (!popular) money='先观察使用需求，暂缓增加收费限制。可在结果下收集「'+product+'」的需求反馈。';
      else if (!hasStore && t.offers.includes('affiliate')) money='保留推广披露，只在结果后放一个相关联盟入口，用渠道报表核对佣金，不把佣金计入付费转化。';
      return {reason,search,money};
    }
    function details(item) {
      const {reason,search,money}=advice(item);
      return `<p>${esc(reason)}</p><p><b>SEO</b>　${esc(search)}</p><p><b>变现</b>　${esc(money)}</p>`;
    }
    function toolCard(item,i) {
      const {t,views,uses,visits,rate,retained,query,signals,goal}=item;
      const url=t.path===null?site.base+'#tool-'+t.id:site.base+t.path;
      const context=query?'落地词「'+esc(query.q)+'」 · '+query.impressions+' 次展示 · 排名 '+query.pos.toFixed(1)+' · 点击率 '+pct(query.ctr):'';
      const conversion=rate===null?'暂无工具转化样本':`收入转化 ${retained}/${visits}（${pct(rate)}）${visits<30?' · 样本偏少':''}`;
      return `<article data-tool-rank="${t.id}">
        <strong>${signals?i+1+'. ':''}${esc(t.label)}</strong> · <b style="color:#155b4f">${goal}</b>
        <small>${views===null?'无独立浏览数据':views+' 次浏览'} · ${uses==null?'未见成功事件':uses+' 次成功使用'} · ${conversion}</small>
        ${context?'<small>'+context+'</small>':''}
        ${signals?details(item):'<p>'+(views>=100 && uses==null?'先在 GA4 实时报告核对 tool_use_'+t.id+' 事件，确认计数正常。':'暂不根据少量数据调整收费或删除工具。')+'</p>'}
        <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">查看工具 ↗</a></article>`;
    }
    function analyze() {
      const notes=[];
      const ga=read('ga4',notes),gsc=read('gsc',notes);
      const stats=site.admin.conversion?analytics.toolConversions():new Map();
      if (site.admin.conversion) notes.push('本站转化 · 近 28 天含今天（UTC）');
      if (shared) notes.push('工具箱共用网址，浏览量和搜索词只在全站分析，不分摊给工具。');
      if (!shared && ((ga && !ga.pages) || (gsc && !gsc.landings))) notes.push('旧报表缺少网址明细，请到「流量与转化」重新同步。');
      if (!site.admin.ga4Sync) notes.push('开启 GA4 同步可比较工具使用次数。');
      if (!site.admin.gscSync) notes.push('开启 Search Console 同步可筛选搜索词。');
      if (!site.admin.conversion) notes.push('未开启本站转化，变现建议仅依据需求。');
      const {keywords,links,perTool}=searchData(gsc);
      const ranked=tools.map(t=>assess(t,ga,perTool.get(t.id),stats.get(t.id))).sort((a,b)=>
        b.signals-a.signals || (b.uses||0)-(a.uses||0) || (b.query?.impressions||0)-(a.query?.impressions||0) || b.visits-a.visits);
      const picks=ranked.filter(r=>r.signals);
      const focus=keywords.filter(k=>k.tier>=2);
      const other=keywords.filter(k=>k.tier<2);
      return {picks,ranked,notes,focus,links,other};
    }
    function renderInsights() {
      const {picks,ranked,notes,focus,links,other}=analyze();
      const first=picks[0];
      const headline=first?esc(first.t.label)+' · '+first.goal:focus.length?'先处理关键词「'+esc(focus[0].q)+'」':'先积累数据';
      return `<article style="background:#edf6f1;border-color:#c9e1d5">
        <small>本期优先事项 · ${picks.length} 个工具值得优化 · ${focus.length} 个关键词值得跟进</small>
        <strong class="big">${headline}</strong>
        ${first?'每次只改一项，记录日期，下一轮比较相同口径。':focus.length?'核对查询意图和落地页，再决定是否改写。':'暂时没有达到筛选条件的项目。先核对同步和使用事件。'}
        <p><a href="#tools">工具优先级</a>　<a href="#queries">关键词机会</a>　<a href="${store}admin/analytics">核对报表 →</a>${site.admin.tasks?'　<a href="'+store+'admin/tasks">优化任务中心 →</a>':''}</p></article>
        <p class="muted">${notes.map(esc).join('　')}</p>
        <details><summary>排序依据与数据限制</summary>
          <p>每个工具按以下四类信号各计一次，命中越多越靠前。同数依次比较使用次数、重点词展示和首次使用访问数。</p>
          <ol><li>成功使用至少 20 次。</li><li>工具页浏览至少 100 次，每百次浏览不足 20 次成功使用。未见事件时先查采集。</li>
          <li>有下方符合条件的搜索词和对应落地页。</li>
          <li>至少 30 次访问首次成功使用此工具，收入转化低于 2%，或达到 5% 且至少 3 次保留收入，或至少 3 次付费访问中超过一半已无收入。</li></ol>
          <p>首次使用后创建的订单，每次访问只算一次。收入扣除退款、撤销和争议，排除续费与外部付款。关联不代表购买原因，不把特定搜索词视为成交来源。</p>
          <p>阈值仅用于安排测试。GA4、搜索与本站数据各用自己的 28 天口径，时间与同意范围有差异。未采集不等于零。建议不会自动改页或收费。</p>
        </details>
        <h2 id="tools">工具优先级</h2>
        ${picks.map(toolCard).join('')||'<p>暂无明确的工具优化优先项。</p>'}
        ${picks.length<ranked.length?'<details><summary>继续观察 · '+(ranked.length-picks.length)+' 个工具</summary>'+ranked.slice(picks.length).map(toolCard).join('')+'</details>':''}
        <h2 id="queries">关键词机会</h2>
        <p class="muted">在 Google 返回的最多 1,000 个搜索词中，筛选至少 50 次展示的词。优先看前 10 名且点击率低于 3% 的词，其次看排名 10 名之后至 20 名的词，组内按展示量排序。最多列出 20 条。落地页取自最多 2,000 条查询与页面明细，可能不完整。</p>
        ${focus.slice(0,20).map(k=>keywordCard(k,links)).join('')||'<p>暂无符合条件的关键词。</p>'}
        ${other.length?'<details><summary>保持表现或继续观察</summary>'+other.slice(0,10).map(k=>keywordCard(k,links)).join('')+'</details>':''}`;
    }
    // Use the same ranking and text as the report, without parsing rendered HTML.
    renderInsights.candidates=()=>{
      const {picks,focus,links}=analyze();
      const seeds=[],covered=new Set();
      for (const item of picks) {
        const {t,goal,query,strong,weak,lost,weakUse}=item;
        const {reason,search,money}=advice(item);
        const keyword=query?.q||null;
        const seo=goal===query?.tag;
        if (seo && links.get(keyword)?.size===1) covered.add(keyword);
        const action=lost || weakUse || weak?money:strong || seo?search:
          '在手机和电脑各走一遍高频操作，简化最耗时的一步。'+money;
        seeds.push({kind:'tool',tool:t.id,label:t.label,path:t.path,goal,reason,action,keyword,seo,landing:query?.url});
      }
      for (const k of focus.slice(0,20)) {
        if (covered.has(k.q)) continue;
        const ids=links.get(k.q);
        const t=ids?.size===1?tools.find(t=>ids.has(t.id)):null;
        seeds.push({kind:'query',tool:t?.id||null,label:t?.label||'全站',path:t?.path??null,keyword:k.q,goal:k.tag,
          reason:k.impressions+' 次展示，平均排名 '+k.pos.toFixed(1)+'，点击率 '+pct(k.ctr)+'。',
          action:(t?'':'先在 Search Console 确认主要落地页。')+k.action});
      }
      return seeds;
    };
    return renderInsights;
  };
})(typeof window!=='undefined'?window:globalThis);
