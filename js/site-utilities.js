/* Export only the selected tool's runtime. Each function runs in a standalone document. */
(function (global) {
  function imageTool(root, $, used=()=>{}) {
    const file = $('file'), format = $('format'), quality = $('quality'), limit = $('limit');
    const run = $('process'), link = $('download'), preview = $('preview');
    const size = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
    let revision = 0, output;
    function clear() {
      revision++;
      if (output) URL.revokeObjectURL(output);
      output = null;
      preview.removeAttribute('src');
      link.removeAttribute('href');
      preview.hidden = link.hidden = true;
      $('error').textContent = $('stats').textContent = '';
      $('answer').textContent = file.files.length ? 'Ready' : 'Choose an image';
      run.disabled = !file.files.length;
      if (quality) $('level').textContent = quality.value + '%';
    }
    async function process() {
      clear();
      const input = file.files[0], token = revision;
      const mime = format.value;
      if (!input) return;
      if (!['image/png','image/jpeg','image/webp'].includes(input.type)) {
        $('error').textContent = 'Choose a PNG, JPEG or WebP file.';
        return;
      }
      if (input.size > 25 * 1024 * 1024) {
        $('error').textContent = 'Use a file up to 25 MB.';
        return;
      }
      if (limit && !limit.validity.valid) {
        $('error').textContent = 'Use a whole-number edge length from 1 to 8192 pixels.';
        return;
      }
      run.disabled = true;
      $('answer').textContent = 'Processing…';
      const url = URL.createObjectURL(input);
      const img = new Image();
      const canvas = document.createElement('canvas');
      try {
        img.src = url;
        await img.decode();
        if (revision !== token) return;
        const w = img.naturalWidth, h = img.naturalHeight;
        const scale = limit ? Math.min(1, Number(limit.value) / Math.max(w,h)) : 1;
        const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
        if (width * height > 16000000 || Math.max(width,height) > 8192) {
          throw new RangeError('Use a smaller image. Output is limited to 16 megapixels and 8192 pixels per side.');
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (mime === 'image/jpeg') {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0,0,width,height);
        }
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img,0,0,width,height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, quality ? Number(quality.value) / 100 : 0.92));
        if (revision !== token) return;
        if (!blob || !blob.size || blob.type !== mime) {
          throw new RangeError('This browser could not encode that format. Choose another format or a smaller image.');
        }
        output = URL.createObjectURL(blob);
        preview.src = link.href = output;
        const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
        link.download = (input.name.replace(/\.[^.]+$/, '') || 'image') + (quality ? '-compressed.' : '-converted.') + ext;
        link.textContent = 'Download ' + format.selectedOptions[0].textContent;
        preview.hidden = link.hidden = false;
        used();
        const savings = (1 - blob.size / input.size) * 100;
        $('answer').textContent = size(blob.size);
        $('stats').textContent = width + ' × ' + height + ' px · Original ' + size(input.size) + ' · ' +
          (savings > 0 ? savings.toFixed(1) + '% smaller' : savings < 0 ? (-savings).toFixed(1) + '% larger' : 'Same size');
      } catch (e) {
        if (revision !== token) return;
        $('answer').textContent = 'No output';
        $('error').textContent = e instanceof RangeError ? e.message : 'Cannot read this file. Try another supported image.';
      } finally {
        canvas.width = canvas.height = 0;
        URL.revokeObjectURL(url);
        if (revision === token) run.disabled = false;
      }
    }
    link.addEventListener('click',event=>{
      if (event.isTrusted && output && !link.hidden && link.href === output) used('download');
    });
    file.onchange = format.onchange = clear;
    if (quality) quality.oninput = limit.oninput = clear;
    run.onclick = process;
    clear();
  }

  function jsonTool(root, $, used=()=>{}) {
    const input = $('json'), output = $('output'), link = $('download');
    let url;
    function clear() {
      if (url) URL.revokeObjectURL(url);
      $('copy').hidden = link.hidden = true;
      $('copy').textContent = 'Copy JSON';
      link.removeAttribute('href');
      output.value = $('error').textContent = '';
      $('answer').textContent = 'Waiting for JSON';
    }
    function render(compact) {
      clear();
      const source = input.value;
      if (!source.trim()) { $('error').textContent = 'Paste JSON first.'; return; }
      try {
        JSON.parse(source);
        // Change whitespace only. A parse/stringify round trip can round IDs or drop duplicate keys.
        const indent = compact ? '' : ' '.repeat(Number($('indent').value));
        let depth = 0, previous = '', result = '';
        const line = () => indent ? '\n' + indent.repeat(depth) : '';
        for (const match of source.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],:]|[^\s{}\[\],:"]+/g)) {
          const token = match[0], closing = token === '}' || token === ']';
          const opened = previous === '{' || previous === '[';
          if (closing) depth--;
          if (closing ? !opened : opened || previous === ',') result += line();
          result += token === ':' && indent ? ': ' : token;
          if (token === '{' || token === '[') depth++;
          if (result.length > 8000000) throw new RangeError('Output too large. Try minifying or use a smaller document.');
          previous = token;
        }
        output.value = result;
        $('answer').textContent = 'Valid JSON';
        url = URL.createObjectURL(new Blob([result], {type:'application/json'}));
        link.href = url;
        $('copy').hidden = link.hidden = false;
        used();
      } catch (e) {
        $('answer').textContent = 'No output';
        $('error').textContent = e instanceof SyntaxError ? 'Invalid JSON. ' + e.message : e.message;
      }
    }
    $('copy').onclick = async () => {
      const value = output.value;
      try {
        await navigator.clipboard.writeText(value);
        if (value === output.value) $('copy').textContent = 'Copied';
      } catch {
        if (value !== output.value) return;
        output.focus();
        output.select();
        $('copy').textContent = 'Selected — copy manually';
      }
    };
    $('format').onclick = () => render(false);
    $('minify').onclick = () => render(true);
    $('clear').onclick = () => { input.value = ''; clear(); input.focus(); };
    input.oninput = $('indent').onchange = clear;
    clear();
  }

  function qrTool(root, $, used=()=>{}, library) {
    const text = $('payload'), canvas = $('qr'), link = $('download');
    library.stringToBytes = library.stringToBytesFuncs['UTF-8'];
    function clear() {
      canvas.hidden = link.hidden = true;
      link.removeAttribute('href');
      $('error').textContent = '';
      $('answer').textContent = 'Ready to generate';
      $('bytes').textContent = new TextEncoder().encode(text.value).length + ' / 2,331 bytes';
    }
    function generate() {
      clear();
      const data = text.value;
      if (!data.trim()) { $('error').textContent = 'Enter some text or a URL.'; return; }
      if (new TextEncoder().encode(data).length > 2331) {
        $('error').textContent = 'Shorten your text to 2,331 UTF-8 bytes or fewer.';
        return;
      }
      try {
        const code = library(0, 'M');
        code.addData(data, 'Byte');
        code.make();
        const n = code.getModuleCount(), cell = Number($('scale').value);
        canvas.width = canvas.height = (n + 8) * cell;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.fillStyle = '#000';
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          if (code.isDark(y,x)) ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);
        }
        link.href = canvas.toDataURL('image/png');
        canvas.hidden = link.hidden = false;
        used();
        $('answer').textContent = canvas.width + ' × ' + canvas.height + ' px';
      } catch (_) {
        $('error').textContent = 'Generation failed. Try a shorter message or a smaller output.';
      }
    }
    text.oninput = $('scale').onchange = clear;
    $('generate').onclick = generate;
    clear();
  }

  function timestampTool(root, $, used=()=>{}) {
    const stamp = $('stamp'), unit = $('unit'), date = $('date');
    let instant = null;
    function reset(message) {
      instant = null;
      $('error').textContent = message || '';
      $('answer').textContent = '—';
      $('local').textContent = $('seconds').textContent = $('milliseconds').textContent = '—';
    }
    function display(ms, manual=true) {
      if (!Number.isSafeInteger(ms) || Math.abs(ms) > 8640000000000000) return reset('Outside the supported date range.');
      instant = ms;
      if (manual) used();
      const d = new Date(ms), iso = d.toISOString();
      const digits = String(Math.abs(ms)).padStart(4,'0');
      const seconds = (ms < 0 ? '-' : '') + digits.slice(0,-3) + (ms % 1000 ? '.' + digits.slice(-3) : '');
      $('error').textContent = '';
      $('answer').textContent = iso;
      $('local').textContent = d.toString();
      $('seconds').textContent = seconds;
      $('milliseconds').textContent = String(ms);
      stamp.value = unit.value === 's' ? seconds : String(ms);
      date.value = d.getUTCFullYear() >= 1 && d.getUTCFullYear() <= 9999 ? iso.slice(0,-1) : '';
    }
    function fromStamp() {
      const raw = stamp.value.trim();
      const sec = unit.value === 's';
      if (!(sec ? /^-?\d+(?:\.\d{1,3})?$/ : /^-?\d+$/).test(raw)) {
        return reset(sec ? 'Enter seconds with up to three decimal places.' : 'Enter whole milliseconds.');
      }
      const [whole, fraction = ''] = raw.replace(/^-/,'').split('.');
      display(Number(whole + (sec ? fraction.padEnd(3,'0') : '')) * (raw.startsWith('-') ? -1 : 1));
    }
    function fromDate() {
      if (!date.value || !date.validity.valid) return reset('Choose a valid UTC date and time.');
      display(date.valueAsNumber);
    }
    stamp.oninput = date.oninput = () => reset();
    $('from-stamp').onclick = fromStamp;
    $('from-date').onclick = fromDate;
    $('now').onclick = () => display(Date.now());
    unit.onchange = () => { if (instant !== null) display(instant,false); };
    stamp.onkeydown = e => { if (e.key === 'Enter') fromStamp(); };
    display(Date.now(),false);
  }

  function imageTemplate(compress) {
    const name = compress ? 'Compress' : 'Convert';
    return {
      id:compress ? 'compress' : 'convert', name:compress ? '图片压缩' : '图片格式转换', icon:'file',
      desc:compress ? '调整画质与尺寸，比较压缩前后大小' : 'PNG、JPEG、WebP 互转',
      mark:compress ? '↘' : '⇄', category:'Images', keyword:compress ? 'Image Compressor' : 'Image Format Converter',
      intro:compress
        ? 'Reduce image file size for the web. Adjust quality and dimensions, compare the result with the original and download a JPEG or WebP file.'
        : 'Convert a PNG, JPEG or WebP image to a new format on your device. Preview the result and download a fresh copy without uploading your photo.',
      controls:`<label>Image file<input type="file" id="file" accept="image/jpeg,image/png,image/webp"></label>
        <small>JPEG, PNG or WebP · Up to 25 MB · Still images</small>
        <label>Output format<select id="format">${compress ? '' : '<option value="image/png">PNG</option>'}<option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label>
        ${compress ? '<label><span>Quality · <b id="level"></b></span><input id="quality" type="range" min="1" max="100" value="78"></label><label>Longest edge (px)<input id="limit" type="number" value="1920" min="1" max="8192" required></label>' : ''}
        <button id="process" disabled>${name} image</button>`,
      result:compress ? 'Compressed file' : 'Converted file',
      details:'<img id="preview" alt="Output preview" hidden><p id="stats"></p><a class="save" id="download" hidden>Download</a>',
      guide:compress
        ? 'Choose a JPEG, PNG or WebP image and select an output format.\nSet the quality and longest edge, then press Compress image. The tool never enlarges an image.\nCompare the sizes before downloading. Try lower quality or a shorter edge to save more space.'
        : 'Choose a JPEG, PNG or WebP image.\nPick the destination format and press Convert image. Choose PNG or WebP to keep transparency.\nCheck the preview and download the result. The pixel dimensions stay the same.',
      question:compress ? 'Why is my file larger?' : 'What happens to transparency?',
      answer:(compress ? 'Re-encoding an optimized file can add bytes. Try a lower quality or a shorter edge. ' : '') +
        'JPEG uses a white background. Only a still frame is exported. Output is limited to 16 megapixels and 8,192 pixels per side. WebP export depends on browser support.',
      runtime:imageTool
    };
  }
  global.QuestSiteUtilities = [
    imageTemplate(true), imageTemplate(false),
    {
      id:'json', name:'JSON 格式化', desc:'校验、缩进、压缩并下载', icon:'list', mark:'{}', category:'Development',
      keyword:'JSON Formatter',
      intro:'Check JSON for syntax errors, format nested data or minify it in your browser. Keep large numbers intact and save the result as a JSON file.',
      controls:`<label for="json">Input JSON</label><textarea id="json" rows="8" spellcheck="false" placeholder='{"items":[1,2,3]}'></textarea>
        <label>Indentation<select id="indent"><option value="2">2 spaces</option><option value="4">4 spaces</option></select></label>
        <div class="actions"><button id="format">Format</button><button class="quiet" id="minify">Minify</button><button class="quiet" id="clear">Clear</button></div>`,
      result:'Validation', details:'<textarea id="output" aria-label="JSON output" rows="10" readonly spellcheck="false"></textarea><button id="copy" class="quiet" hidden>Copy JSON</button><a class="save" id="download" download="result.json" hidden>Download JSON</a>',
      guide:'Paste JSON and select an indentation width.\nSelect Format to validate and add line breaks, or Minify to strip extra whitespace.\nCopy the result or download it as a JSON file.',
      question:'Will large numbers or repeated keys change?',
      answer:'Only whitespace outside strings changes. Key order, repeated keys and number spellings stay intact. Comments, trailing commas and single-quoted strings are invalid JSON.',
      runtime:jsonTool
    },
    {
      id:'qr', name:'二维码生成', desc:'文本或网址转高清 PNG', icon:'wrench', mark:'▦', category:'Sharing',
      keyword:'QR Code Generator',
      intro:'Create a static QR code for a link or text, preview it and download a PNG for print or sharing. Your content is encoded directly on your device.',
      controls:`<label for="payload">Text or URL</label><textarea id="payload" rows="4" spellcheck="false" placeholder="Enter a complete URL or text"></textarea>
        <small id="bytes"></small><label>PNG resolution<select id="scale"><option value="8">Standard · 8 px per module</option><option value="16" selected>High · 16 px per module</option></select></label>
        <button id="generate">Generate QR code</button>`,
      result:'QR preview', details:'<canvas id="qr" role="img" aria-label="Generated QR code" hidden></canvas><a class="save" id="download" download="qr-code.png" hidden>Download PNG</a>',
      guide:'Enter text or a complete URL including https://.\nChoose a PNG resolution and press Generate QR code.\nScan the preview before printing. Keep the white border around the downloaded PNG.',
      question:'Does the code expire?',
      answer:'The QR code contains your exact text, including any spaces. It has no tracking redirect or expiration date. A linked website must still be available. Anyone who scans the code can read the contents.',
      runtime:qrTool
    },
    {
      id:'timestamp', name:'时间戳转换', desc:'秒、毫秒与 UTC 日期双向转换', icon:'compass', mark:'↔', category:'Time',
      keyword:'Unix Timestamp Converter',
      intro:'Convert Unix seconds or milliseconds to UTC and local time. Choose a UTC date to find the matching Unix timestamp or get the current time.',
      controls:`<label>Unix timestamp<input id="stamp" type="text" autocomplete="off" spellcheck="false"></label>
        <label>Input unit<select id="unit"><option value="s">Seconds</option><option value="ms">Milliseconds</option></select></label>
        <div class="actions"><button id="from-stamp">To date</button><button class="quiet" id="now">Now</button></div>
        <label>Date and time (UTC)<input id="date" type="datetime-local" step="0.001" min="0001-01-01T00:00" max="9999-12-31T23:59:59.999" required></label>
        <button id="from-date">To timestamp</button>`,
      result:'UTC · ISO 8601', details:'<p>Local time <b id="local"></b></p><p>Seconds <b id="seconds"></b></p><p>Milliseconds <b id="milliseconds"></b></p>',
      guide:'Select seconds or milliseconds, enter a timestamp and press To date.\nCompare the UTC result with your local time. Use Now to try the current instant.\nFor the reverse conversion, choose a UTC date and press To timestamp.',
      question:'Which time zone should I use?',
      answer:'Unix time starts at midnight UTC on January 1, 1970. Negative values are earlier. The date input uses UTC even if your browser displays a local date format. Local time uses your device’s time zone.',
      runtime:timestampTool
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
