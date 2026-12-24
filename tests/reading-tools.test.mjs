import test from 'node:test';
import assert from 'node:assert/strict';
import {researchMarkdown} from '../pdf-viewer-extension/research-notes.js';
import {makeOcrIndex} from '../pdf-viewer-extension/ocr-layer.js';

test('research notes group page highlights and suppress repeated segments', () => {
  const text = researchMarkdown('Circuit.pdf', [
    {page:2, group:'a', kind:'highlight', text:'small signal'},
    {page:2, group:'a', kind:'highlight', text:'small signal'},
    {page:1, kind:'pen'},
  ]);
  assert.match(text, /## Page 1\n\n- Pen mark/);
  assert.equal(text.match(/small signal/g).length, 1);
  assert.match(text, /## Page 2\n\n- small signal/);
});

test('OCR word ranges retain PDF coordinates and searchable offsets', () => {
  const viewport = {convertToPdfPoint:(x,y) => [x, 100-y]};
  const ocr = makeOcrIndex([{text:'Gain',bbox:{x0:20,y0:10,x1:60,y1:30}},
    {text:'stage',bbox:{x0:64,y0:10,x1:100,y1:30}}], viewport, 2);
  assert.equal(ocr.index.text, 'Gain stage ');
  assert.deepEqual(ocr.index.ranges[1], {index:1,start:5,end:10});
  assert.deepEqual(ocr.boxes[0].points, [[10,95],[30,95],[10,85]]);
});
