/* Export only the selected tool's runtime. Each function runs in a standalone document. */
(function (global) {
  function imageTool(root, $, used=()=>{}) {
    const file = $('file'), format = $('format'), quality = $('quality'), limit = $('limit');
    const run = $('process'), link = $('download'), preview = $('preview');
    const target = $('target'), preset = $('preset'), x = $('width'), y = $('height'), framing = $('framing');
    const summary = root.querySelector('.preset-settings summary');
    const size = n => n < 1000 ? n + ' B' : n < 1000000 ? (n / 1000).toFixed(1) + ' KB' : (n / 1000000).toFixed(2) + ' MB';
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
      if (target) {
        for (const button of root.querySelectorAll('[data-kb]')) {
          button.setAttribute('aria-pressed', String(button.dataset.kb === target.value));
        }
        $('budget-note').textContent = preset && target.value && format.value === 'image/png'
          ? 'PNG keeps its quality. If it exceeds the limit, choose JPEG or WebP.'
          : preset ? 'Pixel size stays fixed. JPEG and WebP can reduce quality to fit.'
          : 'Quality and dimensions may decrease to meet the limit.';
      }
      if (quality) $('level').textContent = quality.value + '%';
      if (preset) framing.disabled = !x.value || !y.value;
      if (summary) {
        const pixels = preset ? (x.value || 'Auto') + ' × ' + (y.value || 'Auto') + ' px' : limit.value + ' px max';
        summary.textContent = 'Edit · ' + pixels + ' · ' + format.selectedOptions[0].textContent +
          (target.value ? ' · ' + target.value + ' KB' : '');
      }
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
      if (target && !target.validity.valid) {
        $('error').textContent = 'Enter a whole number from 1 to 25000 KB or leave the target empty.';
        return;
      }
      if (preset && (!x.validity.valid || !y.validity.valid || (!x.value && !y.value))) {
        $('error').textContent = 'Enter a width or height from 1 to 8192 pixels.';
        return;
      }
      const maxBytes = target && Number(target.value) * 1000;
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
        let width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
        if (preset) {
          width = Number(x.value) || Math.max(1, Math.round(w * Number(y.value) / h));
          height = Number(y.value) || Math.max(1, Math.round(h * Number(x.value) / w));
        }
        if (width * height > 16000000 || Math.max(width,height) > 8192) {
          throw new RangeError('Use a smaller image. Output is limited to 16 megapixels and 8192 pixels per side.');
        }
        const ctx = canvas.getContext('2d');
        function draw() {
          canvas.width = width;
          canvas.height = height;
          if (mime === 'image/jpeg') {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0,0,width,height);
          }
          ctx.imageSmoothingQuality = 'high';
          if (preset && x.value && y.value) {
            const factor = (framing.value === 'crop' ? Math.max : Math.min)(width/w, height/h);
            const dw = w*factor, dh = h*factor;
            ctx.drawImage(img,(width-dw)/2,(height-dh)/2,dw,dh);
          } else ctx.drawImage(img,0,0,width,height);
        }
        async function encode(percent) {
          const data = await new Promise(resolve => canvas.toBlob(resolve, mime, percent/100));
          if (revision !== token) throw new Error('Superseded');
          if (!data || !data.size || data.type !== mime) {
            throw new RangeError('This browser could not encode that format. Choose another format or a smaller image.');
          }
          return data;
        }
        draw();
        const ceiling = quality ? Number(quality.value) : 92;
        let blob = await encode(ceiling);
        if (maxBytes && blob.size > maxBytes) {
          if (mime === 'image/png') {
            throw new RangeError('This PNG needs ' + blob.size.toLocaleString('en-US') +
              ' bytes. Try JPEG or WebP, or raise the limit.');
          }
          // Prefer the current dimensions. Redraw from the original, never from a lossy intermediate.
          let low = preset ? 10 : Math.min(35,ceiling), high = ceiling;
          blob = await encode(low);
          if (preset && blob.size > maxBytes) {
            throw new RangeError('Cannot fit ' + width + ' × ' + height + ' px within ' + target.value +
              ' KB at the minimum quality. The smallest tested output was ' + blob.size.toLocaleString('en-US') +
              ' bytes. Try a limit of at least ' + Math.ceil(blob.size / 1000) + ' KB or another accepted format. Dimensions were not reduced.');
          }
          for (let step=0; blob.size>maxBytes && step<8; step++) {
            const ratio = Math.min(.85, Math.sqrt(maxBytes/blob.size)*.94);
            const next = Math.floor(Math.max(width,height)*ratio) / Math.max(w,h);
            width = Math.max(1,Math.round(w*next));
            height = Math.max(1,Math.round(h*next));
            draw();
            blob = await encode(low);
          }
          if (blob.size>maxBytes) throw new RangeError('Target too small. Try a larger KB limit or choose another format.');
          while (low<high) {
            const mid = Math.ceil((low+high)/2);
            const candidate = await encode(mid);
            if (candidate.size<=maxBytes) {
              low = mid;
              blob = candidate;
            } else high = mid-1;
          }
        }
        if (revision !== token) return;
        output = URL.createObjectURL(blob);
        preview.src = link.href = output;
        const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
        link.download = (input.name.replace(/\.[^.]+$/, '') || 'image') + (preset ? '-resized.' : quality ? '-compressed.' : '-converted.') + ext;
        link.textContent = 'Download ' + format.selectedOptions[0].textContent;
        preview.hidden = link.hidden = false;
        used();
        const savings = (1 - blob.size / input.size) * 100;
        $('answer').textContent = size(blob.size);
        $('stats').textContent = width + ' × ' + height + ' px · Original ' + size(input.size) + ' · ' +
          (savings > 0 ? savings.toFixed(1) + '% smaller' : savings < 0 ? (-savings).toFixed(1) + '% larger' : 'Same size') +
          (maxBytes ? ' · Within target (' + blob.size.toLocaleString('en-US') + ' bytes)' : '');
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
    if (target) {
      target.oninput = clear;
      for (const button of root.querySelectorAll('[data-kb]')) {
        button.onclick = () => {
          target.value = target.value === button.dataset.kb ? '' : button.dataset.kb;
          clear();
        };
      }
    }
    if (preset) {
      preset.onchange = () => {
        if (preset.value) [x.value,y.value] = preset.value.split('x');
        clear();
      };
      x.oninput = y.oninput = () => {
        preset.value = '';
        clear();
      };
      framing.onchange = clear;
    }
    run.onclick = process;
    clear();
  }

  // Keep the full-resolution source separate from the small interactive preview.
  function imagesToPdf(root, $, used=()=>{}) {
    const picker=$('file'), list=$('pages'), make=$('process'), size=$('paper');
    const link=$('download'), preview=$('preview'), error=$('error'), answer=$('answer');
    const files=[];
    let version=0, output;
    function invalidate() {
      version++;
      if (output) URL.revokeObjectURL(output);
      output=null;
      preview.removeAttribute('src');
      link.removeAttribute('href');
      link.hidden=preview.hidden=true;
      $('stats').textContent=error.textContent='';
      answer.textContent=files.length ? files.length+' page'+(files.length===1?'':'s')+' ready' : 'Choose images';
      make.disabled=!files.length;
      $('clear').hidden=!files.length;
    }
    function render() {
      invalidate();
      list.replaceChildren();
      files.forEach((file,index)=>{
        const row=document.createElement('li'), name=document.createElement('span');
        name.textContent=(index+1)+'. '+file.name;
        row.append(name);
        for (const [title,sign,step] of [['Move up','↑',-1],['Move down','↓',1],['Remove','×',0]]) {
          const b=document.createElement('button');
          b.type='button';
          b.textContent=sign;
          b.title=title;
          b.setAttribute('aria-label',title+' page '+(index+1));
          b.disabled=!files[index+step];
          b.onclick=()=>{
            files.splice(index,1);
            if (step) files.splice(index+step,0,file);
            render();
            const next=list.children[Math.min(files.length-1,index+step)];
            (next?.querySelector('button:enabled') || picker).focus();
          };
          row.append(b);
        }
        list.append(row);
      });
    }
    picker.onchange=()=>{
      const added=Array.from(picker.files);
      picker.value='';
      if (!added.length) return;
      invalidate();
      if (added.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type) || !f.size)) {
        error.textContent='Select nonempty JPEG, PNG or WebP files. No pages were added.';
      } else if (added.length+files.length>12 || [...files,...added].reduce((n,f)=>n+f.size,0)>60000000 ||
                 added.some(f=>f.size>25000000)) {
        error.textContent='Use up to 12 images, 25 MB each and 60 MB total. No pages were added.';
      } else {
        files.push(...added);
        render();
      }
    };
    size.onchange=invalidate;
    $('clear').onclick=()=>{files.length=0;render();picker.focus();};
    link.onclick=e=>{if (e.isTrusted && output && link.href===output) used('download');};

    // Only ASCII PDF operators and locally encoded JPEG bytes go into the file.
    // PDF cross-reference offsets are byte positions, including every stream delimiter.
    function documentBlob(pages,paper) {
      const parts=[], offsets=[0];
      let length=0;
      function push(data) {
        parts.push(data);
        length+=typeof data==='string'?data.length:data.size;
      }
      function start() {
        offsets.push(length);
        push((offsets.length-1)+' 0 obj\n');
      }
      push('%PDF-1.4\n');
      start();
      push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
      start();
      push('<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>\nendobj\n');
      pages.forEach(({w,h,jpeg},i)=>{
        const id=3+i*3;
        let [pw,ph]=paper==='letter'?[612,792]:[595.28,841.89];
        if (w>h) [pw,ph]=[ph,pw];
        if (paper==='fit') [pw,ph]=[Math.max(1,w*.75),Math.max(1,h*.75)];
        const edge=paper==='fit'?0:18;
        const scale=Math.min((pw-2*edge)/w,(ph-2*edge)/h);
        const dw=w*scale, dh=h*scale;
        const matrix=[dw,0,0,dh,(pw-dw)/2,(ph-dh)/2].map(n=>n.toFixed(4)).join(' ');
        const draw='q\n'+matrix+' cm\n/Photo Do\nQ\n';
        start();
        push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Photo '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>\nendobj\n');
        start();
        push('<< /Length '+draw.length+' >>\nstream\n'+draw+'endstream\nendobj\n');
        start();
        push('<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.size+' >>\nstream\n');
        push(jpeg);
        push('\nendstream\nendobj\n');
      });
      const xref=length;
      push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
      for (const at of offsets.slice(1)) push(String(at).padStart(10,'0')+' 00000 n \n');
      push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
      return new Blob(parts,{type:'application/pdf'});
    }
    make.onclick=async()=>{
      invalidate();
      if (!files.length) return;
      make.disabled=true;
      const token=version, pages=[];
      let cover;
      try {
        for (const file of files) {
          answer.textContent='Preparing page '+(pages.length+1)+' of '+files.length;
          const image=new Image(), url=URL.createObjectURL(file), canvas=document.createElement('canvas');
          try {
            image.src=url;
            await image.decode();
            if (version!==token) return;
            const ratio=Math.min(1,2480/Math.max(image.naturalWidth,image.naturalHeight));
            const w=canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
            const h=canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
            const ctx=canvas.getContext('2d');
            ctx.fillStyle='white';
            ctx.fillRect(0,0,w,h);
            ctx.imageSmoothingQuality='high';
            ctx.drawImage(image,0,0,w,h);
            const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
            if (version!==token) return;
            if (!jpeg?.size || jpeg.type!=='image/jpeg') throw new Error();
            pages.push({w,h,jpeg});
            if (!cover) {
              canvas.width=Math.max(1,Math.round(w*240/Math.max(w,h)));
              canvas.height=Math.max(1,Math.round(h*240/Math.max(w,h)));
              ctx.fillStyle='white';
              ctx.fillRect(0,0,canvas.width,canvas.height);
              ctx.drawImage(image,0,0,canvas.width,canvas.height);
              cover=canvas.toDataURL('image/jpeg');
            }
          } finally {
            URL.revokeObjectURL(url);
            image.removeAttribute('src');
            canvas.width=canvas.height=0;
          }
        }
        const pdf=documentBlob(pages,size.value);
        link.href=output=URL.createObjectURL(pdf);
        preview.src=cover;
        preview.hidden=link.hidden=false;
        answer.textContent=pages.length+'-page PDF';
        $('stats').textContent='First image · PDF size '+pdf.size.toLocaleString('en-US')+' bytes';
        used();
      } catch {
        if (version!==token) return;
        answer.textContent='No PDF created';
        error.textContent='Could not process page '+(pages.length+1)+'. Remove it or try a smaller still image.';
      } finally {
        if (version===token) make.disabled=false;
      }
    };
    render();
  }

  function editPhoto(root, $, used=()=>{}) {
    const file=$('file'), format=$('format'), run=$('process'), download=$('download');
    const stage=$('stage'), preview=$('preview'), answer=$('answer'), stats=$('stats');
    const ratio=$('ratio'), zoom=$('zoom'), x=$('horizontal'), y=$('vertical');
    const turn=$('turn'), flip=$('flip');
    let photo, result, revision=0, sourceId=0, drag;
    const message = text => { $('error').textContent=text; };
    function resetOutput() {
      revision++;
      if (result) URL.revokeObjectURL(result);
      result=null;
      download.removeAttribute('href');
      preview.removeAttribute('src');
      preview.hidden=download.hidden=true;
      answer.textContent=photo ? 'Ready' : 'Choose an image';
      stats.textContent='';
      run.disabled=!photo;
    }
    function frame() {
      const w=photo.naturalWidth, h=photo.naturalHeight;
      if (!ratio) return +turn.value%180 ? {width:h,height:w} : {width:w,height:h};
      const aspect=Number(ratio.value) || w/h;
      const scale=Number(zoom.value)/100;
      const width=Math.max(1,Math.round(Math.min(w,h*aspect)*scale));
      const height=Math.max(1,Math.round(Math.min(h,w/aspect)*scale));
      return {width,height,left:Math.round((w-width)*x.value/100),top:Math.round((h-height)*y.value/100)};
    }
    function transform(ctx,box) {
      const {width,height}=box;
      if (ratio) {
        ctx.drawImage(photo,box.left,box.top,width,height,0,0,width,height);
      } else {
        ctx.translate(width/2,height/2);
        ctx.scale(flip.value==='horizontal'?-1:1,flip.value==='vertical'?-1:1);
        ctx.rotate(+turn.value*Math.PI/180);
        ctx.drawImage(photo,-photo.naturalWidth/2,-photo.naturalHeight/2);
      }
    }
    function render() {
      resetOutput();
      if (!photo) return;
      message('');
      const box=frame(), w=ratio?photo.naturalWidth:box.width, h=ratio?photo.naturalHeight:box.height;
      const scale=Math.min(1,880/w,680/h);
      stage.width=Math.max(1,Math.round(w*scale));
      stage.height=Math.max(1,Math.round(h*scale));
      const ctx=stage.getContext('2d');
      ctx.scale(stage.width/w,stage.height/h);
      if (ratio) {
        const {left,top,width,height}=box;
        ctx.drawImage(photo,0,0);
        ctx.fillStyle='rgba(4, 16, 44, .62)';
        ctx.fillRect(0,0,w,h);
        ctx.clearRect(left,top,width,height);
        ctx.drawImage(photo,left,top,width,height,left,top,width,height);
        ctx.strokeStyle='white';
        ctx.lineWidth=3/scale;
        ctx.strokeRect(left,top,width,height);
        x.disabled=width===w;
        y.disabled=height===h;
      } else transform(ctx,box);
      $('dimensions').textContent='Output '+box.width+' × '+box.height+' px';
    }
    file.onchange=async()=>{
      const id=++sourceId, input=file.files[0];
      drag=photo=null;
      $('editor').hidden=true;
      resetOutput();
      message('');
      if (!input) return;
      if (!['image/png','image/jpeg','image/webp'].includes(input.type) || input.size>25*1024*1024) {
        message('Choose a still JPEG, PNG or WebP file up to 25 MB.');
        return;
      }
      const url=URL.createObjectURL(input);
      try {
        const img=new Image();
        img.src=url;
        await img.decode();
        if (id!==sourceId) return;
        photo=img;
        $('editor').hidden=false;
        render();
      } catch {
        if (id===sourceId) message('Cannot read this image. Try another file.');
      } finally { URL.revokeObjectURL(url); }
    };
    if (ratio) {
      stage.onpointerdown=e=>{
        if (!photo || !e.isPrimary || e.button!==0) return;
        stage.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:+x.value,top:+y.value};
      };
      stage.onpointermove=e=>{
        if (!photo || drag?.id!==e.pointerId) return;
        const rect=stage.getBoundingClientRect(), {width,height}=frame();
        const dx=photo.naturalWidth-width, dy=photo.naturalHeight-height;
        if (dx) x.value=drag.left+100*(e.clientX-drag.x)*photo.naturalWidth/rect.width/dx;
        if (dy) y.value=drag.top+100*(e.clientY-drag.y)*photo.naturalHeight/rect.height/dy;
        render();
      };
      stage.onlostpointercapture=()=>{drag=null;};
    }
    for (const input of [ratio,zoom,x,y,turn,flip,format]) if (input) input.oninput=render;
    run.onclick=async()=>{
      if (!photo) return;
      resetOutput();
      const id=revision, box=frame(), mime=format.value;
      if (box.width*box.height>16000000 || Math.max(box.width,box.height)>8192) {
        message('Choose a smaller image or crop. Output is limited to 16 megapixels and 8192 px per side.');
        return;
      }
      const canvas=document.createElement('canvas');
      run.disabled=true;
      answer.textContent='Processing…';
      try {
        canvas.width=box.width;
        canvas.height=box.height;
        const ctx=canvas.getContext('2d');
        if (mime==='image/jpeg') {
          ctx.fillStyle='#fff';
          ctx.fillRect(0,0,box.width,box.height);
        }
        transform(ctx,box);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,.94));
        if (id!==revision) return;
        if (!blob?.size || blob.type!==mime) throw new Error();
        result=URL.createObjectURL(blob);
        preview.src=download.href=result;
        download.download=(file.files[0].name.replace(/\.[^.]+$/,'')||'image')+(ratio?'-cropped.':'-rotated.')+
          (mime==='image/jpeg'?'jpg':mime.split('/')[1]);
        download.textContent='Download '+format.selectedOptions[0].textContent;
        preview.hidden=download.hidden=false;
        answer.textContent=box.width+' × '+box.height;
        stats.textContent=box.width+' × '+box.height+' px · '+blob.size.toLocaleString('en-US')+' bytes';
        used();
      } catch {
        if (id===revision) {
          message('Unable to export. Try a smaller image or a different format.');
          answer.textContent='No output';
        }
      } finally {
        canvas.width=canvas.height=0;
        if (id===revision) run.disabled=false;
      }
    };
    download.onclick=e=>{ if (e.isTrusted && result && !download.hidden) used('download'); };
    resetOutput();
  }

  function photoTemplate(crop) {
    const action=crop?'Crop':'Rotate';
    return {
      id:crop?'crop':'rotate', name:crop?'图片裁剪':'图片旋转与镜像', icon:'file',
      desc:crop?'拖动选区，裁剪方形、横图或竖图':'按直角转向，水平或垂直翻转',
      mark:crop?'⌗':'↻',category:'Images',keyword:crop?'Image Cropper':'Image Rotator',
      intro:crop?'Crop a JPG, PNG or WebP to a square, portrait or landscape. Drag the frame or adjust the sliders, then download the selected area.':
        'Rotate a JPG, PNG or WebP by 90, 180 or 270 degrees and flip it horizontally or vertically. Preview and save the image locally.',
      controls:`<label>Image file<input type="file" id="file" accept="image/jpeg,image/png,image/webp"></label>
        <small>JPEG, PNG or WebP · Up to 25 MB · Still images</small>
        <div id="editor" hidden style="width:100%;text-align:center">
          <canvas id="stage" aria-label="Edit preview" style="display:block;margin:auto;max-width:100%;width:auto;height:auto;max-height:320px;image-rendering:auto;${crop?'touch-action:none;cursor:move':''}"></canvas>
          <small id="dimensions" aria-live="polite"></small>
        </div>
        ${crop?`<label>Aspect ratio<select id="ratio"><option value="1">Square · 1:1</option><option value="0">Original ratio</option>
          <option value="0.8">Portrait · 4:5</option><option value="1.7777777778">Landscape · 16:9</option><option value="0.5625">Story · 9:16</option></select></label>
          <label>Frame size<input id="zoom" type="range" min="5" max="100" value="80"></label>
          <div class="pair"><label>Left to right<input id="horizontal" type="range" min="0" max="100" value="50"></label>
          <label>Top to bottom<input id="vertical" type="range" min="0" max="100" value="50"></label></div>
          <small>Drag on the image or use the sliders to move the frame.</small>`:
          `<label>Rotation<select id="turn"><option value="90">90° clockwise</option><option value="270">90° counterclockwise</option>
          <option value="180">180°</option><option value="0">No rotation</option></select></label>
          <label>Flip after rotation<select id="flip"><option value="none">None</option><option value="horizontal">Horizontal mirror</option><option value="vertical">Vertical flip</option></select></label>`}
        <label>Output format<select id="format"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label>
        <button id="process" disabled>${action} image</button>`,
      result:crop?'Cropped image':'Rotated image',
      details:'<img id="preview" alt="Output preview" hidden><p id="stats"></p><a class="save" id="download" hidden>Download</a>',
      guide:crop?'Choose a JPG, PNG or WebP file and select an aspect ratio.\nAdjust the frame size. Drag on the photo or use the position sliders to keep your subject in view.\nChoose a format and press Crop image. Check the result and download the file.':
        'Choose a JPG, PNG or WebP file and select a rotation.\nChoose a flip direction if needed. For a mirror image only, select No rotation.\nChoose a format, press Rotate image and download your copy.',
      question:crop?'Does cropping stretch the picture?':'Will rotation cut off the corners?',
      answer:crop?'No. The tool copies pixels inside the selected area. Use the resizer to change their dimensions.':'No. A quarter turn swaps the width and height. A half turn preserves both dimensions.',
      runtime:editPhoto
    };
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

  const fileLimit = `<label>Target size (KB, optional)<input id="target" type="number" min="1" max="25000" placeholder="No limit"></label>
        <div class="kb-options" role="group" aria-label="Quick file size limits">
          ${[20,50,100,200].map(kb=>'<button type="button" data-kb="'+kb+'" aria-pressed="false">'+kb+' KB</button>').join('')}
        </div><small><span id="budget-note"></span> 1 KB = 1,000 bytes.</small>`;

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
        <div class="image-settings"><label>Output format<select id="format">${compress ? '' : '<option value="image/png">PNG</option>'}<option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label>
        ${compress ? '<label><span>Quality · <b id="level"></b></span><input id="quality" type="range" min="1" max="100" value="78"></label><label>Longest edge (px)<input id="limit" type="number" value="1920" min="1" max="8192" required></label>' + fileLimit : ''}
        </div><button id="process" disabled>${name} image</button>`,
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
      id:'resize', name:'图片尺寸调整', icon:'file', mark:'⤢', category:'Images',
      desc:'按像素缩放、补边或裁剪，同时满足 KB 上限', keyword:'Image Resizer',
      intro:'Resize a JPG, PNG or WebP image in pixels. Set a file size limit in KB while keeping your chosen dimensions. Fit the whole image or crop it to fill the frame.',
      controls:`<label>Image file<input type="file" id="file" accept="image/jpeg,image/png,image/webp"></label>
        <small>JPEG, PNG or WebP · Up to 25 MB · Still images</small>
        <div class="image-settings"><label>Size preset<select id="preset"><option value="">Custom size</option>
          <option value="1080x1080" selected>Square · 1080 × 1080</option>
          <option value="1080x1350">Portrait · 1080 × 1350</option>
          <option value="1080x1920">Story · 1080 × 1920</option>
          <option value="1200x630">Link preview · 1200 × 630</option></select></label>
        <div class="pair"><label>Width (px)<input id="width" type="number" value="1080" min="1" max="8192" placeholder="Auto"></label>
          <label>Height (px)<input id="height" type="number" value="1080" min="1" max="8192" placeholder="Auto"></label></div>
        <small>Leave one side empty to keep the original proportions.</small>
        <label>Fit to frame<select id="framing"><option value="fit">Fit without cropping</option><option value="crop">Fill with center crop</option></select></label>
        <label>Output format<select id="format"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label>
        ${fileLimit}
        </div><button id="process" disabled>Resize image</button>`,
      result:'Resized file',
      details:'<img id="preview" alt="Output preview" hidden><p id="stats"></p><a class="save" id="download" hidden>Download</a>',
      guide:'Choose a still photo up to 25 MB and select a preset or enter pixel dimensions.\nLeave one side blank for proportional resizing. With both dimensions set, choose fit or center crop.\nFor a file size limit, select JPEG or WebP and enter the maximum KB. Press Resize image, review the dimensions and download your copy.',
      question:'How do I resize an image without cropping it?',
      answer:'Choose Fit without cropping. Extra space is transparent in PNG and WebP, or white in JPEG. For no padding, leave one dimension empty. Output is limited to 16 megapixels and 8192 px per side.',
      runtime:imageTool
    },
    photoTemplate(true), photoTemplate(false),
    {
      id:'pdf', name:'图片转 PDF', icon:'file', mark:'PDF', category:'Images', keyword:'JPG to PDF',
      desc:'多张图片排序、合并为 PDF，在浏览器本地完成',
      intro:'Combine JPG, PNG and WebP images into one PDF without uploading. Arrange pages, choose a paper size and download your document.',
      controls:`<label>Add images<input type="file" id="file" multiple accept="image/jpeg,image/png,image/webp"></label>
        <small>Up to 12 still images · 25 MB each · 60 MB total</small>
        <ol class="pdf-pages" id="pages" aria-label="Page order"></ol>
        <button type="button" id="clear" class="quiet" hidden>Clear images</button>
        <label>Page size<select id="paper"><option value="a4">A4</option><option value="letter">US Letter</option><option value="fit">Fit each image</option></select></label>
        <small>One image per page. Landscape photos use a landscape page. Transparent areas become white.</small>
        <button id="process" disabled>Create PDF</button>`,
      result:'Your document',
      details:'<img id="preview" alt="First image in the PDF" hidden><p id="stats"></p><a class="save" id="download" download="images.pdf" hidden>Download PDF</a>',
      guide:'Select one or more JPG, PNG or WebP images. Add more files in another selection if needed.\nUse the arrows to change the order. Choose A4 or US Letter for printing, or Fit each image to remove margins.\nPress Create PDF, download the file and review every page before sharing.',
      question:'Can I combine multiple pictures into one PDF?',
      answer:'Yes. Each picture becomes a separate page in the order shown. The PDF contains images, without searchable text. Pages use JPEG compression and a maximum image edge of 2,480 pixels.',
      runtime:imagesToPdf
    },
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
