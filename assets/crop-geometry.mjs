const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function readCrop(values, image) {
  const whole = value => (typeof value === 'number' || typeof value === 'string') &&
    String(value).trim() !== '' && Number.isInteger(Number(value));
  const { x, y, width, height } = values;
  if (!whole(x) || !whole(y) || Number(x) < 0 || Number(y) < 0) {
    throw new Error('Left and top must be non-negative whole numbers.');
  }
  if (!whole(width) || !whole(height) || Number(width) < 1 || Number(height) < 1) {
    throw new Error('Crop width and height must be positive whole numbers.');
  }
  const crop = { x: Number(x), y: Number(y), width: Number(width), height: Number(height) };
  if (crop.x + crop.width > image.width || crop.y + crop.height > image.height) {
    throw new Error('The crop must fit within the original image.');
  }
  return crop;
}

export function cropOutputError(crop) {
  if (Math.max(crop.width, crop.height) > 12000) return 'Choose a crop up to 12,000 pixels on each side.';
  if (crop.width * crop.height > 50_000_000) return 'Choose a crop no larger than 50 million pixels.';
  return '';
}

export function moveCrop(crop, dx, dy, image) {
  return {
    ...crop,
    x: clamp(crop.x + dx, 0, image.width - crop.width),
    y: clamp(crop.y + dy, 0, image.height - crop.height),
  };
}

export function resizeCrop(crop, corner, dx, dy, image) {
  const right = crop.x + crop.width;
  const bottom = crop.y + crop.height;
  const west = corner.endsWith('w');
  const north = corner.startsWith('n');
  const x = west ? clamp(crop.x + dx, 0, right - 1) : crop.x;
  const y = north ? clamp(crop.y + dy, 0, bottom - 1) : crop.y;
  return {
    x, y,
    width: (west ? right : clamp(right + dx, x + 1, image.width)) - x,
    height: (north ? bottom : clamp(bottom + dy, y + 1, image.height)) - y,
  };
}

export function drawCrop(start, end, image) {
  const x = clamp(Math.min(start.x, end.x), 0, image.width - 1);
  const y = clamp(Math.min(start.y, end.y), 0, image.height - 1);
  return {
    x, y,
    width: clamp(Math.max(start.x, end.x), x + 1, image.width) - x,
    height: clamp(Math.max(start.y, end.y), y + 1, image.height) - y,
  };
}
