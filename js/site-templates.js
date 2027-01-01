/* Each runtime is embedded verbatim in the exported index.html. Keep it self-contained. */
(function (global) {
  function wordCounter(root, $, used=()=>{}) {
    const text = root.querySelector('textarea');
    const words = Intl.Segmenter && new Intl.Segmenter('en', {granularity:'word'});
    const chars = Intl.Segmenter && new Intl.Segmenter('en');
    function update() {
      used(false);
      const value = text.value;
      let count = 0, length = 0;
      if (words) {
        for (const part of words.segment(value)) if (part.isWordLike) count++;
        for (const part of chars.segment(value)) length++;
      } else {
        count = (value.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length;
        length = Array.from(value).length;
      }
      $('answer').textContent = count.toLocaleString('en-US');
      $('chars').textContent = length.toLocaleString('en-US');
      $('time').textContent = Math.ceil(count / 200) + ' min';
    }
    text.oninput = () => { update(); used(!!text.value.trim()); };
    $('clear').onclick = () => { text.value = ''; update(); text.focus(); };
    $('example').onclick = () => {
      text.value = 'Short sentences make ideas clear. Try editing these words.';
      update();
      text.focus();
    };
    update();
  }

  function discount(root, $, used=()=>{}) {
    const inputs = [...root.querySelectorAll('input')];
    const price = $('answer'), saving = $('saving');
    const rate = $('rate'), error = $('error');
    const money = cents => (cents / 100).toLocaleString('en-US', {style:'currency', currency:'USD'});
    function update() {
      used(false);
      const invalid = inputs.find(i => !i.validity.valid);
      error.textContent = invalid ? 'Enter a price from $0 to $1,000,000 and discounts from 0 to 100. Use up to two decimal places.' : '';
      if (invalid) { price.textContent = saving.textContent = rate.textContent = '—'; return; }
      const [cents, first, second] = inputs.map(i => Math.round(Number(i.value) * 100));
      // Apply each discount in basis points. Round the payable amount to cents at each step.
      const apply = (amount, bps) => Math.round(amount * (10000 - bps) / 10000);
      const final = apply(apply(cents, first), second);
      price.textContent = money(final);
      saving.textContent = money(cents - final);
      rate.textContent = cents ? Number(((cents - final) * 100 / cents).toFixed(2)) + '%' : '—';
    }
    inputs.forEach(i => i.oninput = () => { update(); used(!error.textContent); });
    $('reset').onclick = () => { inputs.forEach(i => i.value = i.defaultValue); update(); };
    update();
  }

  function percentage(root, $, used=()=>{}) {
    const mode = root.querySelector('select'), a = $('a'), b = $('b');
    const modes = {
      of:['Percentage (%)','Amount','Amount × percentage ÷ 100'],
      share:['Part','Total','Part ÷ total × 100'],
      change:['Starting value','Ending value','(End − start) ÷ start × 100']
    };
    function update() {
      used(false);
      const key = mode.value, [first, second, formula] = modes[key];
      $('first').textContent = first;
      $('second').textContent = second;
      $('formula').textContent = formula;
      const x = Number(a.value), y = Number(b.value);
      const n = key === 'of' ? x * y / 100 : key === 'share' ? x / y * 100 : (y - x) / x * 100;
      const error = !a.validity.valid || !b.validity.valid ? 'Enter both numbers.'
        : key === 'share' && !y ? 'The total cannot be zero.'
        : key === 'change' && x <= 0 ? 'Use a positive starting value.'
        : !Number.isFinite(n) ? 'Try smaller numbers.' : '';
      $('error').textContent = error;
      const result = Math.abs(n) >= 1e10 || (n && Math.abs(n) < 0.0001) ? n.toExponential(4) : String(Number(n.toFixed(4)));
      $('answer').textContent = error ? '—' : result + (key === 'of' ? '' : '%');
    }
    mode.onchange = a.oninput = b.oninput = () => { update(); used(!$('error').textContent); };
    $('swap').onclick = () => { [a.value, b.value] = [b.value, a.value]; update(); };
    update();
  }

  function countdown(root, $, used=()=>{}) {
    const mins = $('minutes'), secs = $('seconds');
    const start = $('start'), pause = $('pause');
    const clock = $('answer'), status = $('status');
    const title = document.title;
    let remaining, deadline, interval;
    function paint() {
      const s = Math.ceil(remaining / 1000);
      const pad = n => String(n).padStart(2, '0');
      clock.textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60);
      document.title = (interval ? clock.textContent + ' · ' : '') + title;
    }
    function stop() {
      clearInterval(interval);
      interval = null;
      pause.disabled = true;
      start.disabled = mins.disabled = secs.disabled = false;
    }
    function reset() {
      stop();
      remaining = (Number(mins.value) * 60 + Number(secs.value)) * 1000;
      start.disabled = !mins.validity.valid || !secs.validity.valid || !remaining;
      start.textContent = 'Start';
      status.textContent = start.disabled ? 'Enter 00:01 to 99:59 in whole minutes and seconds.' : 'Ready';
      if (start.disabled) remaining = 0;
      paint();
    }
    function tick() {
      remaining = Math.max(0, deadline - Date.now());
      if (!remaining) {
        stop();
        status.textContent = 'Time’s up!';
        start.textContent = 'Start again';
      }
      paint();
      if (!remaining) document.title = 'Time’s up! · ' + title;
    }
    start.onclick = () => {
      if (!remaining) reset();
      if (start.disabled) return;
      if (start.textContent !== 'Resume') used();
      start.disabled = mins.disabled = secs.disabled = true;
      pause.disabled = false;
      status.textContent = 'Running';
      deadline = Date.now() + remaining;
      interval = setInterval(tick, 200);
      tick();
    };
    pause.onclick = () => {
      tick();
      if (!remaining) return;
      stop();
      paint();
      start.textContent = 'Resume';
      status.textContent = 'Paused';
    };
    document.onvisibilitychange = () => { if (interval) tick(); };
    $('reset').onclick = mins.oninput = secs.oninput = reset;
    reset();
  }

  const templates = [
    {
      id:'words', name:'字数统计', desc:'字数、字符数和阅读时间', icon:'book', mark:'Aa', category:'Writing',
      keyword:'Word Counter',
      intro:'Count words and characters as you type or paste text. Estimate reading time for an article, essay or speech without uploading your draft.',
      controls:`<label for="text">Your text</label><textarea id="text" rows="7" spellcheck="false" autocomplete="off" placeholder="Start typing or paste your draft…"></textarea>
        <div class="actions"><button id="example">Try an example</button><button class="quiet" id="clear">Clear</button></div>`,
      result:'Words', details:'<p>Characters <b id="chars"></b></p><p>Reading time <b id="time"></b></p>',
      guide:'Paste a draft or select Try an example to replace the current text.\nEdit the draft to see the word count, character count and reading time update.\nCopy any edits you want to keep before selecting Clear.',
      question:'How are words and reading time counted?',
      answer:'The counter uses your browser’s word and character boundaries when available, with a simpler letter and number count on older browsers. Characters include spaces and line breaks. Reading time assumes 200 words per minute, rounded up.',
      runtime:wordCounter
    },
    {
      id:'discount', name:'叠加折扣', desc:'计算折后价、节省金额和总折扣', icon:'wrench', mark:'%', category:'Shopping',
      keyword:'Stacked Discount Calculator',
      intro:'Apply two discounts in sequence to see your final price, total savings and effective discount. Compare deals before you check out.',
      controls:`<label>Original price ($)<input id="price" type="number" inputmode="decimal" min="0" max="1000000" step="0.01" value="100" required></label>
        <div class="pair"><label>First discount (%)<input id="one" type="number" inputmode="decimal" min="0" max="100" step="0.01" value="20" required></label>
        <label>Extra discount (%)<input id="two" type="number" inputmode="decimal" min="0" max="100" step="0.01" value="10"></label></div>
        <button id="reset">Reset example</button>`,
      result:'Final price', details:'<p>You save <b id="saving"></b></p><p>Effective discount <b id="rate"></b></p>',
      guide:'Enter the original price in US dollars.\nEnter each discount in order. Leave the extra discount blank for a single sale.\nCompare the final price and total savings. Each price is rounded to cents, excluding tax and shipping.',
      question:'Why do 20% and 10% give 28% off?',
      answer:'The first discount takes $100 down to $80. The second saves 10% of $80, or $8. You pay $72 and save $28 in total.',
      runtime:discount
    },
    {
      id:'percent', name:'百分比计算', desc:'求百分数、占比和增减幅度', icon:'list', mark:'÷', category:'Math',
      keyword:'Percentage Calculator',
      intro:'Find a percentage of a number, calculate a part as a share of the total or compare two values to see the percentage increase or decrease.',
      controls:`<label>Calculation<select id="mode"><option value="of">Percentage of a number</option><option value="share">Part as a percentage</option><option value="change">Percentage change</option></select></label>
        <div class="pair"><label><span id="first"></span><input id="a" type="number" step="any" value="15" required></label>
        <label><span id="second"></span><input id="b" type="number" step="any" value="200" required></label></div>
        <button id="swap">Swap values</button>`,
      result:'Result', details:'<p id="formula"></p>',
      guide:'Choose a calculation. To find 15% of 200, select Percentage of a number.\nEnter 15 for the percentage and 200 for the amount. The result is 30.\nCheck the formula below the result. Use Swap values to reverse the inputs.',
      question:'Which value goes first for percentage change?',
      answer:'Start with the original positive value. A change from 80 to 100 is a 25% increase. Reversing the values gives a 20% decrease.',
      runtime:percentage
    },
    {
      id:'timer', name:'倒计时', desc:'自定义时长、暂停、继续和重置', icon:'compass', mark:'◷', category:'Time',
      keyword:'Countdown Timer',
      intro:'Set a countdown in minutes and seconds for a coffee break, study session or workout. Pause, resume and track the time left in your browser tab.',
      controls:`<div class="pair"><label>Minutes<input id="minutes" type="number" inputmode="numeric" min="0" max="99" value="3" required></label>
        <label>Seconds<input id="seconds" type="number" inputmode="numeric" min="0" max="59" value="0" required></label></div>
        <div class="actions"><button id="start">Start</button><button class="quiet" id="pause" disabled>Pause</button><button class="quiet" id="reset">Reset</button></div>`,
      result:'Time remaining', details:'<p role="status" id="status"></p>',
      guide:'Set up to 99 minutes and 59 seconds and press Start.\nUse Pause and Resume to take a break without losing the time left.\nReset returns to your chosen duration. Editing a paused timer starts a new setup.',
      question:'Will I hear an alarm?',
      answer:'This is a silent timer. The page and tab title show when time is up. Keep the page open. Background tabs may update late, and reloading the page resets the timer.',
      runtime:countdown
    }
  ];

  const utilities = global.QuestSiteUtilities || [];
  templates.push(...utilities);
  const css = `
    *{box-sizing:border-box}
    body{margin:0;background:#f7f7f1;color:#173933;font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
    header,main,footer{width:min(960px,92%);margin:auto}
    header,footer,nav,.actions,.brand,aside p{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
    header,footer,aside p{justify-content:space-between}
    header,footer{padding:20px 0;font-size:.9rem}
    header{border-bottom:1px solid #d3ded5}
    footer{border-top:1px solid #d3ded5;margin-top:36px}
    footer div{max-width:68ch}footer p{margin:6px 0 12px}footer h2{font-size:.95rem}
    a{color:#14614e;text-underline-offset:.22em}
    nav{gap:22px}
    .brand{font-weight:750;font-size:1.05rem}
    .brand span{display:grid;place-items:center;inline-size:40px;block-size:40px;border-radius:13px;background:#163f37;color:#dcf580;font-size:1.2rem}
    h1,h2,p{margin:0}
    h1{font:500 clamp(2.4rem,6vw,4.2rem)/1.07 Georgia,serif;letter-spacing:-.04em;margin:clamp(24px,5vw,54px) 0 14px}
    main>p,section p,details p,footer{color:#48615a}
    main>p{max-width:68ch;font-size:1.07rem}
    article{margin:30px 0 38px;background:white;border-radius:24px;border:1px solid #dce5df;box-shadow:0 12px 28px #17393309;display:grid;grid-template-columns:1.3fr 1fr;padding:12px;gap:10px}
    .controls,aside{display:flex;flex-direction:column;min-width:0;padding:clamp(14px,3vw,30px)}
    .controls{gap:18px;justify-content:center;align-items:flex-start}
    .image-settings{display:contents}
    .pair{display:grid;width:100%;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
    label{width:100%;font-weight:650;font-size:.93rem;display:flex;flex-direction:column;justify-content:space-between;gap:7px}
    input,textarea,select,button{font:inherit;color:inherit;border:1px solid #a9beb7;border-radius:10px;background:#fcfdfb;padding:12px;font-size:1rem;min-width:0}
    input,textarea,select{width:100%}
    input{font-size:1.25rem;font-variant-numeric:tabular-nums}
    textarea{resize:vertical;margin-top:-9px}
    button,summary{cursor:pointer;font-weight:650}
    button{background:#176452;color:white;padding:11px 18px;border-color:transparent}
    .quiet{background:#eff5f0;color:#17483c}
    button:disabled{opacity:.52;cursor:default}
    button:enabled:hover{background:#123d33;color:#fff}
    :focus-visible{outline:3px solid #d07431;outline-offset:2px}
    aside{background:radial-gradient(ellipse at 100% 0,#286458,transparent 80%),#113c34;color:white;border-radius:16px;justify-content:center}
    aside small{font-size:.8rem;text-transform:uppercase;letter-spacing:.12em;font-weight:700}
    .answer{font:600 clamp(2.2rem,5vw,3.8rem)/1.18 system-ui;letter-spacing:-.035em;font-variant-numeric:tabular-nums;color:#defb89;margin:10px 0 22px}
    aside p{padding:12px 0;border-top:1px solid #ffffff45}
    .error{color:#9b3023}
    .error:empty,[hidden],[id$="stats"]:empty{display:none}
    .utility{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
    .utility .answer{font-size:clamp(1.4rem,3vw,2rem);letter-spacing:-.02em}
    .utility aside{gap:12px}
    .utility aside .answer{margin:0 0 5px}
    .utility input{font-size:1rem}
    .utility input[type=file]{padding:10px;overflow:hidden}
    .utility input[type=range]{accent-color:#14614e;padding:0}
    .kb-options{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;width:100%;margin:-10px 0 4px}
    .utility .kb-options button{padding:6px 1px;min-height:40px;font-size:.83rem;line-height:1.15;color:var(--action);background:var(--tint)}
    .utility .kb-options button:is([aria-pressed=true],:hover){color:white;background:var(--action)}
    @media(max-width:360px){.kb-options{grid-template-columns:repeat(2,1fr)}}
    .utility .controls small{margin-top:-12px;color:#48615a}
    .utility textarea{font:1rem/1.5 ui-monospace,monospace;margin:0}
    .utility [id$="output"]{color:#effff9;background:#123831;border-color:#63988b}
    .utility canvas,.utility img{width:100%;max-width:300px;max-height:300px;object-fit:contain;align-self:center;border-radius:6px}
    .utility canvas{image-rendering:pixelated}
    .utility .save{color:#143b32;background:#defb89;font-weight:700;text-align:center;text-decoration:none;border-radius:10px;padding:12px}
    .pdf-pages{display:grid;list-style:none;margin:0;padding:0;gap:8px;width:100%;counter-reset:pages}
    .pdf-pages:empty{display:none}
    .pdf-pages li{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,40px);align-items:center;gap:5px;padding-bottom:8px;border-bottom:1px solid #dae2eb}
    .pdf-pages span{overflow-wrap:anywhere;font-size:.93rem}
    .utility .pdf-pages button{padding:0;min-height:40px;font-size:1.2rem;background:var(--tint);color:var(--action)}
    .utility .pdf-pages button:hover:enabled{background:var(--action);color:white}
    .utility .save:hover{background:#fff}
    .utility aside p{padding:10px 0 0}
    @media(max-width:720px){article.utility{grid-template-columns:100%}.utility [id$="output"]{height:12rem}}
    section{display:grid;grid-template-columns:1fr 1fr;gap:36px}
    h2,summary{font-size:1.1rem}
    section p,details p{margin-top:8px}
    @media(max-width:720px){article,section{grid-template-columns:100%;gap:16px}header{padding:14px 0}article{margin:20px 0 26px}aside{padding:22px}textarea{height:8rem}.answer{margin:4px 0 12px}aside p{padding:7px 0}.actions{gap:6px}button{padding:11px 12px}}
  `;

  const collectionCSS = `
    [hidden]{display:none!important}
    .brand{color:inherit;text-decoration:none;max-width:100%;flex-wrap:nowrap}
    .brand img{display:block;width:44px;height:44px;object-fit:contain}
    .brand span{flex-shrink:0}
    .gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:16px;margin:32px 0 40px}
    .tile{display:flex;flex-direction:column;align-items:flex-start;padding:24px;background:#fff;color:inherit;border:1px solid #dce5df;border-radius:18px;text-decoration:none;box-shadow:0 8px 18px #17393306}
    .tile:hover{border-color:var(--accent);box-shadow:0 6px 24px #17393317}
    .tile-top{display:flex;align-items:center;justify-content:space-between;width:100%;color:var(--action);font-size:1.4rem}
    .tile-top b{display:grid;place-items:center;width:48px;height:48px;background:var(--tint);border-radius:14px}
    .tile strong{font-size:1.17rem;line-height:1.28;letter-spacing:-.02em;margin:20px 0 8px}
    .tile small,.intro{font-size:.96rem;color:var(--muted)}
    .intro{max-width:68ch;font-size:1.07rem}
    .tool-switch{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:24px}
    .tool-switch select{width:min(100%,280px)}
    .tool-heading{font:500 clamp(2.1rem,5.6vw,3.5rem)/1.1 Georgia,serif;letter-spacing:-.035em;margin:28px 0 12px}
    [tabindex="-1"]:focus{outline:0}
    .tool-switch a{font-weight:650}
    .tool-switch.breadcrumb{justify-content:flex-start;font-size:.92rem;color:var(--muted)}
    .instructions:only-child{grid-column:1/-1;max-width:72ch}
    .instructions ol{padding-left:1.5em;margin:8px 0;color:var(--muted)}
    .instructions li+li{margin-top:8px}
    .instructions li::marker{color:var(--action);font-weight:bold}
    .faq h2{margin-bottom:8px}
    .faq details+details{border-top:1px solid #d3ded5;margin-top:12px;padding-top:12px}
    .faq summary{font-size:1rem;color:var(--action)}
    .faq p{white-space:pre-line}
    .related{display:flex;flex-wrap:wrap;align-items:center;margin-top:32px;border-top:1px solid #d3ded5;padding-top:22px;gap:10px;font-size:.95rem}
    .related h2{margin-right:10px}
    .related a{padding:8px 14px;background:var(--tint);border-radius:12px;font-weight:600}
    .related a:hover{background:white}
    @media(max-width:720px){.gallery{gap:12px;margin:22px 0}.tile{padding:18px}.tile strong{margin-top:12px}nav{gap:14px}.tool-switch select{width:100%}}
  `;

  // Use a dark variant for text and buttons even when the chosen swatch is very light.
  function theme(color) {
    const rgb = color.slice(1).match(/../g).map(part => parseInt(part,16));
    const blend = (target,ratio) => 'rgb(' + rgb.map(c => Math.round(c*(1-ratio) + target*ratio)).join(',') + ')';
    const darken = Math.min(1, 108 / Math.max(...rgb,1));
    const action = blend(0,1-darken);
    const bg = blend(255,.965);
    return `:root{--accent:${color};--action:${action};--tint:${blend(255,.89)};--muted:${blend(52,.84)}}
      body{color:${blend(26,.82)};background:${bg}}
      .brand span,button,button:enabled:hover{background:var(--action);color:white}
      .brand span{box-shadow:inset 0 -4px var(--accent)}
      .quiet{color:var(--action);background:var(--tint)}
      a{color:var(--action)}
      button:enabled:hover{filter:brightness(.83)}
      main>p,section p,details p,footer,.utility .controls small{color:var(--muted)}
      aside{background:linear-gradient(145deg,var(--action),${blend(18,.84)})}
      .answer{color:${blend(255,.8)}}
      .utility .save{background:var(--tint);color:var(--action)}
      .utility #output,.utility [id$="-output"]{background:#0003;border-color:#ffffff7a}
      input[type=range],.utility input[type=range]{accent-color:var(--action)}
      header{border-top:4px solid var(--accent)}
      :focus-visible{outline-color:var(--action)}aside :focus-visible{outline-color:white}`;
  }

  const choiceCSS = `
    #analytics-choice{width:min(1000px,91%);margin:12px auto;display:flex;flex-wrap:wrap;align-items:center;
      gap:8px 16px;padding:10px 14px;border:1px solid #dbe1e9;border-radius:12px;background:white;font-size:.9rem;line-height:1.4}
    #analytics-choice p{flex:1 1 300px;margin:0}
    #analytics-choice div{display:flex;gap:8px;flex:1 0 min(230px,100%);max-width:360px}
    #analytics-choice button{flex:1;padding:8px 4px;min-height:44px;font-size:.9rem}
    footer #analytics-choice{width:100%}`;

  const offerCSS = `
    .offers{display:grid;gap:12px;margin:28px 0;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr))}
    .offer{display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:20px;border:1px solid #d3ded5;
      border-radius:16px;background:white;text-decoration:none;color:inherit;min-width:0}
    .offer:hover{border-color:var(--accent)}
    .offer:hover .offer-action{text-decoration:underline}
    .offer-copy{display:grid;gap:4px;flex:1 1 200px;min-width:0}
    .offer-copy strong{font-size:1.1rem;line-height:1.3}
    .offer small,.offer-copy>span{color:var(--muted)}
    .offer-copy .offer-type{font-size:.78rem;font-weight:700;color:var(--action);letter-spacing:.04em;text-transform:uppercase}
    .offer img{display:block;width:min(100%,150px);max-height:100px;object-fit:contain;border-radius:8px}
    .offer-action{font-weight:650;color:var(--action);background:var(--tint);padding:10px 14px;border-radius:10px}
    .offer[data-kind="ad"]{grid-column:1/-1}
    @media(max-width:520px){.offer{padding:16px;gap:12px}.offer img{width:100%;max-height:140px}}
  `;

  function matchesPage(scope,id) {
    return scope === 'all' || scope === id || (id !== 'home' && scope === 'tools');
  }

  function placements(offers,id,esc) {
    const slots = {top:[],middle:[],bottom:[]};
    for (const o of offers) {
      if (!matchesPage(o.scope,id)) continue;
      const commercial = o.kind === 'ad' || o.kind === 'affiliate';
      const link = `<a class="offer" data-kind="${o.kind}" href="${esc(o.url)}" target="_blank" rel="${commercial ? 'sponsored nofollow ' : ''}noopener noreferrer">
        ${o.image ? '<img src="'+o.image+'" alt="">' : ''}
        <span class="offer-copy"><small class="offer-type">${o.label}</small>
          <strong>${esc(o.title)}${(o.kind === 'service' || o.checkout) && o.price.trim() ? ' · '+esc(o.price) : ''}</strong>
          ${o.description.trim() ? '<span>'+esc(o.description)+'</span>' : ''}
          ${o.auto ? '<small>'+(o.membership ? 'Renews every '+o.interval+' until canceled. Cancel in My purchases.' : 'One-time payment · Access your purchase after payment.')+(o.emailDelivery ? ' Delivery by email.' : '')+'</small>' : o.checkout ? '<small>Confirm the total and currency at checkout.</small>' : ''}
          ${o.kind === 'affiliate' ? '<small>We may earn a commission if you buy through this link.</small>' : ''}
        </span>
        <span class="offer-action">${esc(o.action)} <span aria-hidden="true">↗</span></span>
      </a>`;
      slots[o.position].push(o.managed ? '<!--item:'+o.key+'-->'+link+'<!--/item-->' : link);
    }
    return position => slots[position].length ? '<div class="offers" data-position="'+position+'">'+slots[position].join('')+'</div>' : '';
  }

  // Shared by the static generator and the private server, so previews and published markup stay in sync.
  function pageBlocks(esc) {
    function help({steps,faq}) {
      const guide = steps.length === 1 ? '<p>'+esc(steps[0])+'</p>' :
      '<ol>'+steps.map(step => '<li>'+esc(step)+'</li>').join('')+'</ol>';
      const questions = faq.map(({question,answer},i) =>
      `<details${i ? '' : ' open'}><summary>${esc(question)}</summary><p>${esc(answer)}</p></details>`).join('');
      return `<div class="instructions"><h2>How to use</h2>${guide}</div>
    ${questions ? '<div class="faq"><h2>Frequently asked questions</h2>'+questions+'</div>' : ''}`;
    }
    function meta(doc) {
      const title=esc(doc.title),desc=esc(doc.desc);
      return `<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">`;
    }
    function structured(graph) {
      const json = JSON.stringify({'@context':'https://schema.org','@graph':graph}).replace(/</g,'\\u003c');
      return '<script type="application/ld+json">'+json+'</script>';
    }
    function directorySchema(doc,items) {
      return structured([{'@type':'CollectionPage',name:doc.title,url:doc.base,
        description:doc.desc,inLanguage:'en',mainEntity:{
          '@type':'ItemList',numberOfItems:items.length,
          itemListElement:items.map(({label,seo},index)=>({
            '@type':'ListItem',position:index+1,name:label,url:doc.base+seo.path
          }))
        }}]);
    }
    function schema({desc:description,faq},h1,url,child) {
      const graph = [{'@type':'WebApplication',name:h1,description:description,url:url,
        applicationCategory:'UtilitiesApplication',operatingSystem:'Any',inLanguage:'en',
        isAccessibleForFree:true,offers:{'@type':'Offer',price:0}}];
      if (child) graph.push({'@type':'BreadcrumbList',itemListElement:[
        {'@type':'ListItem',position:1,name:'All tools',item:new URL('../',url).href},
        {'@type':'ListItem',position:2,name:h1,item:url}
      ]});
      if (faq.length) graph.push({'@type':'FAQPage',mainEntity:faq.map(({question,answer}) =>
        ({'@type':'Question',name:question,acceptedAnswer:{'@type':'Answer',text:answer}}))});
      return structured(graph);
    }
    return {help,meta,schema,directorySchema,structured};
  }

  const editable=(enabled,key,html)=>enabled?'<!--seo:'+key+'-->'+html+'<!--/seo-->':html;
  function toolHTML({tool:t,content}, prefix, esc, offers, publishing) {
    const slot = placements(offers,t.id,esc);
    const {related} = content;
    const links = related.map(({label,href}) => '<a href="'+esc(href)+'">'+esc(label)+'</a>').join('');
    const scope = markup => markup.replace(/\b(id|for)="([^"]+)"/g, (_,attr,id) => attr+'="'+prefix+id+'"');
    return `${slot('top')}<article id="${prefix}widget" class="${utilities.includes(t) ? 'utility' : ''}" aria-label="${t.keyword}">
      <div class="controls">${scope(t.controls.replace(/\n +\n/g,'\n'))}<p role="alert" class="error" id="${prefix}error"></p></div>
      <aside${t.id === 'timer' ? '' : ' aria-live="polite"'}><small>${t.result}</small><div class="answer" id="${prefix}answer"${t.id === 'timer' ? ' role="timer"' : ''}>—</div>${scope(t.details)}</aside>
    </article>${slot('middle')}
    <section id="${prefix}help">${editable(publishing,t.id,pageBlocks(esc).help(content))}</section>
    ${links ? '<section class="related"><h2>Related tools</h2>'+links+'</section>' : ''}${slot('bottom')}`;
  }

  function runtime(t, prefix) {
    const onUse='typeof trackTool==="function" ? trackTool("'+t.id+'") : undefined';
    const qr = t.id === 'qr' ? ', (' + global.QuestQrLibrary.toString() + ')()' : '';
    return '(' + t.runtime.toString() + ')(document.getElementById("' + prefix + 'widget"), id => document.getElementById("' + prefix + '" + id), ' + onUse + qr + ');';
  }

  // This function is exported with the toolbox. Keep panels mounted so edits, downloads
  // and a running timer survive trips through the directory and browser history.
  function navigate() {
    const home = document.getElementById('tools');
    const panels = [...document.querySelectorAll('[data-panel]')];
    const bar = document.querySelector('.tool-switch');
    const picker = bar.querySelector('select');
    const preview = location.protocol === 'about:';
    function show(hash, focus) {
      const active = panels.find(p => '#' + p.id === hash);
      home.hidden = !!active;
      bar.hidden = !active;
      for (const panel of panels) panel.hidden = panel !== active;
      if (active) picker.value = hash;
      for (const link of document.querySelectorAll('nav [data-help]')) {
        link.setAttribute('href',active ? '#' + active.dataset.panel + '-help' : '#help');
      }
      if (focus) {
        (active || home).querySelector('[tabindex]').focus({preventScroll:true});
        window.scrollTo(0,0);
      }
    }
    function visit(hash) {
      if (preview || hash === location.hash) show(hash,true);
      else location.hash = hash;
    }
    picker.onchange = () => visit(picker.value);
    document.addEventListener('click',e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      const hash = a.getAttribute('href');
      if (hash.startsWith('#tool-') || hash === '#tools') {
        e.preventDefault();
        visit(hash);
      } else if (preview) {
        e.preventDefault();
        document.getElementById(hash.slice(1))?.scrollIntoView();
      }
    });
    function route(focus) {
      const hash = location.hash;
      if (!hash || hash === '#tools' || hash.startsWith('#tool-')) show(hash,focus);
      else if (hash.endsWith('-help') || hash === '#help') {
        show('#tool-' + hash.slice(1,-5),false);
        document.getElementById(hash.slice(1))?.scrollIntoView();
      }
    }
    window.addEventListener('hashchange',() => route(true));
    route(false);
  }

  // HTTP hosts serve directory indexes. A ZIP opened via file: needs explicit filenames.
  function directoryLinks() {
    const local = location.protocol === 'file:';
    for (const link of document.querySelectorAll('a[href$="/"],a[href*="/#preset-"]')) {
      const href = link.getAttribute('href');
      if (local && !href.includes(':')) link.setAttribute('href',href.replace(/\/(?=#preset-|$)/,'/index.html'));
    }
    // Retain old bookmarks when upgrading a single-page toolbox at the same address.
    function followBookmark() {
      if (!location.hash.startsWith('#tool-')) return;
      const tile = [...document.querySelectorAll('[data-legacy]')].find(a => a.dataset.legacy === location.hash);
      if (tile) location.replace(tile.href);
    }
    if (location.protocol !== 'about:') {
      followBookmark();
      window.addEventListener('hashchange',followBookmark);
    }
  }

  // Inline artwork keeps the image starter usable offline, including at a subpath.
  function studioArt(id) {
    const compress = id==='compress';
    const colors = id==='crop' ? ['#efe2ff','#fff4ce','#b794df','#8966b9','#553581'] :
      id==='rotate' ? ['#ffe6ac','#fffde8','#e4aa58','#bd793b','#80451c'] : id==='resize' ? ['#b3e8df','#fff2b4','#6fc2b3','#2c8a83','#155254'] : compress ? ['#b8e0fd','#fff5bf','#618cca','#3265a2','#173c70'] :
      ['#ffddbd','#fffcdd','#ec9c77','#b85049','#733846'];
    const [sky,sun,far,mid,near]=colors;
    const landscape = `<rect width="144" height="104" fill="${sky}"/>
      <circle cx="98" cy="33" r="17" fill="${sun}"/>
      <path d="M0 66L40 24L68 51L83 40L144 87V104H0Z" fill="${far}"/>
      <path d="M26 39L40 24L55 39L44 34L38 39L35 34Z" fill="#fff"/>
      <path d="M0 55Q42 81 90 58T144 45V104H0Z" fill="${mid}"/>
      <path d="M0 76Q31 63 77 81T144 66V104H0Z" fill="${near}"/>`;
    if (id==='pdf') return `<svg class="studio-art" aria-hidden="true" viewBox="0 0 390 160" fill="none">
      <g transform="translate(78 51) rotate(-10) scale(.7)"><rect x="-6" y="-6" width="156" height="116" rx="8" fill="white"/>${landscape}</g>
      <g transform="translate(110 61) rotate(7) scale(.65)"><rect x="-6" y="-6" width="156" height="116" rx="8" fill="white"/>${landscape}</g>
      <path d="M233 16h67l25 25v103h-92Z" fill="white"/><path d="M300 16v25h25" fill="#ed9ca2"/>
      <path d="M248 58h59m-59 12h36" stroke="#f0abac" stroke-width="5"/>
      <rect x="215" y="85" width="91" height="39" rx="7" fill="#b3344b"/><text x="260" y="112" fill="white" text-anchor="middle" font-family="system-ui" font-weight="700" font-size="23">PDF</text></svg>`;
    if (id==='crop' || id==='rotate') {
      const symbol=id==='crop' ?
        '<path d="M156 8v125h132M103 30h132v122" stroke="white" stroke-width="9"/><path d="M156 8v125h132M103 30h132v122" stroke="currentColor" stroke-width="4"/>' :
        '<path d="M86 94a110 66 0 0 1 45-68m-26 0h26l-9 24M304 66a110 66 0 0 1-45 68m26 0h-26l9-24" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
      return `<svg class="studio-art" aria-hidden="true" viewBox="0 0 390 160" fill="none">
        <g transform="translate(123 28) rotate(${id==='crop'?0:12} 72 52)"><rect x="-5" y="-5" width="154" height="114" rx="8" fill="white"/>${landscape}</g>${symbol}</svg>`;
    }
    if (id==='resize') return `<svg class="studio-art" aria-hidden="true" viewBox="0 0 390 160" fill="none">
      <g transform="translate(123 28)"><rect x="-5" y="-5" width="154" height="114" rx="8" fill="white"/>${landscape}</g>
      <path d="M97 52V12h43m110 0h43v40m0 56v40h-43m-110 0H97v-40" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>
      <path d="M65 80H15m14-14L15 80l14 14m296-14h50m-14-14 14 14-14 14" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
    return `<svg class="studio-art" aria-hidden="true" viewBox="0 0 390 160" fill="none">
      <g transform="translate(26 28)"><rect x="-5" y="-5" width="154" height="114" rx="8" fill="white"/>${landscape}</g>
      <path d="M186 80h22m-8-8 8 8-8 8" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <g transform="translate(${compress?'249 46) scale(.65)':'221 28)' }"><rect x="-5" y="-5" width="154" height="114" rx="8" fill="white"/>${landscape}</g>
      ${compress?'<path d="M236 51V35h16m84 0h16v16m0 58v16h-16m-84 0h-16v-16" stroke="currentColor" stroke-width="3"/>':
        '<g font-size="12" font-weight="750" fill="white" text-anchor="middle"><rect x="12" y="103" width="59" height="26" rx="6" fill="#602638"/><text x="41" y="121">PNG</text><rect x="305" y="103" width="72" height="26" rx="6" fill="#602638"/><text x="341" y="121">WebP</text></g>'}
    </svg>`;
  }
  const studioCSS = `
    header,main,footer{width:min(1000px,91%)}
    header{border-top:none;padding:22px 0;border-color:#dbe1e9}
    header nav a{text-decoration:none;font-weight:600}
    header nav a:hover{text-decoration:underline}
    .brand{letter-spacing:-.04em;font-size:1.28rem}
    .brand span{background:var(--accent);box-shadow:none;border-radius:12px}
    h1{font:740 clamp(2rem,5vw,3.4rem)/1.08 system-ui,sans-serif;letter-spacing:-.052em;margin:28px 0 14px}
    #tools h1{font-size:clamp(2.3rem,6vw,4.2rem);text-align:center;margin-top:clamp(32px,5vw,64px)}
    #tools .intro{text-align:center;margin:auto;max-width:59ch}
    .tile{border:1px solid #dde3ef;padding:12px 12px 24px;box-shadow:0 8px 24px #243c740a}
    .studio-art{width:100%;height:auto;display:block;background:#e4f1ff;color:#28539c;border-radius:12px}
    .tile[data-legacy="#tool-convert"] .studio-art{background:#fff0e4;color:#873842}
    .tile[data-legacy="#tool-resize"] .studio-art{background:#dcf5ed;color:#176f66}
    .tile[data-legacy="#tool-crop"] .studio-art{background:#f1eaff;color:#65439a}
    .tile[data-legacy="#tool-rotate"] .studio-art{background:#fff4d8;color:#985717}
    .tile[data-legacy="#tool-pdf"] .studio-art{background:#ffe0e4;color:#a63157}
    @media(max-width:620px){
      header:has(nav a[data-studio-privacy]:nth-child(7):last-child){position:relative}
      header:has(nav a[data-studio-privacy]:nth-child(7):last-child) .brand{max-width:68%}
      header nav:has(a[data-studio-privacy]:nth-child(7):last-child){width:100%;justify-content:space-between;gap:8px}
      header nav a[data-studio-privacy]:nth-child(7):last-child{position:absolute;right:0;top:19px;max-width:30%;overflow-wrap:anywhere}
    }
    .guide-links{display:block;border-top:1px solid #dbe1e9;margin:36px 0;padding-top:24px}
    .guide-links div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:0 28px}
    .guide-links a{display:flex;justify-content:space-between;gap:12px;padding:15px 0;border-bottom:1px solid #dbe1e9;font-weight:600;text-decoration:none}
    .guide-links a:hover{text-decoration:underline}
    .lesson{max-width:70ch;line-height:1.7}
    .lesson .example{background:var(--tint);border-left:4px solid var(--action);padding:18px 22px;margin:24px 0}
    .lesson ol{padding-left:1.6em;margin:30px 0}
    .lesson li{margin:22px 0}.lesson li::marker{font-weight:700;color:var(--action)}
    .lesson h2{font-size:1.2rem;margin-bottom:6px}
    .guide-step{color:var(--action);font-weight:600;text-decoration:underline;text-underline-offset:3px}
    .guide-actions{display:flex;gap:8px;flex-wrap:wrap}
    .guide-open{display:inline-block;background:var(--action);color:white;padding:11px 16px;border-radius:10px;text-decoration:none;font-weight:650}
    .guide-open:hover{filter:brightness(.85)}
    .preset-settings{width:100%}
    .preset-settings summary{font-size:.95rem;color:var(--action);padding:12px;background:var(--tint);border-radius:10px}
    .preset-settings>div{display:flex;flex-direction:column;gap:18px;padding-top:14px}
    @media(min-width:940px){
      .gallery:has(.tile:nth-child(5)){grid-template-columns:repeat(6,minmax(0,1fr))}
      .gallery:has(.tile:nth-child(5)) .tile{grid-column:span 2}
      .gallery:has(.tile:nth-child(5):last-child) .tile:nth-child(n+4){grid-column:span 3}
      .studio-art{height:140px}}
    .tile strong,.tile small{margin-left:12px;margin-right:12px}
    .tile strong{align-self:stretch;font-size:1.35rem;letter-spacing:-.035em}
    .tile strong:after{content:"→";float:right;color:var(--action)}
    .tile small{line-height:1.45}
    .gallery{gap:22px}
    #tools #help{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr))}
    #tools #help,footer{gap:22px}footer{align-items:start}footer div{flex:1 1 270px}
    .utility input[type=file]{padding:12px;background:white;border:1px dashed var(--accent)}
    input::file-selector-button{font:inherit;background:var(--tint);color:var(--action);border:none;border-radius:6px;padding:9px 12px;margin-right:10px;cursor:pointer}
    .utility button{width:100%;min-height:48px}
    .utility aside{background:var(--action)}
    .tool-switch.breadcrumb{font-size:.9rem}
    @media(max-width:620px){header{padding:14px 0;gap:12px}.brand{font-size:1.15rem}.brand span{width:30px;height:30px;border-radius:9px}
    .tool-switch.breadcrumb{margin-top:12px;gap:6px}
    .breadcrumb [aria-current]{flex:1}
    .breadcrumb+h1{margin:14px 0 8px}
    .lesson .example{margin:14px 0;padding:12px 14px}
    .lesson{line-height:1.5}
    .utility{margin-top:14px;padding:6px;gap:6px}
    .utility .controls{gap:14px}
    .utility .controls small{margin-top:-8px}
    .utility .kb-options{margin-top:-6px}
    .utility input[type=file]{padding:8px}
    .utility aside{gap:8px;padding:16px}
    .utility aside img{order:1;max-height:210px}
    .utility .save{scroll-margin:16px}
    .gallery{gap:12px}.gallery:has(.tile:nth-child(5)) .tile{display:grid;grid-template-columns:28% 1fr;gap:2px 10px;align-items:center;padding:12px}
    .gallery:has(.tile:nth-child(5)) .studio-art{grid-row:1/3;min-height:74px}
    .gallery:has(.tile:nth-child(5)) .tile :is(strong,small){margin:0}
    .gallery:has(.tile:nth-child(5)) .tile strong{font-size:1.1rem}
    .tile{padding:10px 10px 16px}.tile strong{margin-top:10px}.intro{font-size:1rem}
    header nav{gap:14px;font-size:.84rem}.studio-art{max-height:134px}.controls{padding:10px}}
  `;

  function directory(items,esc,heading,paged,offers,publishing,studio) {
    const slot = placements(offers,'home',esc);
    const summaries = {
      words:'Count words, characters and reading time.',
      discount:'See your final price after two discounts.',
      percent:'Calculate a share or percentage change.',
      timer:'Set a countdown with pause and resume.',
      compress:'Set a target in KB or adjust quality by hand.',
      crop:'Move the frame to keep the part you want.',
      rotate:'Turn a photo upright or mirror it.',
      pdf:'Put up to 12 photos in one PDF.',
      resize:'Set pixel dimensions and a limit in KB.',
      convert:'Convert between JPEG, PNG and WebP.',
      json:'Validate, format or minify JSON.',
      qr:'Turn text or a link into a scannable PNG.',
      timestamp:'Convert Unix time to a date and back.'
    };
    const cards = items.map(({tool:t,label,seo}) => `<a class="tile" href="${paged ? seo.path : '#tool-'+t.id}"${paged ? ' data-legacy="#tool-'+t.id+'"' : ''}>
      ${studio ? studioArt(t.id) : `<span class="tile-top" aria-hidden="true"><b>${t.mark}</b>↗</span>`}
      <strong>${esc(label)}</strong><small>${summaries[t.id] || t.intro}</small></a>`).join('');
    const gallery = `${heading}${slot('top')}<div class="gallery">${cards}</div>${slot('middle')}`;
    if (studio) {
      const path = id => esc(items.find(item => item.tool.id === id).seo.path);
      const resize = items.some(item=>item.tool.id==='resize');
      const next = (id,text) => items.some(item=>item.tool.id===id) ? ' <a href="'+path(id)+'">'+esc(text)+'</a>' : '';
      return `<div id="tools">${gallery}
        <section id="help"><div><h2>Need a smaller photo?</h2>
        <p><a href="${path('compress')}">Compress a JPG, PNG or WebP</a> to meet an upload limit. Enter 100 or 200 for a limit in KB, or 1000 for 1 MB. Check the byte count before downloading.${next('crop','Crop away extra borders first.')}</p></div>
        <div><h2>Need a different format?</h2>
        <p><a href="${path('convert')}">Convert WebP to JPG</a> for apps that require JPEG. For a transparent logo, choose PNG or WebP. The converter keeps the original dimensions.${next('pdf','Combine photos into one PDF.')}</p></div>
        ${resize ? `<div><h2>Need an exact size?</h2><p><a href="${path('resize')}">Resize an image without cropping</a> to fit a square or portrait frame. For a form that specifies both pixels and KB, choose JPEG and set both limits in one step.</p></div>` : ''}</section>
        ${slot('bottom')}</div>`;
    }
    if (paged) return `<div id="tools">${gallery}
      <section id="help"><div><h2>How to use</h2><p>Select a tool to open its own page. Follow the instructions below the tool to get started.</p></div>
      <div><h2>Save a shortcut</h2><p>Bookmark the tool page to open it directly. Save your work before leaving the page.</p></div></section>${slot('bottom')}</div>`;
    const options = items.map(({tool,label}) => '<option value="#tool-' + tool.id + '">' + esc(label) + '</option>').join('');
    const panels = items.map(item => {
      const {tool:t,label} = item;
      return `<div id="tool-${t.id}" data-panel="${t.id}" hidden>
        <h2 class="tool-heading" tabindex="-1">${esc(label)}</h2><p class="intro">${t.intro}</p>
        ${toolHTML(item,t.id+'-',esc,offers,publishing)}</div>`;
    }).join('');
    return `<div id="tools">${gallery}
      <section id="help"><div><h2>How to use</h2><p>Choose a tool above. Use the tool menu to switch without clearing your work.</p></div>
      <div><h2>Keep a shortcut</h2><p>Bookmark a tool to open it directly. Only the tool name is included in the link, never your inputs.</p></div></section>
      ${slot('bottom')}</div><div class="tool-switch" hidden><a href="#tools">← All tools</a><select aria-label="Switch tools">${options}</select></div>${panels}`;
  }

  // Never request ads from the editor, a local file, or a copy on another origin.
  function loadAutoAds() {
    if (window.top !== window || location.protocol !== 'https:') return;
    const page = document.querySelector('link[rel="canonical"]');
    if (!page) return;
    const expected = new URL(page.href);
    const directory = path => path.replace(/\/(index\.html)?$/, '');
    if (expected.origin !== location.origin || directory(expected.pathname) !== directory(location.pathname)) return;
    const client = document.querySelector('meta[name="google-adsense-account"]').content;
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + client;
    document.head.append(script);
  }
  const adsPrivacy = `<p>Google and other third-party vendors may use cookies to serve ads based on prior visits to this and other sites.
    Google and its partners may personalize ads using these cookies. See <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">how Google uses data</a>
    and <a href="https://www.google.com/settings/ads" rel="noopener noreferrer">manage personalized ads</a>.</p>`;

  const imageGuides = [
    {
      tool:'compress', path:'how-to-compress-image-to-100kb/', title:'How to compress an image to 100 KB',
      presets:[
        ['100kb','Compress to 100 KB',{format:'image/jpeg',quality:78,limit:1200,target:100}],
        ['under-100kb','Under 100 KB',{format:'image/jpeg',quality:78,limit:1200,target:99}]
      ],
      desc:'Meet a photo upload limit in your browser. Set a target in KB, check the exact bytes and keep small details legible before sending the file.',
      example:'100 KB = 100,000 bytes. For a form that says “under 100 KB”, use 99 KB.',
      steps:[
        ['Check the upload rules','Look for accepted formats and minimum dimensions. A 600 × 600 profile picture can still exceed a 100 KB limit. If the form requires a square, crop the original first.','crop','Crop a square photo'],
        ['Start with a single export','Select the original photo. Choose JPEG for a typical photo or WebP if the form accepts it. Start at 78% quality. For a 1200 × 800 photo, use 1200 as the longest edge. Enter 100 in Target size and press Compress image.'],
        ['Check the actual file','The compressor lowers quality first and can then reduce pixel dimensions. Read the exact byte count and final width and height beside the download. Zoom in on text, faces and signatures before using the copy.'],
        ['If the upload still fails','For a strict 50 KB limit, try 49. For a decimal 1 MB limit, enter 1000. If the dimensions are now too small, remove unused borders from the original or try another permitted format. Avoid repeatedly compressing the previous result.','resize','Set fixed dimensions and a KB limit together']
      ]
    },
    {
      tool:'convert', path:'how-to-convert-webp-to-jpg/', title:'How to convert WebP to JPG',
      presets:[['jpg','Convert to JPG',{format:'image/jpeg'}]],
      desc:'Make a WebP photo work with an app that only accepts JPEG. Check transparency, preserve the original dimensions and verify the new file.',
      example:'A 1600 × 900 WebP produces a 1600 × 900 JPG. Transparent pixels become white.',
      steps:[
        ['Check whether JPEG fits the image','JPEG is widely accepted for photos. If you need a transparent logo, choose PNG instead. This converter exports a single frame, so keep the original for animated images.'],
        ['Convert the image data','Open the converter and choose the WebP file. Select JPEG and press Convert image. The browser decodes and saves new image data. Renaming the extension alone leaves the original WebP data unchanged.','rotate','Fix a sideways photo before conversion'],
        ['Review edges and size','Look closely at text and transparent edges in the preview. White artwork may disappear against the new white background. The JPG can be larger because the two formats store detail differently.'],
        ['Save the right copy','Download the .jpg file and open it in the destination app. If there is also a size limit, start over with the WebP in the compressor and select JPEG there to avoid a second lossy export.','pdf','Combine the finished JPGs into a PDF']
      ]
    },
    {
      tool:'resize', path:'resize-image-without-cropping/', title:'How to resize an image without cropping',
      presets:[['fit-800','Resize to 800 px wide',{preset:'',width:800,height:'',framing:'fit',format:'image/png',target:''}]],
      desc:'Keep an entire photo in a square or portrait frame. Compare proportional resizing, padding and center cropping with a 1600 × 900 example.',
      example:'A 1600 × 900 landscape photo becomes 800 × 450 when you set only the width to 800.',
      steps:[
        ['For a web page, set one side','Choose Custom size. Enter the desired width and clear the height field. The resizer calculates the height from the original proportions. The same approach works when only the height is fixed.'],
        ['For a square post, keep the whole scene','Choose the 1080 × 1080 preset and Fit without cropping. A landscape photo will have space above and below it. For a 4:5 portrait frame, choose 1080 × 1350.'],
        ['Decide how to fill the space','JPEG creates white padding. PNG and supported WebP exports leave it transparent. A destination app may display transparent areas against its own background. Use JPEG if the border must stay white.'],
        ['Check the preview','Look for missing edges and verify the output dimensions. Fill with center crop removes part of a photo when its proportions differ from the frame. Choose Fit if you need all four edges. Enlarging a small source cannot restore detail.','crop','Choose the crop position manually']
      ]
    },
    {
      tool:'crop', path:'crop-square-profile-picture/', alsoFor:'resize', title:'How to crop a square profile picture',
      presets:[['square','Crop a square at 80%',{ratio:1,zoom:80,horizontal:50,vertical:50,format:'image/png'}]],
      desc:'Frame a profile photo for square and circular avatars. Move the crop around the subject, check the corners and export without stretching.',
      example:'On a 1600 × 900 original, a square frame at 80% produces a 720 × 720 crop.',
      steps:[
        ['Choose the square frame','Select a still photo and choose Square. The largest possible square is limited by the shorter edge of the photo. Move the frame size slider to keep more of the surroundings or focus on a face.'],
        ['Move the subject into view','Drag on the preview or use the two position sliders. To include a face on the far right, drag the frame to the right. If a slider is disabled, shrink the frame to make room.'],
        ['Allow for a circular mask','Keep eyes, hair and important details away from the corners. The downloaded image is square, even if the profile app later displays it inside a circle.'],
        ['Check the final resolution','Press Crop image and check the pixel count. If you need 400 × 400, start with a crop at least that large, save a PNG and use the resizer for the final dimensions.','resize','Resize the cropped picture']
      ]
    },
    {
      tool:'rotate', path:'rotate-or-mirror-a-photo/', alsoFor:'convert', title:'How to rotate or mirror a photo',
      presets:[['clockwise','Rotate 90° clockwise',{turn:90,flip:'none'}],['mirror','Mirror horizontally',{turn:0,flip:'horizontal'}]],
      desc:'Fix a sideways phone photo, turn an upside-down scan or undo a mirror effect on a selfie. Use lettering to check the result.',
      example:'A 1200 × 800 photo becomes 800 × 1200 after a quarter turn. A horizontal flip keeps both dimensions.',
      steps:[
        ['Find a visual reference','Open the photo and look at the sky, a face or a line of text in the preview. Some browsers already use the orientation saved by a phone, so check the displayed picture first.'],
        ['Choose the turn','If the top of the scene points left, select 90° clockwise. If it points right, select 90° counterclockwise. Use 180° for an upside-down page.'],
        ['Correct reversed text','For an upright selfie with backward lettering, select No rotation and Horizontal mirror. When both controls are active, the flip is applied after rotation, relative to the new frame.'],
        ['Export a new file','Choose PNG for a transparent graphic or JPEG for a photo. Press Rotate image and check the corners and lettering before downloading. Open the downloaded copy to confirm the direction.']
      ]
    },
    {
      tool:'resize', path:'resize-image-to-20kb-or-50kb/', alsoFor:'compress', title:'How to resize an image to 20 KB or 50 KB',
      presets:[20,19,50,49].map(target=>[target+'kb',target===19?'Under 20 KB':target===49?'Under 50 KB':target+' KB',
        {preset:'',width:300,height:400,framing:'fit',format:'image/jpeg',target}]),
      desc:'Meet a file size limit and a pixel requirement in one export. Resize a photo to 20 KB or 50 KB, verify the bytes and keep the requested dimensions.',
      example:'Open the resizer with a 300 × 400 px JPEG preset. The target is a maximum, not an exact size. Choose “Under 20 KB” (19 KB) or “Under 50 KB” (49 KB) for strict limits.',
      steps:[
        ['Read the form before you crop','Check the exact width, height, allowed formats and whether the file must also exceed a minimum size. A 20 KB limit allows 20,000 bytes. If the form says less than 20 KB, enter 19. These examples are not official document specifications.'],
        ['Set the pixels once','Start with your original photo. Enter 300 for width and 400 for height if the form requests those dimensions. Choose Fit to keep the whole subject with padding, or Fill to crop the center. If only width is required, clear the height field.'],
        ['Choose a file size','Select JPEG for a photo. Pick 20 KB or 50 KB under Target size and press Resize image. The resizer adjusts quality without changing the requested pixels. PNG does not have an adjustable quality setting. Try WebP only if the form accepts it.'],
        ['Verify before uploading','Read the exact bytes and dimensions beside the download. Zoom in to check faces, signatures and small text. If the file is too large at minimum quality, try another permitted format or simplify the background. Only reduce dimensions if the form allows it. A maximum size does not guarantee a minimum.']
      ]
    },
    {
      tool:'pdf', path:'combine-jpg-images-into-one-pdf/', alsoFor:'convert', title:'How to combine multiple JPGs into one PDF',
      presets:[['a4','Create A4 PDF',{paper:'a4'}],['letter','Create US Letter PDF',{paper:'letter'}]],
      desc:'Turn phone photos or scans into a single PDF. Sort the pages, choose A4 or US Letter and check text and margins before sharing.',
      example:'For a two-sided document, add the front first and the back second. You should have two pages in one file.',
      steps:[
        ['Prepare the originals','Check that each picture is upright and the corners are visible. Rotate sideways photos first. Crop out the table around a document to give small print more room. Use only material you intend to share.','rotate','Rotate a photo'],
        ['Arrange the page order','Use Add images to select files together or in batches. Check the numbers beside the filenames. Use the up and down arrows to move a page, or the × button to remove it. The list sets the reading order.'],
        ['Pick the right page size','Use A4 or US Letter for printing. Each sheet turns to match its picture and has a small margin. Fit each image removes the margin and allows different page sizes. Transparent areas turn white.'],
        ['Check the downloaded PDF','Press Create PDF and download the result. Open the file, count the pages and zoom in on the smallest type. This creates an image document without searchable text. If it exceeds an upload limit, compress the largest photo and rebuild the PDF.','compress','Compress an image before making the PDF']
      ]
    }
  ];
  function guideLinks(guides,prefix,esc) {
    if (!guides.length) return '';
    return `<section class="guide-links"><h2>Step-by-step guides</h2><div>${guides.map(guide =>
      '<a href="'+prefix+guide.path+'">'+esc(guide.title)+' <span aria-hidden="true">→</span></a>').join('')}</div></section>`;
  }
  function guideBody(guide,item,items,esc) {
    function toolLink(target,label,style,fragment='') {
      return '<a class="'+style+'" data-tool="'+esc(target.tool.id)+'" href="../'+esc(target.seo.path+fragment)+'">'+esc(label)+'</a>';
    }
    const link='<div class="guide-actions">'+guide.presets.map(([key,label])=>
      toolLink(item,label,'guide-open','#preset-'+key)).join('')+'</div>';
    const steps=guide.steps.map(([title,body,id,label])=>{
      const target=id && items.find(row=>row.tool.id===id);
      const action=target ? ' '+toolLink(target,label,'guide-step') : '';
      return '<li><h2>'+esc(title)+'</h2><p>'+esc(body)+action+'</p></li>';
    }).join('');
    return `<div class="lesson"><p class="example">${esc(guide.example)}</p>${link}
      <ol id="help">${steps}</ol>
      ${link}</div>`;
  }

  function studioTool(presets) {
    const run=document.getElementById('process'), link=document.getElementById('download');
    const error=document.getElementById('error');
    // Keep the next action visible without pulling someone back from another part of the page.
    const reveal=new MutationObserver(()=>{
      if (innerWidth>620) return;
      const next=error.textContent ? error : !link.hidden ? link : null;
      if (!next) return;
      const rect=run.getBoundingClientRect();
      if (rect.bottom>0 && rect.top<innerHeight) next.scrollIntoView({block:'nearest'});
    });
    reveal.observe(link,{attributes:true,attributeFilter:['hidden']});
    reveal.observe(error,{childList:true});

    // Only built-in examples are accepted. Neither user values nor files travel in a link.
    const match=presets.find(([key])=>location.hash==='#preset-'+key);
    if (!match) return;
    const fields=match[1];
    for (const [id,value] of Object.entries(fields)) document.getElementById(id).value=value;
    if (!('target' in fields)) return;
    const body=document.querySelector('.image-settings'), settings=document.createElement('details');
    settings.className='preset-settings';
    body.before(settings);
    settings.append(document.createElement('summary'),body);
  }

  function page(t, g, esc, current = null, guide = null) {
    const blocks=pageBlocks(esc);
    const {brand,logo,color,links,items,multi,paged} = g.design;
    const {published,adsense} = g.design.offers;
    const admin=g.base && g.design.offers.admin;
    const publishing=!guide && admin?.publishing && (!paged || current);
    const schema=!g.base ? '' : guide ? blocks.structured([
      {'@type':'Article',headline:guide.title,description:g.desc,url:g.base,inLanguage:'en',isAccessibleForFree:true},
      {'@type':'BreadcrumbList',itemListElement:[
        {'@type':'ListItem',position:1,name:'All tools',item:new URL('../',g.base).href},
        {'@type':'ListItem',position:2,name:guide.title,item:g.base}
      ]}
    ]) : paged && !current ? blocks.directorySchema(g,items) :
      (!multi || current)?blocks.schema({desc:g.desc,faq:(current||items[0]).content.faq},g.h1,g.base,!!current):'';
    const {measurement,verification}=g.design.analytics;
    const tracking=!!g.base && (measurement || admin?.conversion);
    const feed=g.design.imageStudio && g.design.guides.length && g.base ? (current?'../':'')+'guides.xml' : '';
    const verifyTag=g.base && verification && !current?'<meta name="google-site-verification" content="'+esc(verification)+'">':'';
    const disclosure=(measurement?'Google Analytics uses cookies to count page views, successful tool uses, guide links to tools, first and repeat download clicks, and affiliate clicks. ':'')+
      (admin?.conversion?'We use a 30-minute visit cookie to count visits that lead to a verified purchase. ':'')+
      (admin?.conversion && admin.insights?'We link the first tool used successfully to later orders during this visit. ':'')+
      'Tool input and results are excluded. You can change your choice in Privacy.';
    const prompt=admin?.conversion ? 'Allow optional analytics? '+disclosure :
      'Allow Google Analytics cookies to measure visits, tool use and clicks? Tool inputs stay private.';
    const choices=tracking?`<div id="analytics-choice" hidden role="region" aria-label="Optional analytics">
      <p>${prompt} <a href="#privacy">Privacy</a></p>
      <div><button type="button" data-allow>Allow</button><button type="button" data-decline>Decline</button></div></div>`:'';
    const store = current ? '../_store/' : '_store/';
    const offers = published.filter(o => (g.base || !o.checkout) && (!paged || matchesPage(o.scope,current?.tool.id || 'home')))
      .map(o => o.auto ? {...o,url:store+'product/'+o.key,managed:admin?.products} : o);
    const delivery = g.base && g.design.offers.server;
    const client = g.base && adsense.client;
    const autoAds = client && !adsense.verifyOnly;
    const adTags = client ? '<meta name="google-adsense-account" content="'+esc(client)+'">\n' +
      (autoAds ? '<script>('+loadAutoAds.toString()+')();</script>\n' : '') : '';
    const privacy = delivery && !autoAds ? 'The tools process your inputs in this browser.' : autoAds ? 'The tools process your inputs in this browser. This page also loads Google advertising scripts.'
      : 'Inputs stay in this tab. This site does not save or upload them.';
    const home = current ? '../' : multi ? '#tools' : '#top';
    const path = item => (current ? '../' : '') + item.seo.path;
    function target(href) {
      if (!paged || !href.startsWith('#tool-')) return href;
      return path(items.find(item => '#tool-'+item.tool.id === href));
    }
    const name = brand.trim() || (multi ? g.siteName || g.h1 : t.category);
    const mark = logo ? '<img alt="" src="' + logo + '">' :
      '<span aria-hidden="true">' + esc(brand.trim() ? Array.from(name)[0] : t.mark) + '</span>';
    const menu = links.filter(l => l.valid).map(l =>
      '<a href="' + esc(target(l.href)) + '"' + (g.design.imageStudio && l.href==='#privacy' && l.label==='Privacy'?' data-studio-privacy':'') + (l.href === '#help' ? ' data-help' : '') + (l.href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"') + '>' + esc(l.label) + '</a>').join('');
    const heading = `<h1 tabindex="-1">${esc(g.h1)}</h1><p class="intro">${editable(publishing,'intro',esc(g.intro))}</p>`;
    let body, scripts;
    if (current) {
      body = `<nav class="tool-switch breadcrumb" aria-label="Breadcrumb"><a href="../">All tools</a>
        <span aria-hidden="true">/</span><span aria-current="page">${esc(g.h1)}</span></nav>${heading}${guide ? guideBody(guide,current,items,esc) : toolHTML(current,'',esc,offers,publishing)}`;
      scripts = guide ? '' : runtime(t,'');
    } else if (multi) {
      body = directory(items,esc,heading,paged,offers,publishing,g.design.imageStudio);
      scripts = paged ? '' : items.map(({tool}) => runtime(tool,tool.id+'-')).join('\n') + '\n(' + navigate.toString() + ')();';
    } else {
      body = heading + toolHTML(items[0],'',esc,offers,publishing);
      scripts = runtime(t,'');
    }
    if (g.design.imageStudio) {
      const links = g.design.guides.filter(row=>guide ? row!==guide : !current || row.tool===current.tool.id || row.alsoFor===current.tool.id);
      body+=guideLinks(links,current?'../':'',esc);
    }
    if (g.design.imageStudio && current && !guide) {
      const presets=g.design.guides.filter(row=>row.tool===current.tool.id)
        .flatMap(row=>row.presets.map(([key,,fields])=>[key,fields]));
      scripts='('+studioTool.toString()+')('+JSON.stringify(presets)+');\n'+scripts;
    }
    if (paged) scripts = '(' + directoryLinks.toString() + ')();\n' + scripts;
    if (tracking) {
      const scope=new URL(current?'../':'./',g.base).pathname;
      const args=[measurement,admin?.conversion?scope+'_store/visit':'',scope,!!(admin?.conversion && admin.insights)].map(x=>JSON.stringify(x).replace(/</g,'\\u003c')).join(',');
      scripts='const trackTool=('+global.QuestSiteTracking.toString()+')('+args+');\n'+scripts;
    }
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${editable(publishing,'meta',blocks.meta(g))}
<meta name="theme-color" content="${color}">
${logo ? '<link rel="icon" type="image/png" href="' + logo + '">' : ''}
${g.base ? '<link rel="canonical" href="' + esc(g.base) + '">\n<meta property="og:url" content="' + esc(g.base) + '">' : '<meta name="robots" content="noindex">'}
${feed?'<link rel="alternate" type="application/rss+xml" title="Image tool guides" href="'+feed+'">':''}
${verifyTag}${adTags}${editable(publishing && schema,'schema',schema)}
<style>${css.trimEnd()}${collectionCSS}${theme(color)}${tracking ? choiceCSS : ""}${g.design.imageStudio ? studioCSS : ""}${offers.length ? offerCSS : ''}</style>
</head>
<body id="top">
<header><a class="brand" href="${home}">${mark}${esc(name)}</a><nav>${menu}${admin?.products && published.some(o=>o.auto) ? '<a href="'+store+'catalog" rel="nofollow">Shop</a>' : ''}${admin?.accounts ? '<a href="'+store+'account" rel="nofollow">My account</a>' : ''}${delivery && published.some(o=>o.auto) ? '<a href="'+store+'purchases" rel="nofollow">My purchases</a>' : ''}</nav></header>
${choices}<main>
<noscript>Enable JavaScript to use these tools. All calculations run on your device.</noscript>
${body}
</main>
<footer><div><h2 id="about">About</h2><p>${multi ? esc(name) + ' is a collection of free browser tools.' : t.keyword + ' is a free browser tool.'} You can use it without an account.</p>${feed?'<p><a href="'+feed+'">Subscribe to guides (RSS)</a></p>':''}
<h2 id="privacy">Privacy</h2><p>${privacy} The web host may log page requests.${offers.length ? ' External offers open on other sites. Their privacy and payment terms apply there.' : ''}</p>${delivery ? '<p>Orders and access rights are stored on our server. A secure browser cookie lets you retrieve purchases.'+(admin?.accounts ? ' Accounts are optional. We store your username, password hash, session information and linked orders.' : '')+(published.some(o=>o.checkout) ? ' The payment provider processes your payment details.' : '')+(admin?.resend || published.some(o=>o.auto && o.emailDelivery) ? ' For email delivery, your payment email is shared with Resend to send your private access instructions.' : '')+'</p>' : ''}${tracking?'<p>'+disclosure+'</p><button id="analytics-settings" type="button" hidden>Analytics settings</button>':''}${autoAds ? adsPrivacy : ''}${client && adsense.privacy.trim() ? '<p><a href="'+esc(adsense.privacy.trim())+'" target="_blank" rel="noopener noreferrer">Full privacy policy</a></p>' : ''}</div>
${g.email ? '<a href="mailto:' + esc(g.email) + '">' + esc(g.email) + '</a>' : ''}</footer>
<script>${scripts}</script>
</body>
</html>\n`;
  }
  global.QuestSiteTemplates = {templates, page, pageBlocks, imageGuides};
})(typeof window !== 'undefined' ? window : globalThis);
