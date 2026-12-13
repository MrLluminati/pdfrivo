import { cropOutputError, drawCrop, moveCrop, readCrop, resizeCrop } from './crop-geometry.mjs';

const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const pixelFields = ['x', 'y', 'width', 'height'];

function paint(canvas, bitmap, crop) {
  const scale = Math.min(1, 960 / Math.max(crop.width, crop.height));
  canvas.width = Math.max(1, Math.round(crop.width * scale));
  canvas.height = Math.max(1, Math.round(crop.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable in this browser.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
}

export function createCropEditor(root, options, onChange) {
  const stage = root.querySelector('.crop-stage');
  const source = root.querySelector('#crop-source');
  const selection = root.querySelector('#crop-box');
  const shade = root.querySelector('.crop-shade-window');
  const preview = root.querySelector('#crop-live-preview');
  const dimensions = root.querySelector('#crop-dimensions');
  const status = root.querySelector('#crop-status');
  const fields = Object.fromEntries(pixelFields.map(name => [name, options.querySelector('#field-' + name)]));
  let bitmap, rectangle, drag, frame = 0;

  function apply(crop, error = '', writeFields = false) {
    if (crop) rectangle = crop;
    if (writeFields) {
      for (const name of pixelFields) fields[name].value = crop[name];
    }
    status.textContent = error || (crop ? cropOutputError(crop) : '');
    status.hidden = !status.textContent;
    dimensions.textContent = crop ? crop.width + ' × ' + crop.height + ' px' : '—';
    preview.hidden = !crop;
    onChange(Boolean(crop) && !status.textContent);
    cancelAnimationFrame(frame);
    if (!crop) return;
    const { width, height } = bitmap;
    const position = {
      left: 100 * crop.x / width + '%',
      top: 100 * crop.y / height + '%',
      width: 100 * crop.width / width + '%',
      height: 100 * crop.height / height + '%',
    };
    Object.assign(selection.style, position);
    Object.assign(shade.style, position);
    frame = requestAnimationFrame(() => {
      try {
        paint(preview, bitmap, crop);
      } catch (error) {
        apply(null, error.message);
      }
    });
  }

  function refreshFromFields() {
    if (!bitmap) return;
    let crop;
    try {
      crop = readCrop(Object.fromEntries(pixelFields.map(name => [name, fields[name].value])), bitmap);
    } catch (error) {
      apply(null, error.message);
      return;
    }
    apply(crop);
  }

  const fullImage = () => ({ x: 0, y: 0, width: bitmap.width, height: bitmap.height });
  const reset = () => apply(fullImage(), '', true);
  root.querySelector('#reset-crop').addEventListener('click', reset);
  options.addEventListener('input', refreshFromFields);

  function imagePoint(event) {
    const bounds = stage.getBoundingClientRect();
    return {
      x: Math.round((event.clientX - bounds.left) * bitmap.width / bounds.width),
      y: Math.round((event.clientY - bounds.top) * bitmap.height / bounds.height),
    };
  }

  stage.addEventListener('pointerdown', event => {
    if (!bitmap || drag || event.button !== 0) return;
    const handle = event.target.closest('[data-crop-corner]');
    const moving = selection.contains(event.target);
    const mode = handle ? handle.dataset.cropCorner : moving ? 'move' : 'draw';
    drag = { pointer: event.pointerId, mode, start: imagePoint(event), crop: rectangle };
    (handle || selection).focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  function updateDrag(event) {
    if (drag?.pointer !== event.pointerId) return;
    const point = imagePoint(event);
    const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
    if (!dx && !dy && !drag.moved) return;
    drag.moved = true;
    const crop = drag.mode === 'draw' ? drawCrop(drag.start, point, bitmap) :
      drag.mode === 'move' ? moveCrop(drag.crop, dx, dy, bitmap) : resizeCrop(drag.crop, drag.mode, dx, dy, bitmap);
    apply(crop, '', true);
  }
  stage.addEventListener('pointermove', updateDrag);
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(eventName, event => {
      if (drag?.pointer !== event.pointerId) return;
      if (eventName === 'pointerup') updateDrag(event);
      drag = null;
    });
  }

  selection.addEventListener('keydown', event => {
    if (!bitmap || !Object.hasOwn(arrows, event.key)) return;
    const [x, y] = arrows[event.key];
    const step = event.shiftKey ? 10 : 1;
    const corner = event.target.dataset.cropCorner;
    const crop = corner ? resizeCrop(rectangle, corner, x * step, y * step, bitmap) :
      moveCrop(rectangle, x * step, y * step, bitmap);
    event.preventDefault();
    apply(crop, '', true);
  });

  function clear() {
    cancelAnimationFrame(frame);
    if (drag && stage.hasPointerCapture(drag.pointer)) stage.releasePointerCapture(drag.pointer);
    drag = null;
    bitmap?.close();
    bitmap = rectangle = null;
    source.width = source.height = preview.width = preview.height = 0;
    root.hidden = options.hidden = true;
    onChange(false);
  }

  function load(newBitmap) {
    clear();
    bitmap = newBitmap;
    stage.style.setProperty('--crop-ratio', bitmap.width / bitmap.height);
    stage.style.setProperty('--crop-stage-max', 400 * bitmap.width / bitmap.height + 'px');
    fields.x.max = bitmap.width - 1;
    fields.y.max = bitmap.height - 1;
    fields.width.max = bitmap.width;
    fields.height.max = bitmap.height;
    paint(source, bitmap, fullImage());
    root.hidden = options.hidden = false;
    reset();
  }

  return { load, clear, get bitmap() { return bitmap; } };
}
