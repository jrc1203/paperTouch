import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPage, resolvePage} from '../pdf-viewer-extension/page-labels.js';

test('printed labels and physical page numbers both work', () => {
  const labels = ['i', 'ii', '1', '2'];
  assert.equal(displayPage(3, labels), '1');
  assert.equal(resolvePage('ii', labels, 4), 2);
  assert.equal(resolvePage('1', labels, 4), 3);
  assert.equal(resolvePage('#1', labels, 4), 1);
  assert.equal(resolvePage('99', labels, 4), null);
  assert.equal(resolvePage('', labels, 4), null);
  assert.equal(displayPage(4, null), '4');
});
