import assert from 'node:assert/strict';
import test from 'node:test';
import { cropOutputError, drawCrop, moveCrop, readCrop, resizeCrop } from '../assets/crop-geometry.mjs';

const image = { width: 100, height: 80 };
const rect = { x: 10, y: 15, width: 40, height: 25 };

test('crop movement keeps the selected size at every image boundary', () => {
  assert.deepEqual(moveCrop(rect, -90, 100, image), { x: 0, y: 55, width: 40, height: 25 });
});

test('resizing clamps the moving corner while preserving the opposite corner', () => {
  assert.deepEqual(resizeCrop(rect, 'nw', 800, -100, image), { x: 49, y: 0, width: 1, height: 40 });
  assert.deepEqual(resizeCrop(rect, 'se', 100, -30, image), { x: 10, y: 15, width: 90, height: 1 });
});

test('dragging outside the previous crop can start a new rectangle in any direction', () => {
  assert.deepEqual(drawCrop({ x: 75, y: 64 }, { x: 12, y: 20 }, image), { x: 12, y: 20, width: 63, height: 44 });
  assert.deepEqual(drawCrop({ x: 100, y: 80 }, { x: 110, y: 100 }, image), { x: 99, y: 79, width: 1, height: 1 });
});

test('exact crop fields reject empty, fractional and out-of-bounds values', () => {
  assert.deepEqual(readCrop({ x: '10', y: '15', width: '40', height: '25' }, image), rect);
  assert.throws(() => readCrop({ ...rect, x: '' }, image), /whole numbers/);
  assert.throws(() => readCrop({ ...rect, height: 1.5 }, image), /whole numbers/);
  assert.throws(() => readCrop({ ...rect, width: 91 }, image), /fit within/);
  assert.match(cropOutputError({ width: 8000, height: 8000 }), /50 million pixels/);
  assert.match(cropOutputError({ width: 12001, height: 1 }), /12,000 pixels/);
});
