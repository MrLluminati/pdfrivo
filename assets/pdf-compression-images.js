import { JpegEmbedder, PDFArray, PDFName } from 'pdf-lib';

const PIXEL_LIMIT = 16_000_000;
const imageFormats = ['DCTDecode', 'FlateDecode'];
const protectedKeys = ['Decode', 'ImageMask', 'Mask', 'SMask', 'SMaskInData', 'Alternates'];

async function inflateImage(bytes, expectedSize, signal) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'), { signal });
  const reader = stream.getReader();
  const samples = new Uint8Array(expectedSize);
  let offset = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return offset === expectedSize ? samples : null;
      if (offset + value.length > expectedSize) return null;
      samples.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function recompressPdfImage(stream, compression, signal) {
  const dict = stream.dict;
  const get = name => dict.lookup(PDFName.of(name));
  const filters = get('Filter');
  const filterObject = filters instanceof PDFArray && filters.size() === 1 ? filters.lookup(0) : filters;
  if (filterObject && !(filterObject instanceof PDFName)) return null;
  const filter = filterObject?.decodeText();
  const color = get('ColorSpace');
  const width = get('Width')?.asNumber?.();
  const height = get('Height')?.asNumber?.();
  const gray = color === PDFName.of('DeviceGray');
  if (get('Subtype') !== PDFName.of('Image') || (!gray && color !== PDFName.of('DeviceRGB')) ||
      get('BitsPerComponent')?.asNumber?.() !== 8 ||
      !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width * height > PIXEL_LIMIT || Math.max(width, height) > 8192 ||
      (filter && !imageFormats.includes(filter)) || dict.has(PDFName.of('DecodeParms')) ||
      protectedKeys.some(name => dict.has(PDFName.of(name)))) return null;

  const bytes = stream.getContents();
  const scale = Math.min(1, compression.maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;
  let bitmap;
  try {
    if (filter === 'DCTDecode') {
      const header = await JpegEmbedder.for(bytes.byteOffset || bytes.length !== bytes.buffer.byteLength ? bytes.slice() : bytes);
      if (header.width !== width || header.height !== height || header.colorSpace !== color.decodeText()) return null;
      bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'none' });
      if (bitmap.width !== width || bitmap.height !== height) return null;
      signal.throwIfAborted();
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } else {
      const components = gray ? 1 : 3;
      const expectedSize = width * height * components;
      const samples = filter === 'FlateDecode' ? await inflateImage(bytes, expectedSize, signal) : bytes;
      if (samples?.length !== expectedSize) return null;
      signal.throwIfAborted();
      const rgba = new ImageData(width, height);
      for (let source = 0, target = 0; source < expectedSize; source += components, target += 4) {
        rgba.data[target] = samples[source];
        rgba.data[target + 1] = samples[source + (gray ? 0 : 1)];
        rgba.data[target + 2] = samples[source + (gray ? 0 : 2)];
        rgba.data[target + 3] = 255;
      }
      bitmap = await createImageBitmap(rgba);
      signal.throwIfAborted();
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }
    const jpg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', compression.quality));
    if (jpg?.type !== 'image/jpeg') return null;
    return { bytes: new Uint8Array(await jpg.arrayBuffer()), width: canvas.width, height: canvas.height };
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
  }
}
