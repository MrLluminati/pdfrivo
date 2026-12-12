import assert from 'node:assert/strict';
import test from 'node:test';
import { pdfImageOptions, pdfImagePages, pdfImageSize } from '../assets/pdf-image-options.mjs';

test('PDF image options distinguish JPEG compression from PNG and validate resolution', () => {
  assert.deepEqual(pdfImageOptions({ format: 'jpg', dpi: '150', quality: '82' }), {
    format: 'jpg', type: 'image/jpeg', dpi: 150, quality: 0.82,
  });
  assert.equal(pdfImageOptions({ format: 'png', dpi: '300', quality: '' }).quality, undefined);
  assert.throws(() => pdfImageOptions({ format: 'jpeg', dpi: '150', quality: '90' }), /Choose JPG or PNG/);
  assert.throws(() => pdfImageOptions({ format: 'jpg', dpi: '151', quality: '90' }), /Choose 72, 150, or 300 DPI/);
  assert.throws(() => pdfImageOptions({ format: 'jpg', dpi: '150', quality: '90.5' }), /JPG quality/);
});

test('image export matches the thumbnail selection and bounds both all and manual ranges', () => {
  assert.deepEqual(pdfImagePages('4, 1-3, 2', 6), [0, 1, 2, 3]);
  assert.deepEqual(pdfImagePages(' ALL ', 3), [0, 1, 2]);
  assert.equal(pdfImagePages('1-100, 1-10', 500).length, 100);
  assert.throws(() => pdfImagePages('all', 101), /up to 100 pages/);
  assert.throws(() => pdfImagePages('1-150000', 150000), /up to 100 pages/);
  assert.throws(() => pdfImagePages('7', 6), /between 1 and 6/);
});

test('raster dimensions round up without allocating oversized canvases', () => {
  assert.deepEqual(pdfImageSize({ width: 1239.8, height: 1754.2 }, 1), { width: 1240, height: 1755 });
  assert.deepEqual(pdfImageSize({ width: 288 * (150 / 72), height: 216 * (150 / 72) }, 1), { width: 600, height: 450 });
  assert.throws(() => pdfImageSize({ width: 8200, height: 100 }, 2), /Page 2 is too large/);
  assert.throws(() => pdfImageSize({ width: 4096, height: 4096 }, 3), /Page 3 is too large/);
  assert.throws(() => pdfImageSize({ width: Infinity, height: 100 }, 4), /Page 4 has an invalid size/);
});
