import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/build/pdf.mjs';
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerURL;

export function loadLocalPdf(bytes, options = {}) {
  const resources = new URL(import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/pdfjs-assets/', location.origin);
  return getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    cMapUrl: new URL('cmaps/', resources).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('standard_fonts/', resources).href,
    iccUrl: new URL('iccs/', resources).href,
    wasmUrl: new URL('wasm/', resources).href,
    ...options,
  });
}
