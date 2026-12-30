// Included only in private server bundles. pageBlocks is serialized alongside this function.
(function(global) {
  global.QuestSitePublishing=function publishing(ctx) {
    const {site,live,store,db,one,all,run,token,digest,esc,fail,form,hiddenInput,button,when}=ctx;
    const blocks=pageBlocks(esc);
    const home=store+'admin/tasks';
    const pages=site.editor.pages.map(p=>{
      const {path,label}=site.insightTools.find(t=>t.id===p.id);
      const key=digest(JSON.stringify([site.base,live,p.id,path]));
      return {...p,path,label,key,file:(path||'')+'index.html',url:site.base+(path??'#tool-'+p.id)};
    });
    const shared=pages[0].path===null;
    db.exec(`CREATE TABLE IF NOT EXISTS seo_versions(
      seq INTEGER PRIMARY KEY,page TEXT NOT NULL,created INTEGER NOT NULL,task TEXT,restored INTEGER,
      previous TEXT NOT NULL,content TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS seo_history ON seo_versions(page,seq);
      CREATE INDEX IF NOT EXISTS seo_source ON seo_versions(task);
      CREATE TABLE IF NOT EXISTS seo_drafts(
      id TEXT PRIMARY KEY,page TEXT NOT NULL,created INTEGER NOT NULL,stamp TEXT NOT NULL,
      task TEXT,version INTEGER,restored INTEGER,content TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS seo_pending ON seo_drafts(task,created);`);
    const byId=id=>pages.find(p=>p.id===id);
    const latest=p=>one('SELECT seq,content,task FROM seo_versions WHERE page=? ORDER BY seq DESC LIMIT 1',p.key);
    // In a hash-based toolbox only metadata is shared. Each panel owns its tutorial and FAQ.
    function current(p) {
      const last=latest(p);
      const doc=last?JSON.parse(last.content):{...p.initial};
      let head=last;
      if (shared) {
        for (const other of pages) {
          const v=latest(other);
          if (v && (!head || v.seq>head.seq)) head=v;
        }
        if (head) {
          const meta=JSON.parse(head.content);
          doc.title=meta.title;
          doc.desc=meta.desc;
        }
      }
      const stamp=digest(JSON.stringify([p.key,head?.seq,doc]));
      return {doc,stamp,last,head};
    }
    // The next analysis should quote the live title, including after a server restart.
    function updateTitle(p,doc) {
      for (const t of site.insightTools) if (shared || t.id===p.id) t.title=doc.title;
    }
    for (const p of shared?pages.slice(0,1):pages) updateTitle(p,current(p).doc);
    function render(html,file) {
      const items=pages.filter(p=>p.file===file);
      if (!items.length) return html;
      const slots=new Map();
      let top=0;
      for (const p of items) {
        const v=latest(p);
        if (!v) continue;
        const doc=JSON.parse(v.content);
        slots.set(p.id,blocks.help(doc));
        if (v.seq>top) {
          top=v.seq;
          slots.set('meta',blocks.meta(doc));
          slots.set('intro',esc(doc.desc));
          if (!shared) slots.set('schema',blocks.schema(doc,p.h1,p.url,!!p.path));
        }
      }
      return html.replace(/<!--seo:([a-z]+)-->([\s\S]*?)<!--\/seo-->/g,(_,key,original)=>slots.get(key)??original);
    }

    // Local English copy for the nine supported tools. Never publish arbitrary search text as a claim.
    const examples={
      words:['Count Words and Characters','Paste a draft to check its length and estimated reading time as you edit.',
        'Try “One small step” and check that the counter shows three words.','Do spaces count as characters?','Yes. Spaces and line breaks count toward the character total.'],
      discount:['Calculate Two Discounts','Enter the price and two successive discounts to see the amount saved and the final price.',
        'Try $100 with two 20% discounts. The final price should be $64.','Why do two 20% discounts save only 36%?','The second 20% comes off $80, so it saves $16 in addition to the first $20.'],
      percent:['Calculate a Share or Change','Find a percentage of a number, compare a part with a total, or measure growth from a starting value.',
        'Choose Percentage of a number and try 15% of 200. Check that the result is 30.','How do I check a percentage increase?','Subtract the starting value from the final value, divide by the starting value and multiply by 100. A zero starting value is undefined.'],
      timer:['Start, Pause and Resume','Set a countdown in minutes and seconds. Pause when interrupted or reset to start over.',
        'Test a 10-second countdown before starting a longer session.','Will I hear an alarm?','No. Watch the timer or the tab title and keep this page open.'],
      compress:['Reduce Image File Size','Adjust image quality and dimensions, compare file sizes and download a smaller JPEG or WebP when the result looks right.',
        'Compare two exports of the same photo at different JPEG quality settings. Check the file sizes and inspect the preview.','How can I make a photo smaller without cropping it?','Lower the longest edge and keep the original aspect ratio. Check the resulting dimensions before downloading.'],
      pdf:['Convert JPG to PDF','Combine photos into one document with a separate page for each image.',
        'Add two photos, arrange them and choose a paper size before pressing Create PDF.','Can I reorder the pages?','Use the arrows beside each filename, then create and download a new PDF.'],
      crop:['Crop a Photo in Your Browser','Select a frame and adjust its size and position before downloading.',
        'Start with a square frame. Move it over your subject and leave space around the edges.','Will cropping stretch the image?','No. Only pixels inside the selected area are kept.'],
      rotate:['Rotate and Flip Images','Turn a photo in quarter turns or mirror it, then save the result.',
        'Select No rotation and Horizontal mirror to flip a photo from left to right.','Does rotation crop the image?','A quarter turn swaps the width and height and keeps the entire picture.'],
      resize:['Resize Images in Pixels','Choose an exact frame or leave one side blank for a proportional resize.',
        'Try a 1080 pixel square. Compare Fit without cropping with Fill with center crop.','Can I keep the original proportions?','Fill in only the width or height. The other dimension is calculated automatically.'],
      convert:['Convert JPEG, PNG and WebP','Choose an image format, preview the result and save the converted file. Use PNG or WebP for transparent graphics.',
        'Try converting a transparent PNG to WebP and check the edges in the preview.','Which format keeps a transparent background?','Use PNG or a supported WebP export. JPEG fills transparent areas with white.'],
      json:['Format, Validate and Minify','Paste JSON to check syntax, set indentation, or remove whitespace. Copy the formatted result or download a JSON file.',
        'Try {"items":[1,2]} and select Format. Check that each array item starts on a new line.','Why does JSON with a trailing comma fail?','JSON does not allow a comma before a closing bracket or brace. Remove the last comma and format again.'],
      qr:['Create and Download a PNG','Turn a URL or text into a QR code. Choose the PNG resolution, preview the code and scan it before sharing.',
        'Generate a code for a complete https:// URL and scan the preview with your phone. Verify the destination before printing.','How do I check a printed QR code?','Keep the white border, print a sample at the intended size and scan it from the expected distance.'],
      timestamp:['Convert Seconds or Milliseconds','Convert Unix timestamps to local time and UTC, or pick a UTC date to calculate a timestamp.',
        'Try 1704067200 seconds and 1704067200000 milliseconds. Both represent January 1, 2024 at 00:00 UTC.','Why does the converted date look wrong?','Check the unit first. A value in milliseconds is 1,000 times the corresponding value in seconds.']
    };
    // Use approved wording for the matched intent. A query may contain personal data or misleading claims.
    const topics={
      words:[/reading|minutes/,'Estimate Reading Time','Check how long a draft takes to read at 200 words per minute.'],
      discount:[/double|stack|two/,'Apply Two Discounts in Order','Check a second markdown against the reduced price.'],
      percent:[/change|increase|growth/,'Calculate Percentage Change','Compare a final figure with a nonzero starting value.'],
      timer:[/study|focus/,'Time a Focus Session','Start a silent countdown and follow the time in the tab title.'],
      compress:[/jpeg|jpg/,'Reduce JPEG File Size','Compare JPEG quality settings and download the result.'],
      pdf:[/merge|combine|multiple/,'Combine JPG Images Into One PDF','Choose your page order and save a single PDF without uploading your photos.'],
      crop:[/avatar|profile|square/,'Crop a Square Profile Photo','Use the square frame to center your subject.'],
      rotate:[/flip|mirror/,'Flip an Image Horizontally','Choose No rotation and Horizontal mirror to reverse the image.'],
      resize:[/square|crop/,'Resize a Photo Without Cropping','Fit your photo into a square with padding and keep the entire frame.'],
      convert:[/png.*webp/,'Convert PNG to WebP','Export a transparent PNG as WebP in a supported browser.'],
      json:[/minif|compact/,'Minify JSON','Remove whitespace outside strings while keeping keys in their original order.'],
      qr:[/url|link|website/,'Make a QR Code for a URL','Enter a full web address and download a scannable PNG.'],
      timestamp:[/millisecond|\bms\b/,'Convert Milliseconds to UTC','Compare a millisecond timestamp with the equivalent time in seconds.']
    };
    const normalize=s=>s.trim().toLowerCase().replace(/\s+/g,' ');
    function generate(p,seed,original) {
      const [benefit,summary,example,question,answer]=examples[p.id];
      const query=normalize(seed.keyword||'');
      const tutorial=seed.goal==='补充教程' || /\b(how|example|guide|tutorial)\b/.test(query);
      const usage=seed.goal==='改善操作流程' || seed.goal==='优化高频操作';
      const quick=tutorial || usage;
      const [pattern,intent,intro]=topics[p.id];
      const matched=pattern.test(query);
      const headline=(tutorial?'How to ':'')+(matched?intent:benefit);
      const label=shared?site.editor.homeTitle:p.label;
      const title=shared?label+' – '+p.keyword+' and More':label+' – '+headline;
      const steps=original.steps.slice();
      if (!steps.includes(example) && (steps.join('\n')+'\n'+example).length<=4000) steps.push(example);
      const desc=(shared?'Use '+p.keyword+' alongside other browser tools. ':'')+(matched?intro:summary)+
        (quick && steps.includes(example)?' Try the example in the guide.':'');
      const faq=original.faq.slice();
      if (faq.length<10 && !faq.some(f=>normalize(f.question)===normalize(question))) faq.unshift({question,answer});
      return {title:title.length<=160?title:p.keyword+' – '+headline,desc,
        steps,faq};
    }
    function edited(f) {
      const read=(name,max)=>{
        const value=(f.get(name)||'').replace(/\r\n?/g,'\n').trim();
        if (value.length>max || value.includes('\0')) fail(400,'内容过长或含无效字符，请返回检查。');
        return value;
      };
      const title=read('title',160),desc=read('desc',500);
      const steps=read('guide',4000).split('\n').map(s=>s.trim()).filter(Boolean);
      if (!title || !desc || !steps.length) fail(400,'请填写标题、描述和使用教程。');
      const faq=[];
      for (let i=0;i<10;i++) {
        const question=read('q'+i,200),answer=read('a'+i,2000);
        if (!question && !answer) continue;
        if (!question || !answer || faq.some(v=>normalize(v.question)===normalize(question)))
          fail(400,'请补全每组问答并合并重复问题。');
        faq.push({question,answer});
      }
      return {title,desc,steps,faq};
    }

    const lifetime=7*86400000;
    function save(p,stamp,content,task=null,version=null,restored=null,isAI=false) {
      const id=(isAI?'ai-':'')+token(),now=Date.now();
      run('DELETE FROM seo_drafts WHERE created<?',now-lifetime);
      run('INSERT INTO seo_drafts VALUES(?,?,?,?,?,?,?,?)',id,p.key,now,stamp,task,version,restored,JSON.stringify(content));
      return {query:'preview='+id};
    }
    function open(id) {
      const draft=one('SELECT * FROM seo_drafts WHERE id=? AND created>=?',id||'',Date.now()-lifetime);
      const p=pages.find(p=>p.key===draft?.page);
      if (!p) fail(404,'草稿不存在或已过期，请从任务中心重新生成。');
      const state=current(p);
      if (draft.stamp!==state.stamp) fail(409,'线上版本已变化，请重新生成并核对预览。');
      return {draft,p,state,doc:JSON.parse(draft.content)};
    }
    function duplicate(p,doc) {
      if (!p.path) return false;
      const docs=[{title:site.editor.homeTitle,desc:site.editor.homeDesc},
        ...pages.filter(other=>p!==other).map(other=>current(other).doc)];
      return docs.some(d=>normalize(d.title)===normalize(doc.title) || normalize(d.desc)===normalize(doc.desc));
    }
    function change(f,task,launch,ai) {
      const action=f.get('action');
      if (action==='seoGenerate') {
        const row=task(f.get('id'));
        if (!['todo','doing'].includes(row.state) || String(row.version)!==f.get('version')) fail(409,'请刷新任务列表。');
        const seed=JSON.parse(row.seed),p=byId(seed.tool || f.get('target'));
        if (!p || (seed.tool && seed.path!==p.path)) fail(400,'请核对任务对应的工具网址。');
        const {stamp,doc}=current(p);
        return save(p,stamp,generate(p,seed,doc),row.id,row.version);
      }
      if (action==='seoRestore') {
        const p=byId(f.get('target'));
        const old=p && one('SELECT seq,previous FROM seo_versions WHERE page=? AND seq=?',p.key,f.get('seq')||'');
        if (!old) fail(404,'找不到此页面版本。');
        const {stamp,doc,last}=current(p);
        const previous=JSON.parse(old.previous);
        if (shared) {
          const own=JSON.parse(last.content);
          for (const field of ['title','desc']) if (own[field]!==doc[field]) previous[field]=doc[field];
        }
        return save(p,stamp,previous,null,null,old.seq);
      }
      if (action==='seoEdit') {
        const {p,draft}=open(f.get('draft'));
        if (draft.restored) fail(400,'历史版本不可编辑。');
        const content=edited(f),isAI=draft.id.startsWith('ai-');
        if (isAI && !ai) fail(400,'请开启 AI 草稿审核。');
        db.exec('BEGIN IMMEDIATE');
        try {
          const result=save(p,draft.stamp,content,draft.task,draft.version,null,isAI);
          if (isAI) ai.edited(draft.id,result.query.slice('preview='.length));
          run('DELETE FROM seo_drafts WHERE id=?',draft.id);
          db.exec('COMMIT');
          return result;
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      }
      if (action!=='seoPublish' || f.get('confirm')!=='yes') fail(400,'请先核对预览并明确确认。');
      if (f.get('publishAt')) fail(400,'已填写预约时间，请使用预约按钮，立即发布前请清空时间。');
      const id=f.get('draft')||'';
      if (id.startsWith('ai-')) fail(400,'请先在 AI 批次中审核并确认发布。');
      const [p]=publish([id],launch);
      return {query:'history='+p.id+'&saved=1'};
    }
    // No network requests inside the transaction. Public versions and task baselines move together.
    let onVersion;
    function publish(ids,launch,record) {
      db.exec('BEGIN IMMEDIATE');
      const changes=[],files=new Set();
      try {
        for (const id of ids) {
          const {draft,p,state,doc}=open(id);
          if (files.has(p.file)) fail(409,'同一网址只能选一份草稿。单页工具箱共用网址。');
          files.add(p.file);
          if (JSON.stringify(state.doc)===draft.content) fail(400,'内容没有变化。');
          if (duplicate(p,doc)) fail(400,'标题或描述与其他页面重复，请先修改。');
          if (draft.task) launch(draft.task,draft.version);
          const now=Date.now();
          if (state.last?.task) {
            run(`UPDATE optimization_tasks SET state='archived',updated=?,version=version+1
                 WHERE id=? AND state='watch'`,now,state.last.task);
          }
          const revision=run('INSERT INTO seo_versions(page,created,task,restored,previous,content) VALUES(?,?,?,?,?,?)',
            p.key,now,draft.task,draft.restored,JSON.stringify(state.doc),draft.content);
          if (onVersion) onVersion(p,draft,revision.lastInsertRowid,now);
          if (record) record(id,revision.lastInsertRowid);
          run('DELETE FROM seo_drafts WHERE id=?',draft.id);
          changes.push({p,doc});
        }
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      for (const {p,doc} of changes) updateTitle(p,doc);
      return changes.map(c=>c.p);
    }

    const submit=(user,fields,label,action,extra='',tail='')=>form(user,'admin/tasks',fields+button(label,action,extra)+tail);
    function entry(row,user) {
      const seed=JSON.parse(row.seed);
      if (row.launched) {
        const v=one('SELECT page,seq FROM seo_versions WHERE task=? ORDER BY seq DESC LIMIT 1',row.id);
        const p=pages.find(t=>t.key===v?.page);
        if (!p) return '';
        const changed=latest(p).seq!==v.seq;
        return `<p>${changed?'该版本已被替换，观察结果仅供参考。':'已发布至 '+esc(p.label)+'。'} <a href="${home}?history=${p.id}">版本记录与回滚 →</a></p>`;
      }
      if (!['todo','doing'].includes(row.state)) return '';
      if (seed.tool && byId(seed.tool)?.path!==seed.path) return '<small>工具网址已变更，请核对原任务。</small>';
      const pending=one('SELECT id,page FROM seo_drafts WHERE task=? AND version=? AND created>=? ORDER BY created DESC LIMIT 1',
        row.id,row.version,Date.now()-lifetime);
      const resume=pending && (site.admin.seoAI || !pending.id.startsWith('ai-')) && pages.some(p=>p.key===pending.page)?'<a href="'+home+'?preview='+pending.id+'">继续查看上次草稿 →</a>':'';
      const select=seed.tool?'':'<label>先核对任务的目标工具<select required name="target"><option value="">选择目标工具</option>'+
        pages.map(p=>'<option value="'+p.id+'">'+esc(p.label)+'</option>').join('')+'</select></label>';
      return submit(user,hiddenInput('id',row.id)+hiddenInput('version',row.version)+select,
        '生成 SEO 草稿并预览','seoGenerate','class="secondary"')+resume;
    }
    const historyLink=`<p><a href="${home}?history=${pages[0].id}">版本记录与回滚 →</a></p>`;
    function history(user,url) {
      const p=byId(url.searchParams.get('history'));
      if (!p) fail(404,'找不到工具。');
      const versions=all('SELECT seq,created,restored,content,previous FROM seo_versions WHERE page=? ORDER BY seq DESC',p.key);
      return `<a href="${home}">← 返回任务列表</a><h2>版本记录与回滚</h2>
        <nav>${pages.map(t=>'<a href="'+home+'?history='+t.id+'"'+(p===t?' aria-current="page"':'')+'>'+esc(t.label)+'</a>').join('')}</nav>
        ${url.searchParams.has('saved') && versions.length?'<article style="background:#edf6f1"><strong>'+
          (versions[0].restored?'已回滚并保留之前的版本。':'已发布，任务已进入观察期。')+'</strong></article>':''}
        <p><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">查看当前页面 ↗</a></p>
        <small>回滚前可以对比内容。确认回滚会新增一条版本记录，已发布的版本仍可找回。替换观察中的版本会搁置原任务。</small>
        ${versions.map((v,i)=>`<article data-version="${v.seq}"><small>${!i?'最新 · ':''}版本 #${v.seq} · ${when(v.created)} UTC · ${v.restored?'回滚到 #'+v.restored+' 之前':'发布'}</small>
          <strong>${esc(JSON.parse(v.content).title)}</strong>
          <small>变更前的标题　${esc(JSON.parse(v.previous).title)}</small>
          ${submit(user,hiddenInput('target',p.id)+hiddenInput('seq',v.seq),'预览回滚到此版之前','seoRestore','class="secondary"')}</article>`).join('')||'<p>此工具仍在使用导出包的初始内容。</p>'}`;
    }

    function editor(user,draft,doc) {
      const field=(label,name,value,max,rows=2)=>`<label>${label}<textarea required name="${name}" maxlength="${max}" rows="${rows}">${esc(value)}</textarea></label>`;
      const items=Array.from({length:Math.min(doc.faq.length+1,10)},(_,i)=>`<label>问题 ${i+1}
        <input maxlength="200" name="q${i}" value="${esc(doc.faq[i]?.question||'')}"></label>
        <label>回答 ${i+1}<textarea rows="2" maxlength="2000" name="a${i}">${esc(doc.faq[i]?.answer||'')}</textarea></label>`);
      return submit(user,hiddenInput('draft',draft.id)+field('SEO 标题','title',doc.title,160)+field('搜索描述及页面简介','desc',doc.desc,500,3)+
        field('使用教程 · 每行一步','guide',doc.steps.join('\n'),4000,6)+'<h2>常见问题</h2><small>整组留空即可删除，最多 10 组。</small>'+items.join(''),
        '保存并更新预览','seoEdit');
    }
    function preview(user,url,task,ai,automation) {
      const {draft,p,state,doc}=open(url.searchParams.get('preview'));
      const rollback=!!draft.restored;
      const review=draft.id.startsWith('ai-') && ai?.review(user,draft,doc,state.doc);
      if (draft.id.startsWith('ai-') && !review) fail(404,'AI 草稿审核未开启。');
      const back=home+(rollback?'?history='+p.id:'');
      const start=review?.back||`<a href="${back}">← ${rollback?'返回版本记录':'返回任务列表'}</a>`;
      if (!rollback && url.searchParams.has('edit')) return start+'<h2>编辑草稿 · '+esc(p.label)+'</h2>'+editor(user,draft,doc);
      const seed=draft.task?JSON.parse(task(draft.task).seed):null;
      const before=state.doc;
      const fields=Object.entries({title:'标题',desc:'描述',steps:'教程',faq:'问答'})
        .filter(([key])=>JSON.stringify(before[key])!==JSON.stringify(doc[key])).map(([,label])=>label);
      const panel=(text,d,newer)=>`<article data-preview="${newer?'after':'before'}" style="${newer?'border-color:#589889;background:#f1faf6':''}">
        <strong>${text}</strong><p><small>${esc(site.base+(p.path||''))}</small>
        <b style="font-size:19px;color:#234aa2">${esc(d.title)}</b><br>${esc(d.desc)}</p><hr style="border:0;border-top:1px solid #ccdad6">
        ${blocks.help(d)}</article>`;
      const issue=!fields.length?'此版本与线上内容相同。':duplicate(p,doc)?'标题或描述与其他页面重复，请修改。':'';
      return `${start}<h2>${rollback?'回滚预览':'发布预览'} · ${esc(p.label)}</h2>
        <small>${seed?esc(seed.goal)+(seed.keyword?' · 搜索词「'+esc(seed.keyword)+'」':''):'恢复至版本 #'+draft.restored+' 之前'}　·　${fields.length?'变更'+fields.join('、'):'无变更'}</small>
        ${review?.summary||''}
        <p>${shared?'单页工具箱共用标题和简介，教程与问答只属于当前工具。':''}搜索摘要仅供预览，描述也会用于页面简介。请核对示例与功能是否一致。</p>
        <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))">
        ${panel('修改前 · 当前线上',before,false)}${panel(rollback?'回滚后':'修改后 · 待发布',doc,true)}</div>
        ${rollback?'':'<p><a href="'+home+'?preview='+draft.id+'&amp;edit=1">编辑标题、描述、教程和问答 →</a></p>'}
        ${issue?'<p>'+issue+'</p>':review?review.actions:submit(user,hiddenInput('draft',draft.id)+
          '<label><input type="checkbox" required name="confirm" value="yes"> 我已核对以上内容，确认更新 '+esc(p.url)+'</label>'+
          '<small>发布时更新当前服务器的页面。'+(rollback?'保留所有版本。':'同时记录上线时间并开始观察。')+' 替换正在观察的版本会搁置原任务。</small>',
          rollback?'确认回滚':'确认并发布','seoPublish','data-publish',rollback?'':automation?.scheduleFields())}`;
    }
    function replaced(row) {
      const v=one('SELECT page,seq FROM seo_versions WHERE task=? ORDER BY seq DESC LIMIT 1',row.id);
      const p=pages.find(t=>t.key===v?.page);
      return p && latest(p).seq!==v.seq;
    }
    function undo(p,seq,taskId,record) {
      const state=current(p);
      if (shared || state.last?.seq!==seq || state.last.task!==taskId) fail(409,'版本已变化。');
      const v=one('SELECT previous FROM seo_versions WHERE page=? AND seq=?',p.key,seq);
      const saved=save(p,state.stamp,JSON.parse(v.previous),null,null,seq);
      publish([saved.query.slice('preview='.length)],null,record);
    }
    return {observe(fn){onVersion=fn;},undo,render,entry,historyLink,history,preview,change,replaced,pages,byId,current,save,open,publish,edited,shared};
  };
})(typeof window!=='undefined'?window:globalThis);
