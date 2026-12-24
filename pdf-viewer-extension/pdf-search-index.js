// SPDX-License-Identifier: MIT
// Author: JoyRC
// Keep counts for every page, and retain detailed matches for a bounded set of pages.
export class SearchIndex {
  constructor(maxPages = 128, maxMatches = 20_000) {
    this.maxPages = maxPages;
    this.maxMatches = maxMatches;
    this.clear();
  }

  clear() {
    this.ends = [0];
    this.pages = new Map();
    this.cachedMatches = 0;
  }

  get count() { return this.ends[this.ends.length - 1]; }

  add(page, matches) {
    if (page !== this.ends.length) throw new Error('Search pages must arrive in order.');
    this.ends.push(this.count + matches.length);
    this.remember(page, matches);
  }

  remember(page, matches) {
    const old = this.pages.get(page);
    if (old) { this.cachedMatches -= old.length; this.pages.delete(page); }
    if (!matches.length || matches.length > this.maxMatches) return;
    this.pages.set(page, matches);
    this.cachedMatches += matches.length;
    while (this.pages.size > this.maxPages || this.cachedMatches > this.maxMatches) {
      const first = this.pages.keys().next().value;
      this.cachedMatches -= this.pages.get(first).length;
      this.pages.delete(first);
    }
  }

  get(page) {
    const matches = this.pages.get(page);
    if (matches) { this.pages.delete(page); this.pages.set(page, matches); }
    return matches;
  }

  position(index) {
    if (index < 0 || index >= this.count) return null;
    let low = 1, high = this.ends.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.ends[middle] > index) high = middle;
      else low = middle + 1;
    }
    return {page:low, offset:index - this.ends[low - 1]};
  }
}
