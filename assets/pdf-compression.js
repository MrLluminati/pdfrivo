import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import { recompressPdfImage } from './pdf-compression-images.js';

const MAX_SOURCE = 50 * 1024 * 1024;
const compressionLevels = {
  lossless: null,
  balanced: { maxEdge: 2400, quality: 0.78 },
  small: { maxEdge: 1600, quality: 0.62 },
};
const key = name => PDFName.of(name);

function hasSignature(objects) {
  const stack = objects.map(([, object]) => object);
  const visited = new Set();
  while (stack.length) {
    const object = stack.pop();
    if (visited.has(object)) continue;
    visited.add(object);
    if (object instanceof PDFDict) {
      const type = object.get(key('Type'));
      if (type === key('Sig') || type === key('DocTimeStamp') ||
          (object.has(key('ByteRange')) && object.has(key('Contents')))) return true;
      for (const [, value] of object.entries()) stack.push(value);
    } else if (object instanceof PDFArray) {
      for (const value of object.asArray()) stack.push(value);
    } else if (object instanceof PDFRawStream) {
      stack.push(object.dict);
    }
  }
  return false;
}

function compressedStream(original, filter, bytes) {
  const dictionary = original.dict.clone();
  dictionary.set(key('Filter'), key(filter));
  dictionary.set(key('Length'), PDFNumber.of(bytes.length));
  return PDFRawStream.of(dictionary, bytes);
}

export async function compressPdf(file, level, signal = new AbortController().signal, onProgress = () => {}) {
  if (!Object.hasOwn(compressionLevels, level)) throw new Error('Choose a compression level.');
  if (file.size > MAX_SOURCE) throw new Error('Choose a PDF up to 50 MB.');
  signal.throwIfAborted();
  let document;
  try {
    const original = await file.arrayBuffer();
    signal.throwIfAborted();
    document = await PDFDocument.load(original, { updateMetadata: false, throwOnInvalidObject: true });
    if (document.getPageCount() === 0) throw new Error('No pages.');
  } catch {
    signal.throwIfAborted();
    throw new Error('Could not open this PDF. Unlock password-protected PDFs before compressing them.');
  }
  signal.throwIfAborted();
  const { context } = document;
  const objects = context.enumerateIndirectObjects();
  if (hasSignature(objects)) return { blob: file, name: file.name, compression: 'signed' };

  const compression = compressionLevels[level];
  const streams = objects.filter(([, object]) => object instanceof PDFRawStream && object.dict.lookup(key('Type')) !== key('Metadata'));
  for (const [index, [ref, stream]] of streams.entries()) {
    signal.throwIfAborted();
    onProgress(index + 1, streams.length);
    if (index % 20 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();

    let best = stream;
    if (!stream.dict.has(key('Filter')) && !stream.dict.has(key('DecodeParms')) && stream.getContentsSize() > 32) {
      const deflated = context.flateStream(stream.getContents()).getContents();
      if (deflated.length + 24 < stream.getContentsSize()) best = compressedStream(stream, 'FlateDecode', deflated);
    }
    if (compression && stream.dict.lookup(key('Subtype')) === key('Image')) {
      let image;
      try {
        image = await recompressPdfImage(stream, compression, signal);
      } catch {
        // Retain the original encoding if the browser cannot decode an image.
      }
      signal.throwIfAborted();
      if (image && image.bytes.length < best.getContentsSize()) {
        best = compressedStream(stream, 'DCTDecode', image.bytes);
        best.dict.set(key('ColorSpace'), key('DeviceRGB'));
        best.dict.set(key('Width'), PDFNumber.of(image.width));
        best.dict.set(key('Height'), PDFNumber.of(image.height));
      }
    }
    if (best !== stream) context.assign(ref, best);
  }
  signal.throwIfAborted();
  onProgress();
  const bytes = await document.save({ useObjectStreams: true, updateFieldAppearances: false, addDefaultPage: false });
  signal.throwIfAborted();
  if (bytes.length >= file.size) return { blob: file, name: file.name, compression: 'unchanged' };
  const base = file.name.replace(/\.pdf$/i, '') || 'document';
  return { blob: new Blob([bytes], { type: 'application/pdf' }), name: base + '-compressed.pdf', compression: 'reduced' };
}
