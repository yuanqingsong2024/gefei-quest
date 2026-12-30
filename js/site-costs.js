// Private task ledger. Values are stored in millionths of the book currency.
(function(global) {
  global.QuestSiteCosts=function costs(ctx) {
    const {db,one,all,run,scope,task,env,live,esc,fail,digest,config,submit,field,button,identity,hiddenInput,when}=ctx;
    const active=p=>p.enabled && p.tracking && p.roi && p.costs;
    const file='expenses-'+(live?'live':'sandbox')+'.jsonl';
    const million=1000000;
    const money=(n,c)=>c+' '+(n/million).toFixed(6).replace(/(\.\d\d)0+$|(\.\d{2,5}?[1-9])0+$/,'$1$2');
    const elapsed=(r,t=Date.now())=>Math.max(0,(r.stop??t)-r.created);
    const labor=(r,t)=>Math.round(elapsed(r,t)*r.hourly*million/3600000);
    const duration=ms=>ms>0 && ms<1000?'不足 1 秒':Math.floor(ms/3600000)+' 小时 '+Math.floor(ms/60000%60)+' 分 '+Math.floor(ms/1000%60)+' 秒';
    const priceId=()=>digest(JSON.stringify([env.SEO_AI_BASE_URL,env.SEO_AI_MODEL]));
    db.exec(`CREATE TABLE IF NOT EXISTS cost_books(
      id INTEGER PRIMARY KEY,scope TEXT,task TEXT,cycle INTEGER,currency TEXT,launched INTEGER,
      manual INTEGER DEFAULT 0,revision INTEGER DEFAULT 0,UNIQUE(scope,task,cycle));
      CREATE TABLE IF NOT EXISTS cost_entries(
      id INTEGER PRIMARY KEY,scope TEXT,book INTEGER,kind TEXT,label TEXT,created INTEGER,amount INTEGER,
      status TEXT,hourly INTEGER,stop INTEGER,reference TEXT,UNIQUE(scope,reference));
      CREATE INDEX IF NOT EXISTS cost_by_book ON cost_entries(book,id);`);
    const latest=id=>one('SELECT * FROM cost_books WHERE scope=? AND task=? ORDER BY cycle DESC LIMIT 1',scope,id);
    function book(id,p,create=false) {
      const b=latest(id),r=id?task(id):null;
      if (b && (id?(b.launched??null)===(r.launched??null):b.currency===p.currency)) return b;
      if (!create) return;
      const record=r?.launched && one('SELECT * FROM planner_results WHERE scope=? AND task=? AND launched=?',scope,id,r.launched);
      const currency=record?JSON.parse(record.estimate).currency:p.currency;
      run('INSERT INTO cost_books(scope,task,cycle,currency,launched,manual) VALUES(?,?,?,?,?,?)',
        scope,id,(b?.cycle||0)+1,currency,r?.launched??null,record?.actual!=null?1:0);
      return latest(id);
    }
    const items=b=>all('SELECT * FROM cost_entries WHERE scope=? AND book=? ORDER BY id DESC',scope,b.id);
    function total(b) {
      const s={ms:0,labor:0,ai:0,extra:0,unknown:0,estimated:0,entries:items(b)};
      const now=Date.now();
      for (const r of s.entries) {
        if (r.kind==='labor') {
          s.ms+=elapsed(r,now);
          s.labor+=labor(r,now);
          if (r.stop==null) s.running=r;
        } else {
          if (r.amount==null) s.unknown++;
          if (r.status==='estimated') s.estimated++;
          s[r.kind]+=r.amount||0;
        }
      }
      s.sum=s.labor+s.ai+s.extra;
      return s;
    }
    function committed(id,reserve) {
      const b=latest(id);
      if (!b) return 0;
      if (b.manual) return Math.round(one('SELECT actual FROM planner_results WHERE scope=? AND task=? AND launched=?',scope,id,b.launched)?.actual*10000);
      const s=total(b);
      return s.sum+s.entries.reduce((n,r)=>n+(r.kind!=='labor' && (r.amount==null || r.status==='estimated')?
        Math.max(0,reserve*10000-(r.amount||0)):0),0);
    }
    function sync(id) {
      run('UPDATE cost_books SET revision=revision+1 WHERE scope=? AND id=?',scope,id);
      const b=one('SELECT * FROM cost_books WHERE scope=? AND id=?',scope,id);
      if (!b.launched || b.manual) return;
      const record=one('SELECT estimate FROM planner_results WHERE scope=? AND task=? AND launched=?',scope,b.task,b.launched);
      if (!record) return;
      const s=total(b);
      const actual=s.unknown || s.estimated || s.running || !s.entries.length ||
        JSON.parse(record.estimate).currency!==b.currency?null:s.sum/10000;
      run('UPDATE planner_results SET actual=? WHERE scope=? AND task=? AND launched=?',actual,scope,b.task,b.launched);
    }
    function transaction(fn) {
      db.exec('SAVEPOINT cost_change');
      try { fn(); db.exec('RELEASE cost_change'); }
      catch(e) { db.exec('ROLLBACK TO cost_change; RELEASE cost_change'); throw e; }
    }
    function pause(id,now) {
      for (const r of all("SELECT * FROM cost_entries WHERE scope=? AND kind='labor' AND stop IS NULL",scope)) {
        if (id!=null && r.book!==id) continue;
        run("UPDATE cost_entries SET stop=?,amount=?,status='confirmed' WHERE id=?",now,labor(r,now),r.id);
        sync(r.book);
      }
    }
    function start(id,p,now) {
      ctx.authorize?.(id,false);
      const b=book(id,p,true);
      pause(null,now);
      if (b.currency!==p.currency) return;
      run("INSERT INTO cost_entries(scope,book,kind,label,created,hourly,status) VALUES(?,?,'labor','工时',?,?,'running')",
        scope,b.id,now,p.hourly);
      sync(b.id);
    }
    function transition(row,action,now,automatic) {
      const p=config();
      if (!active(p)) return;
      if (action==='start' && p.timer && !automatic) start(row.id,p,now);
      if (action!=='launch' && action!=='archive') return;
      const b=latest(row.id);
      if (!b || b.launched) return;
      pause(b.id,now);
      if (action==='launch') {
        run('UPDATE cost_books SET launched=? WHERE id=?',now,b.id);
        sync(b.id);
      }
    }
    function restart(row) {
      const p=config();
      if (active(p) && p.timer) start(row.id,p,Date.now());
    }
    function configure(p,f) {
      p.costs=!!p.roi && f.get('costs')==='yes';
      for (const k of ['timer','meter','imports']) p[k]=p.costs && f.get(k)==='yes';
      p.allocate=p.costs && !!p.adapt && f.get('allocate')==='yes';
      if (p.meter && p.currency===config().currency) {
        const values=['inputPrice','outputPrice','cachedPrice'].map(k=>f.get(k)?.trim()||'');
        if (values.some(Boolean)) {
          if (f.get('pricing')!==priceId() || values.slice(0,2).some(v=>!v) ||
            values.some(v=>v && (!/^\d+(\.\d{1,6})?$/.test(v) || Number(v)>1000000)))
            fail(400,'请核对服务商和模型，填写每百万输入及输出的单价。');
          p.rates={source:priceId(),currency:p.currency,values:values.map(v=>v?Number(v):null)};
        }
      }
      const old=config();
      if (!p.timer || old.currency!==p.currency || old.hourly!==p.hourly) pause(null,Date.now());
    }

    function beginAI(id,label,model,centralAnalysis=false) {
      ctx.authorize?.(id,true,centralAnalysis);
      const p=config();
      if (!active(p) || !p.meter) return;
      const b=book(id,p,true);
      const entry=run("INSERT INTO cost_entries(scope,book,kind,label,created,status) VALUES(?,?,'ai',?,?,'pending')",
        scope,b.id,label+' · '+model,Date.now()).lastInsertRowid;
      sync(b.id);
      return usage=>{
        let amount=null,status='unknown',note='';
        const i=usage?.prompt_tokens,o=usage?.completion_tokens,c=usage?.prompt_tokens_details?.cached_tokens??0;
        const valid=[i,o,c].every(v=>Number.isSafeInteger(v) && v>=0 && v<=1e9) && c<=i;
        if (valid) note=' · 输入 '+i+' / 缓存 '+c+' / 输出 '+o;
        if (usage?.cost!=null) {
          if (typeof usage.cost==='number' && usage.cost>=0 && usage.cost<=1e8 && usage.currency===b.currency) {
            amount=Math.round(usage.cost*million);
            status='billed';
          }
        } else if (valid && p.rates?.source===priceId() && p.rates.currency===b.currency) {
          const [input,output,cached]=p.rates.values;
          amount=Math.round((i-c)*input+c*(cached??input)+o*output);
          status='estimated';
        }
        transaction(()=>{
          if (run("UPDATE cost_entries SET amount=?,status=?,label=label||? WHERE id=? AND status='pending'",
            amount,status,note,entry).changes) sync(b.id);
        });
      };
    }
    // Interrupted calls are never retried for accounting. A receipt can settle them later.
    run("UPDATE cost_entries SET status='unknown' WHERE scope=? AND status='pending'",scope);
    const validAmount=v=>['string','number'].includes(typeof v) && /^\d{1,9}(\.\d{1,6})?$/.test(String(v)) && Number(v)<=1e8;
    function add(b,ref,label,amount) {
      if (!validAmount(amount) || typeof label!=='string' || !label.trim() || label.length>80) fail(400,'请核对支出名称和金额。');
      const n=Math.round(Number(amount)*million);
      const before=one('SELECT * FROM cost_entries WHERE scope=? AND reference=?',scope,ref);
      if (before) {
        if (before.book!==b.id || before.amount!==n || before.label!==label) fail(409,'支出编号已占用。');
        return;
      }
      run("INSERT INTO cost_entries(scope,book,kind,label,created,amount,status,reference) VALUES(?,?,'extra',?,?,?,'confirmed',?)",
        scope,b.id,label,Date.now(),n,ref);
      sync(b.id);
    }
    let importInfo='',lastFile='';
    function ingest(p) {
      if (!active(p) || !p.imports) { lastFile=''; importInfo=''; return; }
      try {
        const bytes=readFileSync(join(env.DATA_DIR,file));
        if (bytes.length>1048576) throw Error('size');
        const source=bytes.toString('utf8'),stamp=digest(source);
        if (stamp===lastFile) return;
        let count=0,invalid=0;
        for (const line of source.split(/\r?\n/)) {
          if (!line.trim()) continue;
          try {
            const x=JSON.parse(line);
            if (typeof x.id!=='string' || !/^[\w.-]{1,80}$/.test(x.id) || typeof x.task!=='string' || !x.task) throw Error('reference');
            transaction(()=>{
              const ref='file:'+x.id;
              const previous=one('SELECT book FROM cost_entries WHERE scope=? AND reference=?',scope,ref);
              const b=previous?one('SELECT * FROM cost_books WHERE scope=? AND id=?',scope,previous.book):book(x.task,p,true);
              if (b.task!==x.task || b.currency!==x.currency || b.cycle!==x.cycle) throw Error('different book');
              add(b,ref,x.label,x.amount);
            });
            count++;
          } catch { invalid++; }
        }
        lastFile=invalid?'':stamp;
        importInfo='已核对 '+count+' 条，跳过 '+invalid+' 条。编号重复且内容一致的支出只入账一次。';
      } catch(e) { lastFile=''; importInfo=e.code==='ENOENT'?'等待支出文件。':'无法读取支出文件，请核对路径、权限及文件大小。'; }
    }

    const costStamp=(b,p,id)=>digest(JSON.stringify([p.version,id,b?.id,b?.revision]));
    function change(row,p,f) {
      if (!active(p)) fail(409,'自动记账已关闭。');
      const action=f.get('action'),id=row?.id||'';
      transaction(()=>{
        const current=id?book(id,p):one("SELECT * FROM cost_books WHERE scope=? AND task='' AND id=?",scope,f.get('sharedBook'));
        if (!id && !current) fail(409,'请刷新公共费用。');
        if (f.get('costStamp')!==costStamp(current,p,id)) fail(409,'账单已更新，请刷新后再操作。');
        const b=current||book(id,p,true);
        if (action==='planExpense' && id) {
          add(b,'manual:'+f.get('costStamp'),f.get('label'),f.get('amount'));
        } else if (action==='planTimer' && p.timer && row?.state==='doing') {
          if (total(b).running) pause(b.id,Date.now());
          else {
            if (b.currency!==p.currency) fail(409,'请切回此任务的币种再计时。');
            start(id,p,Date.now());
          }
        } else if (action==='planAutoTotal' && b.launched && b.manual) {
          if (!items(b).length) fail(400,'暂无可用明细。');
          run('UPDATE cost_books SET manual=0 WHERE id=?',b.id);
          sync(b.id);
        } else if (action==='planSettle' && validAmount(f.get('bill'))) {
          const updated=run("UPDATE cost_entries SET amount=?,status='confirmed' WHERE book=? AND id=? AND status IN ('unknown','estimated')",
            Math.round(Number(f.get('bill'))*million),b.id,f.get('entry'));
          if (!updated.changes) fail(409,'该费用已核对或不可编辑。');
          sync(b.id);
        } else fail(400,'请核对账单、状态和金额。');
      });
      return {query:id?'focus='+id+'&saved=1':'plan=1&saved=1'};
    }
    function manual(row) {
      const b=latest(row.id);
      if (b?.launched===row.launched) run('UPDATE cost_books SET manual=1,revision=revision+1 WHERE id=?',b.id);
    }
    function settings(p) {
      const check=(k,title)=>'<label><input type="checkbox" name="'+k+'" value="yes" '+(p[k]?'checked':'')+'> '+title+'</label>';
      const rates=p.rates?.source===priceId() && p.rates.currency===p.currency?p.rates.values:[];
      return `<article><strong>自动记账与 AI 预算分配</strong>
        <div class="tiles">${check('costs','启用任务账本') }${check('timer','开始处理时自动计时')}
        ${check('meter','记录 AI 调用费用')}${check('imports','自动导入外部支出')}${check('allocate','允许 AI 分配剩余预算')}</div>
        <small>需启用本地 ROI 和任务账本。计时持续到暂停、切换任务、搁置或上线，关闭页面也会计时。修改时薪或币种会暂停计时。预算分配还需授权 AI 调分和重排计划，只影响安排，不会付款。</small>
        <details><summary>AI 费用与外部支出设置</summary>
        ${hiddenInput('pricing',priceId())}<p>模型 ${esc(env.SEO_AI_MODEL||'未配置')} · 每百万 token 的单价（计划币种）</p>
        <div class="tiles">${['inputPrice','outputPrice','cachedPrice'].map((k,i)=>field(k,['输入','输出','缓存输入'][i],rates[i],0,1000000,0.000001,true)).join('')}</div>
        <small>优先记入接口返回的同币种费用。可留空，按用量估算时请填写输入和输出单价，缓存单价留空按输入计。切换币种后需重新填写单价。估价及未知费用需核对后才用于 ROI。报告和策略分析单列公共费用。</small>
        <p>外部账单由你的记账系统写入 DATA_DIR/${file}。每行一个 JSON，任务编号和轮次见任务账本。</p></details></article>`;
    }
    const states={running:'计时中',confirmed:'已确认',billed:'接口返回',unknown:'待核对',estimated:'估算待核对',pending:'请求中'};
    function render(user,p,row,b) {
      const s=b?total(b):{entries:[],ms:0,labor:0,ai:0,extra:0,sum:0};
      const c=b?.currency||p.currency,format=n=>money(n,c);
      const post=body=>submit(user,p,(row?identity(row):hiddenInput('sharedBook',b.id))+hiddenInput('costStamp',costStamp(b,p,row?.id||''))+body);
      const entry=r=>`<p>${esc(r.label)} · ${r.amount==null?r.kind==='labor'?format(labor(r)):'金额未知':format(r.amount)}
        <small>${when(r.created)} UTC · ${states[r.status]} ${r.kind==='labor'?duration(elapsed(r))+' · 时薪 '+r.hourly:''}</small></p>
        ${['estimated','unknown'].includes(r.status)?post(hiddenInput('entry',r.id)+field('bill','核对账单金额（'+c+'）',r.amount==null?'':r.amount/million,0,1e8,0.000001)+button('确认费用','planSettle')):''}`;
      return `<details><summary>${row?'任务账本':'公共 AI 费用'} · ${format(s.sum)}
        ${s.running?' · 计时中':''}${s.unknown || s.estimated?' · 待核对':''}${b?.manual?' · 采用手动总额':''}</summary>
        ${row?`<p>${duration(s.ms)} · 人工 ${format(s.labor)} · AI ${format(s.ai)} · 其他 ${format(s.extra)}</p>
          ${p.currency!==c?'<small>本轮按 '+c+' 记账。请先切回该币种再继续计时，不自动换算。</small>':''}
          ${p.timer && row.state==='doing' && p.currency===c?post(button(s.running?'暂停计时':'继续计时','planTimer')):''}
          <small>轮次 ${b?.cycle||(latest(row.id)?.cycle||0)+1} · ${c} · 刷新查看最新时长</small>
          ${p.imports?'<small>导入用任务编号 <code>'+esc(row.id)+'</code></small>':''}
          ${b?.manual && s.entries.length?post(button('改用账本合计','planAutoTotal','class="secondary"')):''}
          ${post('<label>其他实际支出<input name="label" maxlength="80" placeholder="例如，外包校对" required></label>'+
            field('amount','支出金额（'+c+'）','',0,1e8,0.000001)+button('记入支出','planExpense'))}`:'<small>全站分析单独统计，不重复计入各任务。</small>'}
        ${s.unknown || s.estimated?'<p>合计包含估价，未计入未知费用。'+(row && !b?.manual?'自动 ROI 等待核对。':'请核对账单。')+'</p>':''}
        ${s.entries.map(entry).join('')||'<p>暂无明细</p>'}</details>`;
    }
    function panel(user,p) {
      if (!active(p)) return '';
      const shared=all("SELECT * FROM cost_books WHERE scope=? AND task='' ORDER BY cycle DESC",scope);
      return `<article><strong>成本跟踪</strong>
        <p>${[p.timer?'自动计时':'',p.meter?'AI 计费':'',p.imports?'支出导入':'',p.allocate?'AI 预算分配':''].filter(Boolean).join(' · ')||'任务账本已开启'}</p>
        <small>在任务详情中查看明细并核对费用。${esc(importInfo)}</small>
        ${shared.map(b=>render(user,p,null,b)).join('')}</article>`;
    }
    const details=(user,p,row)=>active(p)?render(user,p,row,book(row.id,p)):'';
    return {committed,configure,settings,panel,details,change,transition,restart,beginAI,manual,ingest,active};
  };
})(typeof window!=='undefined'?window:globalThis);
