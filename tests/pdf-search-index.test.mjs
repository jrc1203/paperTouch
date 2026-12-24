import test from 'node:test';
import assert from 'node:assert/strict';
import {SearchIndex} from '../pdf-viewer-extension/pdf-search-index.js';

test('bounded search index locates results after eviction and empty pages', () => {
  const index = new SearchIndex(2, 3);
  index.add(1, ['a', 'b']);
  index.add(2, []);
  index.add(3, ['c']);
  index.add(4, ['d', 'e']);
  assert.equal(index.count, 5);
  assert.equal(index.get(1), undefined);
  assert.deepEqual(index.position(1), {page:1,offset:1});
  assert.deepEqual(index.position(2), {page:3,offset:0});
  assert.deepEqual(index.position(4), {page:4,offset:1});
  assert.equal(index.position(5), null);
  index.remember(1, ['a','b']);
  assert.ok(index.cachedMatches <= 3);
  index.clear();
  assert.equal(index.count, 0);
});

test('a single oversized page does not exceed the cache budget', () => {
  const index = new SearchIndex(2, 2);
  index.add(1, [1,2,3]);
  assert.equal(index.count, 3);
  assert.equal(index.get(1), undefined);
  assert.deepEqual(index.position(2), {page:1,offset:2});
});
