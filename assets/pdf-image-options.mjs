import { parseRanges } from './ranges.mjs';

export const PDF_IMAGE_MAX_PAGES = 100;
export const PDF_IMAGE_MAX_SOURCE = 50 * 1024 * 1024;
export const PDF_IMAGE_MAX_OUTPUT = 100 * 1024 * 1024;
export const PDF_IMAGE_RESOLUTIONS = [72, 150, 300];

export function pdfImageOptions(values) {
  const { format } = values;
  if (format !== 'jpg' && format !== 'png') throw new Error('Choose JPG or PNG.');
  const dpi = Number(values.dpi);
  if (!PDF_IMAGE_RESOLUTIONS.includes(dpi)) throw new Error('Choose 72, 150, or 300 DPI.');
  const quality = Number(values.quality);
  if (format === 'jpg' && (!Number.isInteger(quality) || quality < 1 || quality > 100)) {
    throw new Error('Enter a JPG quality between 1 and 100.');
  }
  return { format, type: format === 'jpg' ? 'image/jpeg' : 'image/png', dpi, quality: format === 'jpg' ? quality / 100 : undefined };
}

export function pdfImagePages(ranges, pageCount) {
  if (String(ranges).trim().toLowerCase() !== 'all') {
    return parseRanges(ranges, pageCount, PDF_IMAGE_MAX_PAGES).sort((a, b) => a - b);
  }
  if (pageCount === 0) throw new Error('This PDF contains no pages.');
  if (pageCount > PDF_IMAGE_MAX_PAGES) {
    throw new Error('Choose up to ' + PDF_IMAGE_MAX_PAGES + ' pages at a time.');
  }
  return Array.from({ length: pageCount }, (_, index) => index);
}

export function pdfImageSize(viewport, pageNumber) {
  // A whole-pixel dimension can be fractionally high after multiplying by DPI / 72.
  const roundUp = dimension => Math.ceil(dimension - Math.abs(dimension) * 4 * Number.EPSILON);
  const width = roundUp(viewport.width);
  const height = roundUp(viewport.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error('Page ' + pageNumber + ' has an invalid size.');
  }
  if (width > 8192 || height > 8192 || width * height > 16_000_000) {
    throw new Error('Page ' + pageNumber + ' is too large at this resolution. Choose a lower resolution or omit the page.');
  }
  return { width, height };
}
