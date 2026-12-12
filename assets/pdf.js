import { PDFDocument, degrees, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { parseRanges, parseGroups } from './ranges.mjs';

const pdfBlob = bytes => new Blob([bytes], {type:'application/pdf'});
const basename = name => name.replace(/\.pdf$/i, '').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-') || 'document';

async function loadPdf(file) {
  try {
    return await PDFDocument.load(await file.arrayBuffer());
  } catch {
    throw new Error('Could not open "' + file.name + '". The file may be encrypted, damaged, or unsupported.');
  }
}

function validNumber(value, min, max, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(label + ' must be between ' + min + ' and ' + max + '.');
  return n;
}

// Map coordinates on the visible, rotated page back into the PDF's drawing space.
function visiblePage(page) {
  const crop=page.getCropBox(), media=page.getMediaBox();
  const x=Math.max(crop.x,media.x), y=Math.max(crop.y,media.y);
  const width=Math.min(crop.x+crop.width,media.x+media.width)-x;
  const height=Math.min(crop.y+crop.height,media.y+media.height)-y;
  const box=width>0&&height>0?{x,y,width,height}:media;
  const angle=((page.getRotation().angle%360)+360)%360;
  const sideways=angle===90||angle===270;
  return {
    angle,
    width:sideways?box.height:box.width,
    height:sideways?box.width:box.height,
    point(left,bottom){
      if(angle===90)return {x:box.x+box.width-bottom,y:box.y+left};
      if(angle===180)return {x:box.x+box.width-left,y:box.y+box.height-bottom};
      if(angle===270)return {x:box.x+bottom,y:box.y+box.height-left};
      return {x:box.x+left,y:box.y+bottom};
    }
  };
}

// JPEGs can store their display orientation in APP1 instead of rotating the pixels.
function hasJpegOrientation(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let marker=2;marker+4<=view.byteLength&&view.getUint8(marker)===0xff;){
    const type=view.getUint8(marker+1);
    if(type===0xff){marker++;continue;}
    if(type===0xda||type===0xd9)return false;
    const size=view.getUint16(marker+2), start=marker+4, end=marker+2+size;
    if(size<2||end>view.byteLength)return false;
    marker=end;
    if(type!==0xe1||start+14>end||view.getUint32(start)!==0x45786966||view.getUint16(start+4)!==0)continue;
    const tiff=start+6, endian=view.getUint16(tiff);
    if(endian!==0x4949&&endian!==0x4d4d)continue;
    const little=endian===0x4949;
    if(view.getUint16(tiff+2,little)!==42)continue;
    const directory=tiff+view.getUint32(tiff+4,little);
    if(directory+2>end)continue;
    const entries=view.getUint16(directory,little);
    for(let i=0;i<entries;i++){
      const entry=directory+2+i*12;
      if(entry+12>end)break;
      if(view.getUint16(entry,little)!==0x0112)continue;
      if(view.getUint16(entry+2,little)!==3||view.getUint32(entry+4,little)!==1)break;
      const orientation=view.getUint16(entry+8,little);
      return orientation>=2&&orientation<=8;
    }
  }
  return false;
}

async function asPng(file) {
  const bmp = await createImageBitmap(file,{imageOrientation:'from-image'});
  try {
    const canvas = document.createElement('canvas');
    canvas.width=bmp.width; canvas.height=bmp.height;
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Canvas is unavailable.');
    ctx.drawImage(bmp,0,0);
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Image conversion failed.')),'image/png'));
  } finally { bmp.close(); }
}

export async function processPdf(id, files, values) {
  if (!files.length) throw new Error('Select a file to continue.');
  const name=basename(files[0].name);
  if (id==='merge-pdf') {
    if(files.length<2) throw new Error('Select at least two PDFs to merge.');
    const out=await PDFDocument.create();
    for(const file of files) {
      const src=await loadPdf(file);
      const copies=await out.copyPages(src,src.getPageIndices());
      copies.forEach(page=>out.addPage(page));
    }
    return {blob:pdfBlob(await out.save()),name:'merged.pdf'};
  }
  if(id==='images-to-pdf') {
    const out=await PDFDocument.create();
    const paper=values.paper==='Letter'?[612,792]:[595.28,841.89];
    const margin=validNumber(values.margin,0,50,'Margin')*72/25.4;
    for(const file of files) {
      let image;
      if(file.type==='image/jpeg') {
        const bytes=new Uint8Array(await file.arrayBuffer());
        image=hasJpegOrientation(bytes)
          ? await out.embedPng(await (await asPng(file)).arrayBuffer())
          : await out.embedJpg(bytes);
      }
      else if(file.type==='image/png') image=await out.embedPng(await file.arrayBuffer());
      else if(file.type==='image/webp') image=await out.embedPng(await (await asPng(file)).arrayBuffer());
      else throw new Error('Unsupported image type: '+file.name);
      const landscape=image.width>image.height;
      const [w,h]=landscape?[paper[1],paper[0]]:paper;
      const scale=Math.min((w-2*margin)/image.width,(h-2*margin)/image.height);
      if(scale<=0) throw new Error('The page margins leave no room for the image.');
      const page=out.addPage([w,h]);
      const iw=image.width*scale, ih=image.height*scale;
      page.drawImage(image,{x:(w-iw)/2,y:(h-ih)/2,width:iw,height:ih});
    }
    return {blob:pdfBlob(await out.save()),name:'images-to-pdf.pdf'};
  }

  const pdf=await loadPdf(files[0]);
  if(id==='split-pdf') {
    const count=pdf.getPageCount();
    const allPages=String(values.ranges||'').trim().toLowerCase()==='all';
    if(allPages&&count>200)throw new Error('For a document over 200 pages, enter specific page groups instead of splitting all pages at once.');
    const groups=allPages?Array.from({length:count},(_,i)=>[i]):parseGroups(values.ranges,count);
    const results=[];
    for(let i=0;i<groups.length;i++) {
      const out=await PDFDocument.create();
      (await out.copyPages(pdf,groups[i])).forEach(page=>out.addPage(page));
      results.push({name:name+'-part-'+(i+1)+'.pdf',bytes:await out.save()});
    }
    if(results.length===1) return {blob:pdfBlob(results[0].bytes),name:results[0].name};
    const zip=new JSZip();
    results.forEach(part=>zip.file(part.name,part.bytes));
    return {blob:await zip.generateAsync({type:'blob'}),name:name+'-split.zip'};
  }
  if(id==='delete-pdf-pages') {
    const deleted=parseRanges(values.ranges,pdf.getPageCount());
    const retained=pdf.getPageIndices().filter(i=>!deleted.includes(i));
    if(!retained.length) throw new Error('You must keep at least one page.');
    const out=await PDFDocument.create();
    (await out.copyPages(pdf,retained)).forEach(page=>out.addPage(page));
    return {blob:pdfBlob(await out.save()),name:name+'-pages-removed.pdf'};
  }
  if(id==='rotate-pdf') {
    const angle=validNumber(values.angle,90,270,'Angle');
    if(![90,180,270].includes(angle)) throw new Error('Choose a rotation of 90°, 180°, or 270°.');
    const requested=String(values.pages??'all').trim().toLowerCase()==='all'
      ? pdf.getPageIndices()
      : parseRanges(values.pages,pdf.getPageCount());
    const selected=new Set(requested);
    pdf.getPages().forEach((page,index)=>{
      if(!selected.has(index))return;
      const current=page.getRotation().angle;
      page.setRotation(degrees(((current+angle)%360+360)%360));
    });
    return {blob:pdfBlob(await pdf.save()),name:name+'-rotated.pdf'};
  }
  if(id==='number-pdf') {
    const start=validNumber(values.start,0,1000000,'Starting number');
    if(!Number.isInteger(start)) throw new Error('Starting page number must be a whole number.');
    const size=validNumber(values.fontSize,6,36,'Font size');
    const font=await pdf.embedFont(StandardFonts.Helvetica);
    pdf.getPages().forEach((page,i)=>{
      const frame=visiblePage(page);
      const label=String(start+i);
      const fontSize=Math.min(size,frame.height/2,frame.width*.9/font.widthOfTextAtSize(label,1));
      const width=font.widthOfTextAtSize(label,fontSize);
      const position=frame.point((frame.width-width)/2,Math.min(Math.max(12,fontSize),frame.height-fontSize));
      page.drawText(label,{...position,size:fontSize,font,rotate:degrees(frame.angle),color:rgb(.2,.27,.35)});
    });
    return {blob:pdfBlob(await pdf.save()),name:name+'-numbered.pdf'};
  }
  if(id==='watermark-pdf') {
    const label=String(values.watermark||'').trim();
    if(!label || label.length>60 || !/^[\x20-\x7E]+$/.test(label)) throw new Error('Use 1–60 basic Latin characters for the watermark.');
    const opacity=validNumber(values.opacity,5,70,'Opacity')/100;
    const font=await pdf.embedFont(StandardFonts.HelveticaBold);
    pdf.getPages().forEach(page=>{
      const frame=visiblePage(page);
      const size=Math.min(64,Math.max(18,frame.width/9),
        Math.min(frame.width,frame.height)*.85/font.widthOfTextAtSize(label,1));
      const halfWidth=font.widthOfTextAtSize(label,size)/2;
      const halfHeight=font.heightAtSize(size,{descender:false})/2;
      const sin=Math.sin(35*Math.PI/180), cos=Math.cos(35*Math.PI/180);
      const position=frame.point(
        frame.width/2-halfWidth*cos+halfHeight*sin,
        frame.height/2-halfWidth*sin-halfHeight*cos
      );
      page.drawText(label,{...position,size,font,rotate:degrees(frame.angle+35),opacity,color:rgb(.27,.36,.55)});
    });
    return {blob:pdfBlob(await pdf.save()),name:name+'-watermarked.pdf'};
  }
  throw new Error('This PDF tool is not available.');
}
