import { TOOLS, TOOL_MAP } from './catalog.js';
import { processPdf } from './pdf.js';
import { processImage, getImageSize } from './images.js';
import './style.css';

const app=document.querySelector('#app');
const page=document.body.dataset.page||'home';
const path=id=>'/tools/'+id+'/';
const icon=(name)=>({layers:'▣',scissors:'✂',rotate:'↻',trash:'⌫',hash:'#',stamp:'◈','file-plus':'▤',maximize:'⤢',minimize:'◩',refresh:'⇄',crop:'⌗',organize:'▦'}[name]||'◇');
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const filesize=bytes=>bytes<1024*1024?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(2)+' MB';

function frame(content) {
  app.innerHTML='<a class="skip" href="#main">Skip to content</a>'+
    '<header class="site-header"><div class="container header-inner">'+
    '<a class="brand" href="/" aria-label="PDFRivo home"><span class="brand-icon">P</span><span>PDF<span class="brand-accent">Rivo</span></span></a>'+
    '<nav class="nav" aria-label="Main navigation"><a href="/tools/organize-pdf/">PDF Organizer</a><a href="/#pdf-tools">PDF Tools</a><a href="/#image-tools">Image Tools</a><a href="/#why-pdfrivo">Why PDFRivo</a></nav>'+
    '<span class="privacy-pill">● Files stay on your device</span></div></header>'+
    '<main id="main">'+content+'</main>'+
    '<footer class="footer"><div class="container footer-inner"><div><b>PDFRivo</b><p>Free PDF, image & online tools. Built for practical everyday work.</p></div>'+
    '<div class="footer-links"><a href="/privacy/">Privacy</a><a href="https://github.com/MrLluminati/pdfrivo" target="_blank" rel="noopener noreferrer">GitHub</a></div></div></footer>';
}
function card(tool) {
  return '<a class="tool-card" href="'+path(tool.id)+'"><span class="tool-symbol '+(tool.category==='Image tools'?'purple':'')+'">'+icon(tool.icon)+'</span>'+
  '<span class="tool-meta">'+escapeHTML(tool.category)+(tool.featured?' · Featured':tool.popular?' · Popular':'')+'</span><strong>'+escapeHTML(tool.name)+'</strong>'+
  '<p>'+escapeHTML(tool.description)+'</p><span class="card-arrow" aria-hidden="true">↗</span></a>';
}
function home() {
  frame('<section class="hero"><div class="container">'+
    '<div class="eyebrow">Free PDF & image tools · No sign-up</div>'+
    '<h1>Make files easier.<br><span>Get more done.</span></h1>'+
    '<p>Merge, split, organize, resize and convert files in seconds. No account, no watermarks, and supported files are processed in your browser.</p>'+
    '<label class="visually-hidden" for="tool-search">Search available tools</label>'+
    '<div class="search-box"><span aria-hidden="true">⌕</span><input id="tool-search" type="search" placeholder="Search tools (e.g. merge PDF, resize image)…" autocomplete="off"><span class="search-help">Search tools</span></div>'+
    '<div class="hero-actions"><a href="/tools/organize-pdf/" class="button primary">Open PDF Organizer ↗</a><span>Arrange, rotate and remove pages with thumbnails</span></div>'+
    '<div class="hero-trust"><span>✓ Free to use</span><span>✓ No watermarks</span><span>✓ Local file processing</span></div></div></section>'+
    '<section class="container tools-section" id="tools"><div class="section-header"><div><h2>All the tools you need</h2><p>Choose a tool below and work directly in your browser.</p></div><span class="tool-count" id="tool-count">'+TOOLS.length+' tools</span></div>'+
    '<div class="filter-group" role="group" aria-label="Filter tools"><button class="filter active" data-filter="all" type="button">All tools</button><button class="filter" data-filter="PDF tools" type="button">PDF tools</button><button class="filter" data-filter="Image tools" type="button">Image tools</button></div>'+
    '<div class="tool-grid" id="tool-grid">'+TOOLS.map(card).join('')+'</div><p id="no-results" class="empty hidden">No matching tool found. Try a different search.</p></section>'+
    '<section class="container benefits" id="why-pdfrivo"><div class="section-header"><div><h2>Simple, fast and privacy-first</h2><p>Designed around what matters when you work with files.</p></div></div>'+
    '<div class="benefit-grid"><article><div class="benefit-icon">🔒</div><h3>Private by design</h3><p>Supported operations happen in your browser. The files you select are not uploaded to PDFRivo for processing.</p></article>'+
    '<article><div class="benefit-icon">⚡</div><h3>No unnecessary steps</h3><p>Open a tool, choose your files, make a change and download the result. No account required.</p></article>'+
    '<article><div class="benefit-icon">♾</div><h3>No artificial daily quotas</h3><p>Use the available tools freely. Very large files can still be limited by your device and browser memory.</p></article></div></section>'+
    '<section class="container note-banner"><div><h2>We’re building PDFRivo in public.</h2><p>More PDF, image and online utilities are planned. See the roadmap and contribute feedback on GitHub.</p></div><a class="button secondary" href="https://github.com/MrLluminati/pdfrivo" target="_blank" rel="noopener noreferrer">View the project ↗</a></section>');
  let filter='all';
  const search=document.querySelector('#tool-search');
  function update() {
    const query=search.value.trim().toLowerCase();
    const shown=TOOLS.filter(t=>(filter==='all'||t.category===filter)&&(t.name+' '+t.description+' '+t.category).toLowerCase().includes(query));
    document.querySelector('#tool-grid').innerHTML=shown.map(card).join('');
    document.querySelector('#tool-count').textContent=shown.length+' tool'+(shown.length===1?'':'s');
    document.querySelector('#no-results').classList.toggle('hidden',shown.length!==0);
  }
  // Main navigation targets category filters, rather than nonexistent anchor elements.
  function syncCategoryFromHash() {
    const category=location.hash==='#pdf-tools'?'PDF tools':location.hash==='#image-tools'?'Image tools':null;
    if(!category) return;
    filter=category;
    search.value='';
    document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===category));
    update();
    requestAnimationFrame(()=>document.querySelector('#tools').scrollIntoView({block:'start'}));
  }
  window.addEventListener('hashchange',syncCategoryFromHash);
  syncCategoryFromHash();
  search.addEventListener('input',update);
  document.querySelectorAll('[data-filter]').forEach(btn=>btn.addEventListener('click',()=>{
    filter=btn.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b===btn));
    update();
  }));
}
function renderField(field) {
  const id='field-'+field.id;
  if(field.kind==='checkbox') return '<div class="field checkbox-field"><label for="'+id+'"><input id="'+id+'" name="'+field.id+'" type="checkbox" '+(field.value?'checked':'')+'> '+escapeHTML(field.label)+'</label></div>';
  const control=field.kind==='select'
    ? '<select id="'+id+'" name="'+field.id+'">'+field.options.map(o=>'<option value="'+escapeHTML(o[0])+'" '+(o[0]===field.value?'selected':'')+'>'+escapeHTML(o[1])+'</option>').join('')+'</select>'
    : '<input id="'+id+'" name="'+field.id+'" type="'+(field.kind==='number'?'number':'text')+'" value="'+escapeHTML(field.value)+'"'+(field.min!==undefined?' min="'+field.min+'"':'')+(field.max!==undefined?' max="'+field.max+'"':'')+(field.kind==='number'?' step="1"':'')+'>';
  return '<div class="field"><label for="'+id+'">'+escapeHTML(field.label)+'</label>'+control+(field.hint?'<small>'+escapeHTML(field.hint)+'</small>':'')+'</div>';
}
function cropWorkspace() {
  const handles = [['nw','top left'],['ne','top right'],['sw','bottom left'],['se','bottom right']];
  return '<section class="crop-workspace" id="crop-workspace" aria-labelledby="crop-heading" hidden>'+
    '<div class="crop-heading"><h3 id="crop-heading">Crop area</h3><button type="button" class="text-button" id="reset-crop">Reset crop</button></div>'+
    '<p id="crop-hint">Drag a corner to resize, inside the box to move, or outside to draw a new crop. Arrow keys adjust by 1 pixel. Hold Shift for 10.</p>'+
    '<div class="crop-panels"><div class="crop-board"><div class="crop-stage">'+
    '<canvas id="crop-source" role="img" aria-label="Source image"></canvas>'+
    '<div class="crop-shade" aria-hidden="true"><div class="crop-shade-window"></div></div>'+
    '<div id="crop-box" role="group" tabindex="0" aria-label="Crop box" aria-describedby="crop-hint">'+
    handles.map(([key,label])=>'<button type="button" class="crop-handle" data-crop-corner="'+key+'" aria-label="Resize '+label+' corner"></button>').join('')+
    '</div></div></div>'+
    '<div class="crop-preview"><div class="crop-heading"><h4>Live preview</h4><span id="crop-dimensions">—</span></div>'+
    '<div class="crop-preview-frame"><canvas id="crop-live-preview" role="img" aria-label="Preview of the cropped image"></canvas></div></div></div>'+
    '<p id="crop-status" role="status" hidden></p></section>';
}
function toolPage(tool) {
  const isPdfImageExport = tool.id === 'pdf-to-images';
  const isPdfCompression = tool.id === 'compress-pdf';
  const isImageCrop = tool.id === 'crop-image';
  const cancellable = isPdfImageExport || isPdfCompression;
  const actionLabel = isPdfCompression ? 'Compress PDF' : isPdfImageExport ? 'Convert to images' :
    isImageCrop ? 'Apply crop' : 'Process '+tool.name+' →';
  const hasPdfPreview = isPdfImageExport || ['merge-pdf','split-pdf','rotate-pdf','delete-pdf-pages'].includes(tool.id);
  frame('<div class="container tool-page"><div class="breadcrumb"><a href="/">Home</a> / <a href="/#'+(tool.category==='PDF tools'?'pdf-tools':'image-tools')+'">'+escapeHTML(tool.category)+'</a> / '+escapeHTML(tool.name)+'</div>'+
    '<div class="tool-heading"><span class="tool-symbol large '+(tool.category==='Image tools'?'purple':'')+'">'+icon(tool.icon)+'</span><div><h1>'+escapeHTML(tool.name)+'</h1><p>'+escapeHTML(tool.description)+'</p></div></div>'+
    '<div class="work-grid"><section class="workspace" aria-label="File processing workspace">'+
    (['merge-pdf','split-pdf','rotate-pdf','delete-pdf-pages'].includes(tool.id) ?
      '<div class="visual-shortcut"><span>▦</span><div><strong>Want to organize PDF pages?</strong><p>See page thumbnails and rearrange, rotate or remove pages.</p></div><a href="/tools/organize-pdf/">Open PDF Organizer ↗</a></div>' : '')+
    '<div class="workspace-title"><h2>Upload your '+(tool.category==='PDF tools'&&tool.id!=='images-to-pdf'?'PDF':'file')+(tool.multi?'s':'')+'</h2><span class="local-badge">✓ Processed locally</span></div>'+
    '<input id="files" class="visually-hidden" type="file" accept="'+escapeHTML(tool.accept)+'" '+(tool.multi?'multiple':'')+'>'+
    '<div class="dropzone" role="button" tabindex="0" aria-label="Choose files or drag and drop"><span class="upload-mark">⇧</span><strong>Drop '+(tool.multi?'files':'a file')+' here</strong><p>or click to browse your device</p><span class="fake-button">Choose file'+(tool.multi?'s':'')+'</span></div>'+
    '<div class="picked hidden" id="picked"><div class="picked-title"><strong>Selected files</strong><button class="text-button" id="clear-files" type="button">Clear all</button></div><div id="file-list"></div></div>'+
    (hasPdfPreview?
      '<section class="pdf-inline-preview hidden" id="pdf-preview" aria-label="PDF page thumbnails">'+
      '<div class="pdf-preview-heading"><div><h3>Page previews</h3><p id="pdf-preview-summary">Loading page thumbnails locally…</p></div>'+
      '<button type="button" id="pdf-preview-select-all" class="pdf-preview-all" hidden>All pages</button></div>'+
      '<p id="pdf-preview-status" class="pdf-preview-status" role="status" aria-live="polite" hidden></p>'+
      '<div id="pdf-preview-grid" class="pdf-preview-grid"></div>'+
      '<p class="pdf-preview-tip">'+(tool.id==='merge-pdf'?
        'Files merge in the order listed above. Use ↑ and ↓ next to each file to change the order. For page-level reordering, use PDF Organizer.':
        tool.id==='split-pdf'?'Click thumbnails to choose pages to extract; each selected page becomes its own file. Use the page groups field below for grouped PDFs.':
        tool.id==='delete-pdf-pages'?'Click thumbnails to mark pages for deletion. The original PDF is not changed.':
        isPdfImageExport?'Click a thumbnail to start a selection, or enter page numbers below.':
        'Click thumbnails to choose pages to rotate. Use All pages to rotate the entire PDF.')+'</p></section>' : '')+
    (isImageCrop ? cropWorkspace()+'<section id="crop-options" hidden>' : '')+
    (tool.fields.length?'<h3 class="form-title">'+(isImageCrop?'Exact crop in pixels':'Options')+'</h3><div class="fields">'+tool.fields.map(renderField).join('')+'</div>':'')+
    (isImageCrop ? '</section>' : '')+
    '<div class="process-row"><button type="button" class="button primary" id="process"'+(isImageCrop?' disabled':'')+'>'+escapeHTML(actionLabel)+'</button>'+
    (cancellable?'<button type="button" class="button secondary hidden" id="cancel-export">'+(isPdfCompression?'Cancel compression':'Cancel conversion')+'</button>':'')+
    '<span>Nothing is uploaded to PDFRivo.</span></div>'+
    (isPdfCompression?'<dl class="compression-sizes hidden" id="compression-sizes" aria-label="File size comparison" aria-live="polite">'+
      '<div><dt>Original size</dt><dd id="original-size">—</dd></div>'+
      '<div><dt>Compressed size</dt><dd id="compressed-size">—</dd></div>'+
      '<div><dt>Space saved</dt><dd id="compression-savings">—</dd></div></dl>':'')+
    '<div class="result hidden" id="result" role="status" aria-live="polite"></div></section>'+
    '<aside class="right-panel"><div class="side-card"><h3>How it works</h3><ol><li>Choose '+(tool.multi?'your files':'a file')+' from your device.</li>'+
    (isImageCrop?'<li>Adjust the crop and check the live preview.</li><li>Apply the crop and download the image.</li>':
      '<li>Adjust the available options.</li><li>Process locally and download the result.</li>')+'</ol></div>'+
    '<div class="side-card privacy-side"><h3>🔒 Your privacy matters</h3><p>For this tool, processing takes place in the browser. Your document contents are not sent to a processing server.</p></div></aside></div>'+
    '<article class="tool-info"><h2>About '+escapeHTML(tool.name)+'</h2><p>'+escapeHTML(tool.description)+' PDFRivo operates this tool entirely in your browser, so it can be used without creating an account.</p>'+
    '<h3>What should I know?</h3><p>'+(isPdfImageExport?
      'One page downloads as an image. Multiple pages download as a ZIP in PDF page order. The converter accepts PDFs up to 50 MB and up to 100 selected pages per export. Choose a lower resolution for oversized pages.':
      isPdfCompression?'The tool accepts PDFs up to 50 MB. Scans and image-heavy PDFs usually offer more savings. Signed PDFs and files that cannot be made smaller download as the original.':
      'Results depend on the original file and your device’s capabilities. For important documents, review the downloaded output before sharing or submitting it. Password-protected, malformed and very large files may not work.')+'</p>'+
    '<h3>Is it free?</h3><p>Yes. This tool is available without registration, a watermark or a daily quota. Browser and device memory limitations may still apply.</p></article></div>');
  const input=document.querySelector('#files'),zone=document.querySelector('.dropzone'),list=document.querySelector('#file-list'),
        picked=document.querySelector('#picked'),result=document.querySelector('#result'),button=document.querySelector('#process');
  const cancelExport = document.querySelector('#cancel-export');
  const compressionSizes = document.querySelector('#compression-sizes');
  let selected=[], currentURL=null, sequence=0, imageDimensions=null, pdfPreviews=null, pdfJob=null;
  let cropEditor, cropVersion=0, cropReady=false, cropping=false;
  const alert=(message,error=false)=>{
    result.className='result '+(error?'error':'info');
    result.textContent=message;
  };
  function showCompressionSizes(original, output) {
    if(!compressionSizes)return;
    const sizeText = bytes => filesize(bytes)+' ('+bytes.toLocaleString()+' bytes)';
    compressionSizes.classList.toggle('hidden',original===undefined);
    compressionSizes.querySelector('#original-size').textContent=original===undefined?'—':sizeText(original);
    compressionSizes.querySelector('#compressed-size').textContent=output===undefined?'—':sizeText(output);
    const saved = original-output;
    compressionSizes.querySelector('#compression-savings').textContent=output===undefined?'—':
      saved===0?'0 bytes (0%)': sizeText(saved)+' ('+(100*saved/original).toFixed(2)+'%)';
  }
  function clearResult(){
    pdfJob?.abort();
    if(currentURL){URL.revokeObjectURL(currentURL);currentURL=null;}
    result.className='result hidden';result.textContent='';
    showCompressionSizes(selected[0]?.size);
  }
  function cropChanged(ready) {
    cropVersion++;
    cropReady=ready;
    button.disabled=!ready || cropping;
    clearResult();
  }
  function refresh(){
    picked.classList.toggle('hidden',selected.length===0);
    list.textContent='';
    selected.forEach((file,index)=>{
      const row=document.createElement('div');row.className='file-row';
      const marker=document.createElement('span');marker.className='file-type';marker.textContent=tool.category==='Image tools'||tool.id==='images-to-pdf'?'IMG':'PDF';
      const info=document.createElement('div');info.className='file-info';
      const title=document.createElement('strong');title.textContent=file.name;
      const meta=document.createElement('span');meta.textContent=filesize(file.size);
      info.append(title,meta);
      const actions=document.createElement('div');actions.className='file-actions';
      if(tool.multi&&selected.length>1){
        for(const [label,delta] of [['Move up',-1],['Move down',1]]){
          const b=document.createElement('button');b.type='button';b.className='small-action';b.textContent=delta<0?'↑':'↓';b.setAttribute('aria-label',label+' '+file.name);b.disabled=index+delta<0||index+delta>=selected.length;
          b.addEventListener('click',()=>{const other=index+delta;[selected[index],selected[other]]=[selected[other],selected[index]];clearResult();refresh();});actions.append(b);
        }
      }
      const remove=document.createElement('button');remove.type='button';remove.className='small-action';remove.textContent='×';remove.setAttribute('aria-label','Remove '+file.name);
      remove.addEventListener('click',()=>{selected.splice(index,1);clearResult();refresh();});
      actions.append(remove);row.append(marker,info,actions);list.append(row);
    });
    if(isImageCrop && !selected.length){
      sequence++;
      cropEditor?.clear();
    }
    if(pdfPreviews)pdfPreviews.setFiles(selected);
  }
  async function addFiles(items){
    const extensionOK=file=>tool.category==='PDF tools'&&tool.id!=='images-to-pdf'?(/\.pdf$/i.test(file.name)||file.type==='application/pdf'):['image/jpeg','image/png','image/webp'].includes(file.type);
    const valid=Array.from(items).filter(extensionOK);
    if(!valid.length){alert('Choose a supported file type for this tool.',true);return;}
    selected=tool.multi?selected.concat(valid):[valid[0]];
    clearResult();refresh();
    if(isImageCrop){
      const token=++sequence, file=selected[0];
      cropEditor?.clear();
      alert('Opening image locally…');
      try {
        const { createCropEditor } = await import('./crop-editor.js');
        if(token!==sequence)return;
        cropEditor ??= createCropEditor(document.querySelector('#crop-workspace'),document.querySelector('#crop-options'),cropChanged);
        const bitmap=await createImageBitmap(file);
        if(token!==sequence){bitmap.close();return;}
        cropEditor.load(bitmap);
      } catch {
        if(token===sequence){
          cropEditor?.clear();
          alert('The image could not be opened for cropping.',true);
        }
      }
    }
    if(tool.id==='resize-image'){
      const token=++sequence, file=selected[0];
      try{
        const dims=await getImageSize(file);
        if(token!==sequence||selected[0]!==file)return;
        imageDimensions=dims;
        document.querySelector('#field-width').value=dims.width;
        document.querySelector('#field-height').value=dims.height;
      }catch{alert('The image could not be decoded.',true);}
    }
  }
  if(hasPdfPreview){
    import('./pdf-previews.js').then(({createPdfPreviews})=>{
      pdfPreviews=createPdfPreviews(tool.id,document.getElementById('pdf-preview'));
      pdfPreviews.setFiles(selected);
    }).catch(()=>{
      const el=document.getElementById('pdf-preview');
      if(el){el.classList.remove('hidden');const status=el.querySelector('#pdf-preview-status');status.hidden=false;status.classList.add('error');status.textContent=isPdfImageExport?'Thumbnails are unavailable. Enter page numbers in Options.':'Previews unavailable. The PDF tool can still process your files.';}
    });
  }
  zone.addEventListener('click',()=>input.click());
  zone.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click();}});
  input.addEventListener('change',()=>{addFiles(input.files);input.value='';});
  zone.addEventListener('dragover',e=>{e.preventDefault();zone.classList.add('over');});
  zone.addEventListener('dragleave',()=>zone.classList.remove('over'));
  zone.addEventListener('drop',e=>{e.preventDefault();zone.classList.remove('over');addFiles(e.dataTransfer.files);});
  document.querySelector('#clear-files').addEventListener('click',()=>{selected=[];sequence++;clearResult();refresh();});
  if(tool.id==='resize-image'){
    const width=document.querySelector('#field-width'),height=document.querySelector('#field-height'),keep=document.querySelector('#field-keepRatio');
    width.addEventListener('input',()=>{if(keep.checked&&imageDimensions)height.value=Math.max(1,Math.round(Number(width.value)*imageDimensions.height/imageDimensions.width));});
    height.addEventListener('input',()=>{if(keep.checked&&imageDimensions)width.value=Math.max(1,Math.round(Number(height.value)*imageDimensions.width/imageDimensions.height));});
  }
  if(cancellable){
    document.querySelector('.fields').addEventListener('input',clearResult);
    cancelExport.addEventListener('click',()=>{
      if(!pdfJob || pdfJob.signal.aborted) return;
      pdfJob.abort();
      alert(isPdfCompression?'Compression cancelled.':'Conversion cancelled.');
    });
  }
  if(isPdfImageExport){
    const format = document.querySelector('#field-format');
    const quality = document.querySelector('#field-quality');
    const updateFormat = () => { quality.disabled = format.value === 'png'; };
    format.addEventListener('change',updateFormat);
    updateFormat();
  }
  button.addEventListener('click',async()=>{
    if(!selected.length){alert('Please choose '+(tool.multi?'files':'a file')+' first.',true);return;}
    if(isImageCrop && !cropReady)return;
    clearResult();button.disabled=true;button.textContent='Processing locally…';
    const source = selected[0];
    const cropRun = isImageCrop ? cropVersion : null;
    if(isImageCrop)cropping=true;
    const isStaleCrop = () => isImageCrop && cropRun!==cropVersion;
    const exportRun = cancellable ? new AbortController() : null;
    if(exportRun){
      pdfJob = exportRun;
      cancelExport.classList.remove('hidden');
    }
    try{
      const values=Object.fromEntries((tool.fields||[]).map(field=>{
        const control=document.querySelector('#field-'+field.id);
        return [field.id,field.kind==='checkbox'?control.checked:control.value];
      }));
      let output;
      if(isPdfImageExport){
        const { processPdfImages } = await import('./pdf-to-images.js');
        output = await processPdfImages(source, values, exportRun.signal, (page, total)=>{
          alert(page ? 'Converting page '+page+' of '+total+' locally…' : 'Packing images into a ZIP…');
        });
      } else if(isPdfCompression){
        alert('Opening PDF locally…');
        const { compressPdf } = await import('./pdf-compression.js');
        output = await compressPdf(source, values.compression, exportRun.signal, (stream, total)=>{
          if(stream === undefined){
            alert('Preparing the compressed PDF…');
          } else if(stream === 1 || stream === total || stream % 20 === 0){
            alert('Optimizing PDF streams '+stream+' of '+total+'…');
          }
        });
      } else {
        output = tool.category==='PDF tools'
          ? await processPdf(tool.id,selected,values)
          : await processImage(tool.id,source,values,cropEditor?.bitmap);
      }
      if(exportRun?.signal.aborted || isStaleCrop()) return;
      currentURL=URL.createObjectURL(output.blob);
      result.className='result success';
      const heading=document.createElement('strong');heading.textContent='Your file is ready';
      const details=document.createElement('p');details.textContent=output.name+' · '+filesize(output.blob.size);
      const link=document.createElement('a');link.className='button primary download';link.href=currentURL;link.download=output.name;
      link.textContent=isImageCrop?'Download cropped image ↓':'Download file ↓';
      result.append(heading,details);
      if(isPdfCompression){
        showCompressionSizes(source.size,output.blob.size);
        heading.textContent=output.compression==='signed'?'Signed PDF preserved':
          output.compression==='unchanged'?'No reduction at this level':'Your compressed PDF is ready';
        link.textContent=output.compression==='reduced'?'Download compressed PDF ↓':'Download original PDF ↓';
      }
      if(tool.category==='Image tools' && !isImageCrop) {
        const before=selected[0].size;
        if(before>0) {
          const percent=Math.abs((1-output.blob.size/before)*100);
          const note=document.createElement('p');
          note.className='size-note';
          note.textContent=output.blob.size<=before
            ? percent.toFixed(1)+'% smaller than the original ('+filesize(before)+').'
            : percent.toFixed(1)+'% larger than the original ('+filesize(before)+'). Try another quality or format if you need a smaller file.';
          result.append(note);
        }
      }
      result.append(link);
    } catch(error) {
      if(!exportRun?.signal.aborted && !isStaleCrop()) alert(error instanceof Error?error.message:'The operation failed. Please try a different file.',true);
    } finally {
      if(isImageCrop)cropping=false;
      button.disabled=isImageCrop && !cropReady;button.textContent=actionLabel;
      if(exportRun){
        const restoreFocus = document.activeElement === cancelExport;
        pdfJob = null;
        cancelExport.classList.add('hidden');
        if(restoreFocus) button.focus();
      }
    }
  });
  window.addEventListener('pagehide',event=>{
    if(isImageCrop && event.persisted)return;
    pdfJob?.abort();
    if(isImageCrop){sequence++;cropEditor?.clear();}
    if(currentURL)URL.revokeObjectURL(currentURL);
  },{once:!isImageCrop});
}

function visualOrganizerPage() {
  frame('<section class="container organizer-page">'+
    '<div class="breadcrumb"><a href="/">Home</a> / <a href="/#pdf-tools">PDF tools</a> / PDF Organizer</div>'+
    '<div class="organizer-heading"><div class="tool-symbol large">▦</div><div class="organizer-title"><div class="eyebrow">PDF page editing · No account</div><h1>Organize your PDF pages</h1><p>Drag pages to reorder, rotate or remove individual pages, then export a clean PDF. Everything happens in your browser.</p></div></div>'+
    '<div class="organizer-workspace">'+
      '<div class="organizer-start"><div id="visual-dropzone" class="visual-dropzone" role="button" tabindex="0" aria-label="Choose PDF files or drop files here"><div class="visual-upload-illustration" aria-hidden="true"><span>▤</span><span>▤</span><span>▤</span></div><strong>Drop your PDF files here</strong><p>Or click this area to select PDFs. Add more files at any time.</p><span class="visual-pick">Choose PDF files</span><small>Files stay on your device · Up to 200 pages and 100 MB per workspace</small></div>'+
      '<input id="visual-file-input" class="visually-hidden" type="file" accept=".pdf,application/pdf" multiple>'+
      '<div class="organizer-status" id="organizer-status" role="status" aria-live="polite" hidden></div>'+
      '<div id="visual-source-list" class="source-list" aria-label="Source PDFs"></div>'+
      '<div class="visual-toolbar"><div class="visual-toolbar-heading"><strong>Your page workspace</strong><div class="visual-stat-pills"><span id="visual-files">0 PDFs</span><span id="visual-count">0 pages</span><span id="visual-selected">0 selected</span></div></div>'+
      '<div class="visual-actions">'+
      '<button type="button" id="visual-add" class="button secondary">+ Add PDFs</button>'+
      '<button type="button" id="visual-select-all" class="button secondary">Select all</button>'+
      '<button type="button" id="visual-clear-selection" class="button secondary">Deselect</button>'+
      '<button type="button" id="visual-rotate-selected" class="button secondary">↻ Rotate selected</button>'+
      '<button type="button" id="visual-delete-selected" class="button secondary">× Remove selected</button>'+
      '<button type="button" id="visual-reset" class="button secondary">Reset pages</button>'+
      '<button type="button" id="visual-clear-files" class="button secondary visual-danger">Clear workspace</button>'+
      '</div></div>'+
      '<div id="organizer-empty" class="visual-empty"><div class="empty-symbol">▦</div><strong>Your pages will appear here</strong><p>Upload a PDF above to see its individual pages as thumbnails. You can drag pages to move them or use the arrow buttons.</p></div>'+
      '<div id="organizer-loaded" hidden><div class="visual-tips"><span>⠿ Drag cards to reorder</span><span>○ Click a thumbnail to select</span><span>↻ Rotate · × Remove</span><span>← → Keyboard-friendly movement</span></div><div id="visual-grid" class="visual-grid" aria-label="PDF page thumbnails in export order"></div></div>'+
      '<div class="visual-export-bar"><div><strong>Ready to save?</strong><p>Export every remaining page, or only those you selected, in the order shown above.</p></div><div class="visual-export-actions"><button type="button" id="visual-export-selected" class="button secondary" disabled>Export selected pages</button><button type="button" id="visual-export" class="button primary" disabled>Download organized PDF</button></div></div>'+
      '<div id="organizer-result" class="visual-result" role="status" aria-live="polite" hidden></div>'+
    '</div>'+
    '<article class="tool-info visual-info"><h2>How to organize PDF pages</h2><p>Choose one or more PDF files. Each original page appears as a thumbnail, in the current output order. Drag a page to another position or use the left/right arrows for accessible rearrangement. Rotate individual pages with the rotate button, remove pages you do not need, and select pages to export a smaller document.</p><h3>Are my files uploaded?</h3><p>No. PDF Organizer uses PDF.js for local page previews and pdf-lib to build the final PDF inside your browser. The original files are not modified or transmitted to a PDF processing server.</p><h3>What are the limits?</h3><p>This workspace currently supports up to 200 pages, 50 MB per individual PDF and 100 MB of combined input, to reduce browser memory problems. Password-protected or damaged documents may not load. After export, verify page orientation, annotations, form fields and digital signatures in important documents; these features may not survive editing unchanged.</p></article>'+
  '</section>');
  import('./organizer.js').then(({initOrganizer})=>initOrganizer()).catch(error=>{
    const status=document.querySelector('#organizer-status');
    if(status){status.hidden=false;status.className='organizer-status error';status.textContent='PDF Organizer could not load. Please refresh the page or try an updated browser.';}
    console.error('PDFRivo organizer:',error);
  });
}

function privacy() {
  frame('<section class="container legal"><div class="eyebrow">Privacy</div><h1>Privacy & file processing</h1>'+
    '<p>PDFRivo is an early-stage browser-based toolkit. This page describes the current application, not any future advertising or server-processing service.</p>'+
    '<h2>Files you select</h2><p>For the tools currently provided, selected files are processed locally by JavaScript in your browser. PDFRivo does not intentionally upload the content of those files to a processing server.</p>'+
    '<h2>Website requests</h2><p>Your browser still requests website files from our hosting provider. Standard hosting records may include IP addresses and other connection information.</p>'+
    '<h2>Analytics and advertising</h2><p>This initial version does not embed advertising, analytics trackers or payment widgets. This policy must be reviewed and updated before any of those services are enabled.</p>'+
    '<h2>Limitations</h2><p>Browser and device security are outside our control. For sensitive documents, use a trusted device, keep software updated and verify generated files.</p>'+
    '<h2>Project feedback</h2><p>Visit our <a href="https://github.com/MrLluminati/pdfrivo" rel="noopener noreferrer">GitHub repository</a> for development and feedback.</p></section>');
}
if(page==='home')home();
else if(page==='organize-pdf')visualOrganizerPage();
else if(page==='privacy')privacy();
else if(TOOL_MAP[page])toolPage(TOOL_MAP[page]);
else frame('<section class="container legal"><h1>Tool not found</h1><p><a href="/">Return to all tools.</a></p></section>');
