// SPDX-License-Identifier: MIT
// Author: JoyRC
import test from 'node:test';
import assert from 'node:assert/strict';
import {formatPageDimensions, initProperties} from '../pdf-viewer-extension/pdf-properties.js';

test('Page dimensions use the multiplication sign and preserve orientation', () => {
  assert.equal(formatPageDimensions({width: 612, height: 792}), '8.50 \u00d7 11.00 in (portrait)');
  assert.equal(formatPageDimensions({width: 792, height: 612}), '11.00 \u00d7 8.50 in (landscape)');
  assert.equal(formatPageDimensions(null), null);
});

test('Missing property values use a single em dash', async t => {
  const element = () => ({
    children: [], textContent: '', append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
  });
  const details = element();
  const raw = element();
  const pre = element();
  raw.querySelector = () => pre;
  const dialog = {open: false, querySelector: selector => selector === 'dl' ? details : raw,
    showModal() { this.open = true; }};
  let onClick;
  const button = {addEventListener: (_, fn) => { onClick = fn; }};
  const options = {hidePopover() {}};
  const doc = {querySelector: selector => ({
    '#document-properties': dialog, '#show-document-properties': button, '#viewer-options': options,
  })[selector], createElement: element};
  const previous = globalThis.document;
  globalThis.document = doc;
  t.after(() => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
  initProperties(() => ({
    documentInfo: {pageCount: 1}, currentPage: 1, rotation: 0, fileName: 'test.pdf',
    originalBytes: new Uint8Array(100),
    engine: {getPageSize: async () => ({width: 612, height: 792}), getSignatureSummary: async () => []},
  }));
  await onClick();
  const fields = details.children.flatMap(group => group.children);
  const values = fields.filter((_, index) => index % 2 === 1).map(node => node.textContent);
  assert.ok(values.includes('\u2014'));
  assert.ok(values.includes('8.50 \u00d7 11.00 in (portrait)'));
  assert.equal(dialog.open, true);
});
