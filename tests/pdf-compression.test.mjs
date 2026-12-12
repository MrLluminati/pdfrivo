import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { compressPdf } from '../assets/pdf-compression.js';

const asFile = bytes => new File([bytes], 'sample.pdf', { type: 'application/pdf' });

test('lossless compression reduces unfiltered streams while retaining the page and form', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([300, 420]);
  const contents = 'q 0 0 m 100 100 l S Q\n'.repeat(5000);
  const streamRef = pdf.context.register(pdf.context.stream(contents));
  page.node.addContentStream(streamRef);
  const field = pdf.getForm().createTextField('reference');
  field.setText('ABC-42');
  field.addToPage(page, { x: 20, y: 20, width: 120, height: 20 });
  pdf.setTitle('Original metadata');
  const file = asFile(await pdf.save({ useObjectStreams: false }));

  const result = await compressPdf(file, 'lossless');
  assert.equal(result.compression, 'reduced');
  assert.equal(result.name, 'sample-compressed.pdf');
  assert.ok(result.blob.size < file.size / 3);
  const reopened = await PDFDocument.load(await result.blob.arrayBuffer());
  const stream = reopened.context.lookup(streamRef);
  assert.ok(stream instanceof PDFRawStream);
  assert.equal(stream.dict.lookup(PDFName.of('Filter')), PDFName.of('FlateDecode'));
  assert.equal(new TextDecoder().decode(decodePDFRawStream(stream).decode()), contents);
  assert.equal(reopened.getTitle(), 'Original metadata');
  assert.deepEqual(reopened.getPage(0).getSize(), { width: 300, height: 420 });
  assert.equal(reopened.getForm().getTextField('reference').getText(), 'ABC-42');
});

test('signed PDFs are returned byte-for-byte and never reported as compressed', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.catalog.set(PDFName.of('Perms'), pdf.context.obj({
    DocMDP: { Type: 'Sig', ByteRange: [0, 14, 24, 25] },
  }));
  const file = asFile(await pdf.save());
  const output = await compressPdf(file, 'small');
  assert.equal(output.compression, 'signed');
  assert.equal(output.blob, file);
  assert.equal(output.name, 'sample.pdf');
});

test('an already compact PDF is returned as the original download', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const file = asFile(await pdf.save({ useObjectStreams: true }));
  const output = await compressPdf(file, 'balanced');
  assert.equal(output.compression, 'unchanged');
  assert.equal(output.blob, file);
});

test('compression rejects malformed input and respects cancellation', async () => {
  const file = asFile('invalid PDF');
  await assert.rejects(compressPdf(file, 'balanced'), /Could not open this PDF/);
  const signal = AbortSignal.abort();
  await assert.rejects(compressPdf(file, 'lossless', signal), { name: 'AbortError' });
});
