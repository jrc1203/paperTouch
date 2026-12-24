// SPDX-License-Identifier: MIT
// Author: JoyRC
// Warm a small number of pages ahead of fast scrolling. The normal observer
// remains responsible for the visible pages and its usual 1200px buffer.
export function initAdaptiveRendering({list, visiblePages, records, renderPage, releasePage}) {
  let previousTop = list.scrollTop;
  let previousTime = performance.now();
  let frame = 0;
  const warmed = new Set();

  function update() {
    frame = 0;
    const now = performance.now();
    const top = list.scrollTop;
    const delta = top - previousTop;
    const speed = Math.abs(delta) / Math.max(16, now - previousTime);
    previousTop = top;
    previousTime = now;
    const viewport = list.getBoundingClientRect();
    const direction = Math.sign(delta);
    const count = speed > 2 ? 3 : speed > .8 ? 1 : 0;
    const visible = [...visiblePages].map(page => records.get(page)?.pageNumber).filter(Boolean);
    const desired = new Set();
    if (direction && count && visible.length) {
      const edge = direction > 0 ? Math.max(...visible) : Math.min(...visible);
      for (let i = 1; i <= count; i++) {
        const number = edge + direction * i;
        const page = list.querySelector('[data-page-number="' + number + '"]');
        if (page) desired.add(page);
      }
    }
    for (const page of warmed) {
      if (desired.has(page)) continue;
      const bounds = page.getBoundingClientRect();
      if (bounds.bottom < viewport.top - 1200 || bounds.top > viewport.bottom + 1200)
        releasePage(page);
      warmed.delete(page);
    }
    for (const page of desired) {
      if (!warmed.has(page)) {
        warmed.add(page);
        renderPage(page);
      }
    }
  }

  list.addEventListener('scroll', () => {
    if (!frame) frame = requestAnimationFrame(update);
  }, {passive:true});
}
