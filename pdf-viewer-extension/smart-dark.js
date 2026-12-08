// SPDX-License-Identifier: MIT
// Author: JoyRC
const UNIT_BOX = [[0, 0], [1, 0], [1, 1], [0, 1]];
const SCAN_COVERAGE = 0.82;

function transformPoint(matrix, [x, y]) {
  return [matrix.a * x + matrix.c * y + matrix.e,
    matrix.b * x + matrix.d * y + matrix.f];
}

export function imageRegions(operators, ops, viewport, width, height) {
  let matrix = new DOMMatrix(viewport);
  const stack = [];
  const images = [];
  const complex = new Set([ops.beginGroup, ops.shadingFill, ops.paintImageMaskXObjectGroup,
    ops.paintInlineImageXObjectGroup, ops.paintImageXObjectRepeat,
    ops.paintImageMaskXObjectRepeat, ops.paintSolidColorImageMask]);
  for (let i = 0; i < operators.fnArray.length; i++) {
    const op = operators.fnArray[i];
    const args = operators.argsArray[i];
    if (op === ops.save || op === ops.paintFormXObjectBegin) {
      stack.push(matrix);
      if (op === ops.paintFormXObjectBegin && args?.[0]) {
        matrix = matrix.multiply(new DOMMatrix(args[0]));
      }
    } else if (op === ops.restore || op === ops.paintFormXObjectEnd) {
      matrix = stack.pop() ?? matrix;
    } else if (op === ops.transform) {
      matrix = matrix.multiply(new DOMMatrix(args));
    } else if (complex.has(op)) {
      return null;
    } else if (op === ops.paintImageXObject || op === ops.paintInlineImageXObject ||
        op === ops.paintImageMaskXObject) {
      const corners = UNIT_BOX.map(point => transformPoint(matrix, point));
      // Only count the visible portion of an axis-aligned image as scan coverage.
      const [a, b, c] = corners;
      const aligned = (a[0] === b[0] && b[1] === c[1]) ||
          (a[1] === b[1] && b[0] === c[0]);
      const xs = corners.map(point => point[0]);
      const ys = corners.map(point => point[1]);
      const span = (values, limit) =>
        Math.max(0, Math.min(limit, Math.max(...values)) - Math.max(0, Math.min(...values)));
      if (aligned && span(xs, width) * span(ys, height) >= width * height * SCAN_COVERAGE) {
        return null;
      }
      // A stencil can contain text or line art. Its unit box isn't a color photo.
      if (op === ops.paintImageMaskXObject) return null;
      // Use the same winding for reflected images so overlapping clips form a union.
      if (matrix.a * matrix.d - matrix.b * matrix.c < 0) corners.reverse();
      images.push(corners);
    }
  }
  return images;
}

export function makeDarkCanvas(original, images) {
  const canvas = document.createElement('canvas');
  canvas.width = original.width;
  canvas.height = original.height;
  const context = canvas.getContext('2d', {alpha: false});
  context.filter = 'invert(.9) hue-rotate(180deg) brightness(.93)';
  context.drawImage(original, 0, 0);
  if (images.length) {
    context.filter = 'none';
    context.beginPath();
    for (const [first, ...rest] of images) {
      context.moveTo(...first);
      for (const point of rest) context.lineTo(...point);
      context.closePath();
    }
    context.clip();
    context.drawImage(original, 0, 0);
  }
  return canvas;
}
