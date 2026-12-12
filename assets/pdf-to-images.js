import JSZip from 'jszip';
import { loadLocalPdf } from './pdf-document.js';
import { pdfImageOptions, pdfImagePages, pdfImageSize, PDF_IMAGE_MAX_SOURCE, PDF_IMAGE_MAX_OUTPUT } from './pdf-image-options.mjs';

function encode(canvas, { type, quality }) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === type) resolve(blob);
      else reject(new Error('This browser could not encode the selected image format.'));
    }, type, quality);
  });
}

async function renderPage(pdf, pageNumber, options, signal) {
  const page = await pdf.getPage(pageNumber);
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const viewport = page.getViewport({ scale: options.dpi / 72 });
    const { width, height } = pdfImageSize(viewport, pageNumber);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas is unavailable. Try an updated browser or a lower resolution.');
    const render = page.render({ canvasContext: context, viewport, background: '#ffffff' });
    const cancel = () => render.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await render.promise;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    signal.throwIfAborted();
    return await encode(canvas, options);
  } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}

export async function processPdfImages(file, values, signal, onProgress) {
  const options = pdfImageOptions(values);
  if (file.size > PDF_IMAGE_MAX_SOURCE) throw new Error('Choose a PDF up to 50 MB.');
  signal.throwIfAborted();
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const task = loadLocalPdf(bytes, { stopAtErrors: true, canvasMaxAreaInBytes: 64 * 1024 * 1024 });
  let destroyPromise;
  const destroy = () => destroyPromise ??= task.destroy().catch(() => {});
  signal.addEventListener('abort', destroy, { once: true });
  try {
    let pdf;
    try {
      pdf = await task.promise;
    } catch (error) {
      signal.throwIfAborted();
      if (error.name === 'PasswordException') throw new Error('Open and unlock this PDF before converting it.');
      throw new Error('Could not open this PDF. Choose a readable PDF and try again.');
    }
    const pages = pdfImagePages(values.ranges, pdf.numPages);
    const base = file.name.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{N}_ -]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 100) || 'document';
    const digits = String(pdf.numPages).length;
    const zip = pages.length > 1 ? new JSZip() : null;
    let size = 0;
    for (const [index, pageIndex] of pages.entries()) {
      signal.throwIfAborted();
      onProgress(index + 1, pages.length);
      const pageNumber = pageIndex + 1;
      const name = base + '-page-' + String(pageNumber).padStart(digits, '0') + '.' + options.format;
      const blob = await renderPage(pdf, pageNumber, options, signal);
      signal.throwIfAborted();
      size += blob.size;
      if (size > PDF_IMAGE_MAX_OUTPUT) throw new Error('The export exceeds 100 MB. Select fewer pages or lower the resolution.');
      if (!zip) return { blob, name };
      zip.file(name, await blob.arrayBuffer());
    }
    signal.throwIfAborted();
    onProgress();
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true });
    signal.throwIfAborted();
    return { blob, name: base + '-' + options.format + '.zip' };
  } finally {
    signal.removeEventListener('abort', destroy);
    await destroy();
  }
}
