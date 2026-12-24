// SPDX-License-Identifier: MIT
// Author: JoyRC
// Estimate retained text and range storage. Large entries can be searched without caching.
export class SearchTextCache {
  constructor(budget = 8 * 1024 * 1024) {
    this.budget = budget;
    this.bytes = 0;
    this.entries = new Map();
  }

  get(page) {
    const entry = this.entries.get(page);
    if (!entry) return undefined;
    this.entries.delete(page);
    this.entries.set(page, entry);
    return entry.value;
  }

  set(page, value) {
    const old = this.entries.get(page);
    if (old) {
      this.bytes -= old.bytes;
      this.entries.delete(page);
    }
    const bytes = value.text.length * 2 + value.ranges.length * 32;
    if (bytes > this.budget) return;
    while ((this.bytes + bytes > this.budget || this.entries.size >= 256) && this.entries.size) {
      const first = this.entries.keys().next().value;
      this.bytes -= this.entries.get(first).bytes;
      this.entries.delete(first);
    }
    this.entries.set(page, {value, bytes});
    this.bytes += bytes;
  }

  clear() {
    this.entries.clear();
    this.bytes = 0;
  }
}

