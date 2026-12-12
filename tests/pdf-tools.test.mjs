import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import { processPdf } from '../assets/pdf.js';

function namedFile(contents, name, mime = 'application/pdf') {
  const file = new Blob([contents], {type:mime});
  Object.defineProperty(file,'name',{value:name});
  return file;
}
async function fixture(pages=3,name='sample.pdf') {
  const doc=await PDFDocument.create();
  for (let i=0;i<pages;i++) {
    const page=doc.addPage([300+i*10,400+i*10]);
    page.drawText('Sample page '+(i+1));
  }
  return namedFile(await doc.save(),name);
}
async function readDoc(result) {
  assert.match(result.name,/\.pdf$/i);
  assert.ok(result.blob.size>0,'Should have non-empty PDF output');
  return PDFDocument.load(await result.blob.arrayBuffer());
}

test('merge combines PDF pages from two inputs',async()=>{
  const out=await processPdf('merge-pdf',[await fixture(2),await fixture(3,'another.pdf')],{});
  assert.equal((await readDoc(out)).getPageCount(),5);
});
test('merge rejects fewer than two files',async()=>{
  await assert.rejects(processPdf('merge-pdf',[await fixture(1)],{}),/at least two PDFs/);
});
test('split single page range yields standalone PDF',async()=>{
  const out=await processPdf('split-pdf',[await fixture(5)],{ranges:'2-4'});
  const doc=await readDoc(out);
  assert.equal(doc.getPageCount(),3);
});
test('split multiple page groups returns valid PDF files inside a ZIP',async()=>{
  const out=await processPdf('split-pdf',[await fixture(5)],{ranges:'1-2, 3-5'});
  assert.match(out.name,/\.zip$/);
  const zip=await JSZip.loadAsync(await out.blob.arrayBuffer());
  const paths=Object.keys(zip.files).filter(p=>!zip.files[p].dir).sort();
  assert.equal(paths.length,2);
  const counts=[];
  for(const path of paths) {
    const pdf=await PDFDocument.load(await zip.files[path].async('uint8array'));
    counts.push(pdf.getPageCount());
  }
  assert.deepEqual(counts,[2,3]);
});
test('split all pages defaults to one PDF per page in a ZIP',async()=>{
  const out=await processPdf('split-pdf',[await fixture(3)],{ranges:'all'});
  const zip=await JSZip.loadAsync(await out.blob.arrayBuffer());
  const parts=Object.values(zip.files).filter(f=>!f.dir);
  assert.equal(parts.length,3);
  for(const part of parts) assert.equal((await PDFDocument.load(await part.async('uint8array'))).getPageCount(),1);
});
test('invalid split range fails rather than making a corrupt download',async()=>{
  await assert.rejects(processPdf('split-pdf',[await fixture(3)],{ranges:'1-4'}),/range/i);
});
test('rotate updates page rotation while preserving page count',async()=>{
  const out=await processPdf('rotate-pdf',[await fixture(2)],{angle:'90'});
  const pdf=await readDoc(out);
  assert.deepEqual(pdf.getPages().map(p=>p.getRotation().angle),[90,90]);
});
test('rotate a selected page without changing other pages',async()=>{
  const out=await processPdf('rotate-pdf',[await fixture(3)],{angle:'180',pages:'2'});
  const pdf=await readDoc(out);
  assert.deepEqual(pdf.getPages().map(p=>p.getRotation().angle),[0,180,0]);
});
test('rotate selected range and reject invalid page input',async()=>{
  const file=await fixture(4);
  const out=await processPdf('rotate-pdf',[file],{angle:'90',pages:'1, 3-4'});
  assert.deepEqual((await readDoc(out)).getPages().map(p=>p.getRotation().angle),[90,0,90,90]);
  await assert.rejects(processPdf('rotate-pdf',[file],{angle:'90',pages:'5'}),/between 1 and 4/);
});
test('delete pages keeps only selected pages',async()=>{
  const out=await processPdf('delete-pdf-pages',[await fixture(4)],{ranges:'2, 4'});
  assert.equal((await readDoc(out)).getPageCount(),2);
});
test('delete all pages is rejected',async()=>{
  await assert.rejects(processPdf('delete-pdf-pages',[await fixture(2)],{ranges:'1-2'}),/keep at least one page/);
});
test('add page numbers returns a valid, paginated PDF',async()=>{
  const out=await processPdf('number-pdf',[await fixture(3)],{start:'1',fontSize:'12'});
  assert.equal((await readDoc(out)).getPageCount(),3);
});
test('add page numbers rejects invalid size',async()=>{
  await assert.rejects(processPdf('number-pdf',[await fixture(1)],{start:'1',fontSize:'2'}),/Font size/);
});
test('add watermark returns a valid PDF and rejects unsupported glyphs',async()=>{
  const file=await fixture(2);
  const out=await processPdf('watermark-pdf',[file],{watermark:'CONFIDENTIAL',opacity:'25'});
  assert.equal((await readDoc(out)).getPageCount(),2);
  await assert.rejects(processPdf('watermark-pdf',[file],{watermark:'é',opacity:'20'}),/basic Latin/);
});
test('images to PDF embeds multiple PNGs as separate pages',async()=>{
  // A minimal transparent 1x1 PNG used only as an in-memory test fixture.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9NGdoAAAAASUVORK5CYII=','base64');
  const a=namedFile(png,'one.png','image/png');
  const b=namedFile(png,'two.png','image/png');
  const out=await processPdf('images-to-pdf',[a,b],{paper:'A4',margin:'10'});
  assert.equal((await readDoc(out)).getPageCount(),2);
});
test('damaged PDF fails with a useful error',async()=>{
  const bad=namedFile(new TextEncoder().encode('not a pdf'),'damaged.pdf');
  await assert.rejects(processPdf('rotate-pdf',[bad],{angle:'90'}),/encrypted, damaged, or unsupported/);
});

// The appended content stream contains the text matrix in PDF page coordinates.
function addedTextMatrix(page) {
  const stream=page.doc.context.lookup(page.node.Contents().asArray().at(-1),PDFRawStream);
  const commands=new TextDecoder().decode(decodePDFRawStream(stream).decode());
  return commands.split('\n').find(line=>line.endsWith(' Tm')).split(' ').slice(0,6).map(Number);
}

test('numbering uses the visible bottom center of a rotated and cropped page',async()=>{
  const doc=await PDFDocument.create();
  const page=doc.addPage([600,800]);
  page.setCropBox(70,90,400,580);
  page.setRotation(degrees(90));
  const result=await processPdf('number-pdf',[namedFile(await doc.save(),'rotated-cropped.pdf')],{start:'9',fontSize:'18'});
  const [a,b,c,d,x,y]=addedTextMatrix((await readDoc(result)).getPage(0));
  assert.ok(Math.abs(a)<1e-10 && b===1 && c===-1 && Math.abs(d)<1e-10);
  assert.equal(x,452);
  assert.ok(Math.abs(y-374.996)<1e-10);
});

test('watermark keeps its 35 degree visual angle on a rotated page',async()=>{
  const doc=await PDFDocument.create();
  doc.addPage([612,792]).setRotation(degrees(270));
  const result=await processPdf('watermark-pdf',[namedFile(await doc.save(),'rotated.pdf')],{watermark:'CHECK',opacity:'25'});
  const [cos,sin]=addedTextMatrix((await readDoc(result)).getPage(0));
  assert.ok(Math.abs(cos-Math.cos(305*Math.PI/180))<1e-10);
  assert.ok(Math.abs(sin-Math.sin(305*Math.PI/180))<1e-10);
});

test('images to PDF uses the displayed orientation of a phone JPEG',async t=>{
  // A 12 x 5 JPEG recorded with EXIF orientation 6 and a 5 x 12 canvas output.
  const jpg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAFAAwDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIAA2Vv/2Q==','base64');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAUAAAAMCAIAAAAlAuB6AAAAFElEQVR4nGNc6ivJgASYkDlDgA8A0HYBI3HdF0cAAAAASUVORK5CYII=','base64');
  const prior={document:globalThis.document,createImageBitmap:globalThis.createImageBitmap};
  t.after(()=>{
    for(const [key,value] of Object.entries(prior)){
      if(value===undefined)delete globalThis[key];
      else globalThis[key]=value;
    }
  });
  globalThis.createImageBitmap=async(file,options)=>{
    assert.equal(file.name,'phone.jpg');
    assert.equal(options.imageOrientation,'from-image');
    return {width:5,height:12,close(){}};
  };
  globalThis.document={createElement:()=>({
    getContext:()=>({drawImage(){}}),
    toBlob:callback=>callback(new Blob([png],{type:'image/png'}))
  })};
  const result=await processPdf('images-to-pdf',[namedFile(jpg,'phone.jpg','image/jpeg')],{paper:'Letter',margin:'10'});
  assert.deepEqual((await readDoc(result)).getPage(0).getSize(),{width:612,height:792});
});
