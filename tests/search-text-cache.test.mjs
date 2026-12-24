import test from 'node:test';
import assert from 'node:assert/strict';
import {SearchTextCache} from '../pdf-viewer-extension/search-text-cache.js';

const value = text => ({text, ranges: []});

test('search cache evicts least recently used pages within its budget', () => {
  const cache = new SearchTextCache(8);
  cache.set(1, value('aa'));
  cache.set(2, value('bb'));
  assert.equal(cache.get(1).text, 'aa');
  cache.set(3, value('cc'));
  assert.equal(cache.get(2), undefined);
  assert.equal(cache.get(3).text, 'cc');
  assert.equal(cache.bytes, 8);
  cache.clear();
  assert.equal(cache.bytes, 0);
  assert.equal(cache.get(1), undefined);
});

test('oversized pages are not retained and replacement releases old entries', () => {
  const cache = new SearchTextCache(8);
  cache.set(1, value('aa'));
  cache.set(1, value('too large'));
  assert.equal(cache.get(1), undefined);
  assert.equal(cache.bytes, 0);
});

test('range estimates count towards the budget', () => {
  const cache = new SearchTextCache(32);
  cache.set(1, {text: 'a', ranges: [{}]});
  assert.equal(cache.get(1), undefined);
});

test('empty pages cannot grow the entry count indefinitely', () => {
  const cache = new SearchTextCache();
  for (let page = 0; page < 1000; page++) cache.set(page, value(''));
  assert.equal(cache.entries.size, 256);
});
