// SPDX-License-Identifier: MIT
// Author: JoyRC
// OCR coordinates are stored in PDF space so zoom and rotation remain aligned.
export function makeOcrIndex(words, viewport, pixelRatio) {
  let text = '';
  const ranges = [];
  const boxes = [];
  for (const word of words) {
    const {x0, y0, x1, y1} = word.bbox;
    const point = (x, y) => viewport.convertToPdfPoint(x / pixelRatio, y / pixelRatio);
    const value = word.text.trim();
    const index = boxes.length;
    boxes.push({text:value, points:[point(x0,y0), point(x1,y0), point(x0,y1)]});
    ranges.push({index, start:text.length, end:text.length + value.length});
    text += value + ' ';
  }
  return {boxes, index:{text, ranges}};
}

export function renderOcrLayer(ocr, container, viewport) {
  const textDivs = [];
  const measure = document.createElement('canvas').getContext('2d');
  for (const box of ocr.boxes) {
    const [a, b, c] = box.points.map(point => viewport.convertToViewportPoint(...point));
    const width = Math.hypot(b[0]-a[0], b[1]-a[1]);
    const height = Math.hypot(c[0]-a[0], c[1]-a[1]);
    const angle = Math.atan2(b[1]-a[1], b[0]-a[0]);
    const span = document.createElement('span');
    span.textContent = box.text + ' ';
    measure.font = height + 'px sans-serif';
    const natural = measure.measureText(box.text).width || 1;
    Object.assign(span.style, {left:a[0]+'px', top:a[1]+'px', fontSize:height+'px',
      lineHeight:'1', fontFamily:'sans-serif', transformOrigin:'0 0',
      transform:'rotate('+angle+'rad) scaleX('+width/natural+')'});
    container.append(span);
    textDivs.push(span);
  }
  return {textDivs, cancel() {}};
}
