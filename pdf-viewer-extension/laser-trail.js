// SPDX-License-Identifier: MIT
// Loaded in the PDF viewer and the isolated webpage markup context.
globalThis.paperTouchLaser = function createLaser() {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#ff2015');
  line.setAttribute('stroke-width', '2.4');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-linejoin', 'round');
  line.style.filter = 'drop-shadow(0 0 1px red) drop-shadow(0 0 3px red) drop-shadow(0 0 7px #ff150099)';
  let x, y, curve = '', count = 0;
  // Smooth tiny hand movements and join quadratic curves at their midpoints.
  line.addPoint = (px, py) => {
    if (count++ >= 4000) return;
    if (!curve) {
      x = px;
      y = py;
      curve = 'M' + x + ' ' + y;
    } else {
      const weight = Math.hypot(px-x, py-y) < 4 ? .45 : .85;
      const nx = x + weight * (px-x), ny = y + weight * (py-y);
      curve += ' Q' + x + ' ' + y + ' ' + (x+nx)/2 + ' ' + (y+ny)/2;
      x = nx;
      y = ny;
    }
    line.setAttribute('d', curve + ' L' + x + ' ' + y);
  };
  return line;
};
