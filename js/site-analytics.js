(function(global) {
  // Serialized only into opted-in public tool pages. No account or order information is passed here.
  global.QuestSiteTracking=function tracking(measurement,visit,scope,insights) {
    const noop=()=>()=>{};
    const canonical=document.querySelector('link[rel="canonical"]');
    if (!canonical || top!==window || location.protocol!=='https:' ||
        location.origin+location.pathname.replace(/\/index\.html$/,'/')!==canonical.href) return noop;
    const box=document.getElementById('analytics-choice'), settings=document.getElementById('analytics-settings');
    const preference='analytics:'+scope+':'+measurement+':'+Boolean(visit)+(insights?':first-tool':'');
    let allowed=false, loaded=false, lastVisit=0, generation=0;
    function remember(choice) {
      try { localStorage.setItem(preference,choice); } catch {}
    }
    let queue=Promise.resolve(), sentTool=false;
    function ping(action) {
      if (!visit) return;
      if (action==='forget' || Date.now()-lastVisit>=1800000) sentTool=false;
      if (action.startsWith('use:')) {
        if (sentTool) action='visit';
        else sentTool=true;
      }
      if (action==='visit' && Date.now()-lastVisit<60000) return;
      lastVisit=Date.now();
      // Wait for the first visit cookie before recording a tool, including rapid interaction on page load.
      const current=generation;
      queue=queue.then(()=>{
        if (action!=='forget' && current!==generation) return;
        return fetch(visit,{method:'POST',body:action,credentials:'same-origin',keepalive:true,redirect:'error'});
      }).catch(()=>{});
    }
    function tag() { window.dataLayer.push(arguments); }
    // Only emit fixed event names. Never forward DOM labels, blob URLs or filenames.
    function event(name) {
      if (allowed && measurement) tag('event',name,{send_to:measurement,page_location:canonical.href});
    }
    const imageTools=['compress','convert','resize','crop','rotate','pdf'];
    if (measurement) document.addEventListener('click',e=>{
      if (!e.isTrusted) return;
      if (e.target.closest?.('a.offer[data-kind="affiliate"]')) event('affiliate_click');
      const tool=e.target.closest?.('.lesson a[data-tool]')?.dataset.tool;
      if (imageTools.includes(tool)) event('guide_open_'+tool);
    });
    function closeChoice() {
      box.hidden=true;
      settings.textContent=allowed?'Analytics settings · On':'Analytics settings · Off';
      if (box.previousElementSibling===settings) settings.focus();
    }
    function enable() {
      if (allowed) return closeChoice();
      allowed=true;
      closeChoice();
      ping('visit');
      if (!measurement) return;
      if (loaded) {
        window['ga-disable-'+measurement]=false;
        tag('consent','update',{analytics_storage:'granted'});
        return;
      }
      window.dataLayer=window.dataLayer||[];
      tag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      tag('js',new Date());
      // Keep acquisition source without transmitting the referring page's path or query.
      let source='';
      try {
        const ref=new URL(document.referrer);
        if (ref.protocol==='https:' && ref.origin!==location.origin) source=ref.origin+'/';
      } catch {}
      tag('config',measurement,{page_location:canonical.href,page_referrer:source,cookie_path:scope,allow_google_signals:false,
        allow_ad_personalization_signals:false,send_page_view:true});
      const script=document.createElement('script');
      script.src='https://www.googletagmanager.com/gtag/js?id='+measurement;
      script.referrerPolicy='no-referrer';
      script.async=true;
      document.head.append(script);
      loaded=true;
    }
    function decline() {
      if (!allowed) return closeChoice();
      allowed=false;
      closeChoice();
      generation++;
      if (loaded) {
        window['ga-disable-'+measurement]=true;
        tag('consent','update',{analytics_storage:'denied'});
      }
      ping('forget');
      lastVisit=0;
    }
    settings.hidden=false;
    settings.onclick=()=>{
      settings.after(box);
      box.hidden=false;
      box.querySelector('button').focus();
    };
    box.querySelector('[data-allow]').onclick=()=>{ remember('yes'); enable(); };
    box.querySelector('[data-decline]').onclick=()=>{ remember('no'); decline(); };
    let saved;
    try { saved=localStorage.getItem(preference); } catch {}
    if (saved==='yes') enable();
    else if (saved==='no') closeChoice();
    else box.hidden=false;
    window.addEventListener('pageshow',e=>{
      if (!e.persisted || !allowed) return;
      try { if (localStorage.getItem(preference)==='no') decline(); } catch {}
    });
    window.addEventListener('storage',e=>{
      if ((e.key===preference || e.key===null) && e.newValue!=='yes' && allowed) decline();
    });
    return id=>{
      const downloadable=imageTools.includes(id);
      let timer, measuredAt;
      function report(current) {
        if (!allowed || current!==generation) return;
        ping(insights?'use:'+id:'visit');
        event('tool_use_'+id);
        if (downloadable) measuredAt=current;
      }
      return valid=>{
        if (valid==='download') {
          if (!downloadable || !allowed) return;
          event('tool_download_'+id);
          // Count each measured output once, even when its link is used repeatedly.
          if (measuredAt===generation) event('tool_first_download_'+id);
          measuredAt=undefined;
          return;
        }
        clearTimeout(timer);
        measuredAt=undefined;
        if (!allowed || valid===false) return;
        if (valid===true) timer=setTimeout(report,900,generation);
        else report(generation);
      };
    };
  };

  // The private report module shares the scheduler and OAuth transport with income sync.
  global.QuestSiteAnalytics=function analytics(ctx) {
    const {site,base,env,db,one,all,run,token,digest,readBody,fail,esc,form,button,hiddenInput,when}=ctx;
    const flags=site.admin, day=86400000;
    const sources=new Map();
    const property=env.GA4_PROPERTY_ID, searchSite=env.GSC_SITE_URL || site.base;
    const ready=!!(env.REPORT_CLIENT_ID && env.REPORT_CLIENT_SECRET && env.REPORT_REFRESH_TOKEN);
    const date=ms=>new Date(ms).toISOString().slice(0,10);
    const signature=(key,resource)=>digest([key,resource,site.base].join('|'));
    if (flags.ga4Sync || flags.gscSync) {
      db.exec('CREATE TABLE IF NOT EXISTS google_reports(source TEXT PRIMARY KEY,scope TEXT,start INTEGER,end INTEGER,data TEXT)');
      if (flags.ga4Sync) sources.set('ga4',{title:'Google Analytics 4',report:ga4,days:28,lag:1,
        signature:signature('ga4',property),ready:ready && /^\d+$/.test(property)});
      if (flags.gscSync) {
        const domain=searchSite.startsWith('sc-domain:')?searchSite.slice(10):'';
        const valid=domain ? base.hostname===domain || base.hostname.endsWith('.'+domain) :
          searchSite.endsWith('/') && site.base.startsWith(searchSite) && searchSite.startsWith(base.origin+'/');
        sources.set('gsc',{title:'Search Console',report:search,days:28,lag:3,
          signature:signature('gsc',searchSite),ready:ready && valid});
      }
    }
    function check(ok) { if (!ok) throw new Error('report'); }
    function count(value) {
      check(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)));
      return Number(value);
    }
    async function ga4(post,startDate,endDate,compact=false) {
      const url='https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport';
      const filter=(fieldName,value,matchType='EXACT')=>({filter:{fieldName,stringFilter:{matchType,value,caseSensitive:true}}});
      async function report(metrics,dimensions=[],filters=[]) {
        const expressions=[filter('hostName',base.hostname),filter('pagePath',base.pathname,'BEGINS_WITH'),...filters];
        const result=await post(url,{dateRanges:[{startDate,endDate}],metrics:metrics.map(name=>({name})),
          dimensions:dimensions.map(name=>({name})),dimensionFilter:{andGroup:{expressions}},limit:'1000'});
        const rows=result.rows??[];
        check(Array.isArray(rows) && (result.rowCount??0)===rows.length &&
          result.metricHeaders?.length===metrics.length && metrics.every((name,i)=>result.metricHeaders[i].name===name) &&
          dimensions.every((name,i)=>result.dimensionHeaders?.[i]?.name===name) && !result.metadata?.dataLossFromOtherRow);
        return rows.map(row=>{
          check(row.metricValues?.length===metrics.length);
          return [...dimensions.map((_,i)=>row.dimensionValues[i].value),...row.metricValues.map(v=>count(v.value))];
        });
      }
      const traffic=await report(['activeUsers','sessions','screenPageViews']);
      check(traffic.length<=1);
      const events=await report(['eventCount'],['eventName'],[filter('eventName','tool_use_','BEGINS_WITH')]);
      const uses=events.map(([name,n])=>{
        check(/^tool_use_[a-z0-9_]+$/.test(name));
        return [name.slice(9),n];
      });
      check(new Set(uses.map(row=>row[0])).size===uses.length);
      const data={traffic:traffic[0]||[0,0,0],uses};
      if (flags.tasks && !traffic.length) data.emptyTraffic=true;
      if (flags.insights && !compact) {
        const paths=site.insightTools.filter(t=>t.path!==null).map(t=>base.pathname+t.path);
        if (paths.length) {
          const values=paths.flatMap(p=>[p,p+'index.html']);
          const pages=await report(['screenPageViews'],['pagePath'],[
            {filter:{fieldName:'pagePath',inListFilter:{values,caseSensitive:true}}}
          ]);
          check(pages.every(([path])=>values.includes(path)) && new Set(pages.map(r=>r[0])).size===pages.length);
          data.pages=pages;
        }
      }
      return data;
    }
    async function search(post,startDate,endDate,compact=false) {
      const url='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(searchSite)+'/searchAnalytics/query';
      const expression='^'+site.base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      async function report(dimensions,rowLimit) {
        const result=await post(url,{startDate,endDate,type:'web',dataState:'final',dimensions,rowLimit,
          dimensionFilterGroups:[{filters:[{dimension:'page',operator:'includingRegex',expression}]}]});
        const rows=result.rows??[];
        check((result.responseAggregationType || result.rows) && Array.isArray(rows) && rows.length<=rowLimit);
        return rows.map(row=>{
          const key=dimensions.length?row.keys?.[0]:'';
          check(typeof key==='string' && Number.isFinite(row.position) && row.position>=0 &&
            Number.isFinite(row.ctr) && row.ctr>=0 && row.ctr<=1);
          const item=[key,count(row.clicks),count(row.impressions),row.ctr,row.position];
          if (dimensions.length===2) {
            check(typeof row.keys[1]==='string' && row.keys[1].startsWith(site.base));
            item.push(row.keys[1]);
          }
          return item;
        });
      }
      // The total includes anonymized search queries that Google excludes from the list.
      const totals=await report([],1);
      const queries=await report(['query'],flags.insights?1000:50);
      check(new Set(queries.map(row=>row[0])).size===queries.length);
      const data={totals:totals[0]||['',0,0,0,0],queries};
      if (!compact && flags.insights && site.insightTools.some(t=>t.path!==null)) {
        data.landings=await report(['query','page'],2000);
        check(new Set(data.landings.map(r=>JSON.stringify([r[0],r[5]]))).size===data.landings.length);
      }
      return data;
    }
    const visitName='__Host-visit-'+digest(site.base+env.PAYMENT_MODE).slice(0,12);
    const timeout=30*60000;
    if (flags.conversion) {
      db.exec(`PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY,started INTEGER,last INTEGER);
        CREATE INDEX IF NOT EXISTS visit_time ON visits(started);
        CREATE TABLE IF NOT EXISTS visit_orders(id TEXT PRIMARY KEY,visit TEXT REFERENCES visits(id) ON DELETE CASCADE);
        CREATE INDEX IF NOT EXISTS visit_lookup ON visit_orders(visit);`);
      if (flags.insights) db.exec(`CREATE TABLE IF NOT EXISTS visit_tools(
        visit TEXT PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE, tool TEXT NOT NULL, used_at INTEGER NOT NULL)`);
      const expire=()=>run('DELETE FROM visits WHERE started<?',Date.now()-35*day);
      expire();
      setInterval(expire,day).unref();
    }
    function session(req) {
      const raw=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(visitName+'='))?.slice(visitName.length+1);
      if (/^[a-f0-9]{64}$/.test(raw) && one('SELECT 1 FROM visits WHERE id=? AND last>?',digest(raw),Date.now()-timeout)) return raw;
    }
    async function visit(req,res) {
      const action=(await readBody(req)).toString();
      const tool=flags.insights && site.insightTools.find(t=>action==='use:'+t.id);
      if (!tool && !['visit','forget'].includes(action)) fail(400,'Invalid visit.');
      const raw=session(req), now=Date.now();
      const value=action==='forget'?'':raw||token();
      if (!value) {
        if (raw) run('DELETE FROM visits WHERE id=?',digest(raw));
      } else run('INSERT INTO visits VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET last=excluded.last',digest(value),now,now);
      if (tool) run('INSERT OR IGNORE INTO visit_tools VALUES (?,?,?)',digest(value),tool.id,now);
      res.setHeader('Set-Cookie',visitName+'='+value+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age='+(value?1800:0));
      res.writeHead(204);
      res.end();
    }
    function attribute(req,id) {
      const raw=session(req);
      if (raw) run('INSERT OR IGNORE INTO visit_orders VALUES (?,?)',id,digest(raw));
    }
    const num=n=>n.toLocaleString('en-US');
    const pct=n=>(n*100).toFixed(2)+'%';
    const cards=list=>'<div class="tiles">'+list.map(([label,value])=>'<article><small>'+label+'</small><strong class="big">'+value+'</strong></article>').join('')+'</div>';
    function conversionData(start=Math.floor(Date.now()/day)*day-27*day,end=start+28*day) {
      const visits=one('SELECT count(*) AS n FROM visits WHERE started>=? AND started<?',start,end).n;
      // Link only the first confirmed payment on each order. Later subscription periods are renewals.
      const rows=all(`WITH first_payment AS (
        SELECT a.visit,${flags.insights?'u.tool':'NULL'} AS tool,t.provider,t.payment,json_extract(p.spec,'$.currency') AS currency,json_extract(p.spec,'$.minor') AS minor
        FROM visit_orders a JOIN visits v ON a.visit=v.id JOIN orders o ON o.id=a.id
        ${flags.insights?'LEFT JOIN visit_tools u ON u.visit=a.visit AND u.used_at<=o.created':''}
        JOIN products p ON p.version=o.version
        JOIN receipts t ON t.rowid=(SELECT min(rowid) FROM receipts WHERE id=o.id)
        WHERE v.started>=? AND v.started<? AND o.paid IS NOT NULL)
        SELECT f.visit,f.tool,f.currency,CASE WHEN r.payment IS NOT NULL THEN 0 ELSE f.minor-
          (SELECT coalesce(sum(minor),0) FROM refund_entries WHERE provider=f.provider AND payment=f.payment AND state='complete')
        END AS retained FROM first_payment f LEFT JOIN revoked r ON r.provider=f.provider AND r.payment=f.payment`,start,end);
      const paid=new Set(), retained=new Set(), amounts=new Map();
      for (const row of rows) {
        paid.add(row.visit);
        if (row.retained>0) retained.add(row.visit);
        amounts.set(row.currency,(amounts.get(row.currency)||0)+Math.max(0,row.retained));
      }
      return {start,end,visits,paid,retained,amounts,rows};
    }
    function toolConversions(data=conversionData()) {
      const {start,end,rows}=data;
      const stats=new Map(all(`SELECT t.tool,count(*) n FROM visit_tools t JOIN visits v ON t.visit=v.id
        WHERE v.started>=? AND v.started<? GROUP BY t.tool`,start,end).map(r=>[r.tool,{visits:r.n,paid:new Set(),retained:new Set()}]));
      for (const row of rows) {
        const item=stats.get(row.tool);
        if (!item) continue;
        item.paid.add(row.visit);
        if (row.retained>0) item.retained.add(row.visit);
      }
      return stats;
    }
    function taskConversions(start,end,includeAmounts=false) {
      const data=conversionData(start,end);
      const stats=toolConversions(data);
      if (includeAmounts) {
        for (const row of data.rows) {
          const item=stats.get(row.tool);
          if (!item) continue;
          const sums=item.amounts??=new Map();
          sums.set(row.currency,(sums.get(row.currency)||0)+Math.max(0,row.retained));
        }
      }
      stats.set(null,data);
      return new Map([...stats].map(([id,r])=>[id,{visits:r.visits,retained:r.retained.size,
        ...(includeAmounts?{amounts:Object.fromEntries(r.amounts||[])}:{})}]));
    }
    function conversions() {
      const {visits,paid,retained,amounts}=conversionData();
      const ratio=set=>visits?pct(set.size/visits):'—';
      return '<h2>本站转化 · 近 28 天</h2>'+cards([['同意统计的访问',num(visits)],['产生付款的访问',num(paid.size)],
        ['付费转化率',ratio(paid)],['收入转化率',ratio(retained)]])+
        [...amounts].map(([c,n])=>'<p><strong>首笔收款扣减后 '+esc(c)+' '+(n/100).toFixed(2)+'</strong> · 每次访问 '+esc(c)+' '+(n/100/visits).toFixed(2)+'</p>').join('')+
        '<p class="muted">收入转化率 = 扣除退款、撤销和争议后仍有首笔收入的访问 ÷ 同意统计的访问。付费转化率保留已退款的成交。按 UTC 访问开始日统计，含今天。30 分钟无活动后算新访问，多笔订单只计一次转化，续费不计入。与 GA4 会话口径不同。</p>';
    }
    function traffic(data) {
      const [users,sessions,views]=data.traffic;
      const uses=data.uses.sort((a,b)=>b[1]-a[1]);
      const total=uses.reduce((sum,row)=>sum+row[1],0);
      return cards([['活跃用户',num(users)],['会话',num(sessions)],['浏览量',num(views)],['工具使用次数',num(total)]])+
        '<article><strong>工具使用排行</strong>'+ (uses.map(([id,n])=>`<p>${esc(site.toolNames?.[id]||id)} · ${num(n)} 次
          <progress style="display:block;width:100%;accent-color:#155b4f" max="${total||1}" value="${n}"></progress></p>`).join('')||
          '<p>暂无成功使用事件。请检查网站数据流和访客授权。</p>')+'</article>';
    }
    function keywords(data) {
      const [,clicks,impressions,ctr,position]=data.totals;
      return cards([['自然搜索点击',num(clicks)],['展示',num(impressions)],['点击率',pct(ctr)],['平均排名',position?position.toFixed(1):'—']])+
        '<article><strong>热门搜索词 · 按点击量取前 50 条</strong><small>Google 可能隐藏低频词，合计包含未列出的查询。</small>'+
        (data.queries.slice(0,50).map(([q,c,i,rate,pos])=>`<p><b>${esc(q)}</b><small>${num(c)} 次点击 · ${num(i)} 次展示 · 点击率 ${pct(rate)} · 排名 ${pos.toFixed(1)}</small></p>`).join('')||'<p>本期暂无可展示的搜索词。</p>')+'</article>';
    }
    function snapshot(key) {
      const source=sources.get(key);
      if (!source) return;
      return one('SELECT * FROM google_reports WHERE source=? AND scope=?',key,source.signature);
    }
    function page(user,sync) {
      return (flags.conversion?conversions():'')+[...sources].map(([key,s])=>{
        const stored=snapshot(key);
        const {disabled,last}=sync.state(key);
        const notice=disabled||(!stored && last?.message==='同步成功'?'资源变更，请重新同步':last?.message)||'等待同步';
        return `<h2>${s.title}</h2><p class="muted">${esc(notice)}${stored?' · 上次成功 '+when(last?.success)+' UTC':''}</p>
          ${disabled?'':form(user,'admin/analytics',hiddenInput('source',key)+button('立即同步','sync','class="secondary"'))}
          ${stored?'<p>'+date(stored.start)+' 至 '+date(stored.end)+'</p>'+(key==='ga4'?traffic:keywords)(JSON.parse(stored.data)):'<p>尚无已同步报表。</p>'}`;
      }).join('');
    }
    return {sources,page,visit,attribute,snapshot,toolConversions,taskConversions};
  };
})(typeof window!=='undefined'?window:globalThis);
