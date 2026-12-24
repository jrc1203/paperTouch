// SPDX-License-Identifier: MIT
// Author: JoyRC
// An optional underline follows the page. It never receives pointer events.
export function rulerPosition(y, top, height) {
  return height > 0 ? Math.max(0, Math.min(1, (y - top) / height)) : 0;
}

export function initReadingRuler({list, getState}) {
  const toggle = document.querySelector('#reading-ruler');
  const line = document.createElement('div');
  line.className = 'reading-ruler-line';
  line.setAttribute('aria-hidden', 'true');
  let enabled = false;
  let position = .25;
  let edited = false;

  function setEnabled(value) {
    enabled = value === true;
    toggle.setAttribute('aria-pressed', String(enabled));
    if (!enabled) line.remove();
  }

  function place(page, fraction) {
    if (!enabled || !page) return;
    position = Math.max(0, Math.min(1, fraction));
    line.style.top = (position * 100) + '%';
    if (line.parentElement !== page) page.append(line);
  }

  toggle.addEventListener('click', () => {
    edited = true;
    setEnabled(!enabled);
    if (enabled) {
      const {currentPage} = getState();
      place(list.querySelector('.page[data-page-number="' + currentPage + '"]'), position);
    }
    chrome.storage.local.set({pdfReadingRuler: enabled}).catch(console.warn);
  });

  list.addEventListener('pointermove', event => {
    if (!enabled || event.pointerType === 'touch' || event.buttons ||
        (list.dataset.annotationTool && list.dataset.annotationTool !== 'read')) return;
    const page = event.target.closest('.page');
    if (!page) return;
    const bounds = page.getBoundingClientRect();
    place(page, rulerPosition(event.clientY, bounds.top, bounds.height));
  });

  // Keyboard users can move the underline one line at a time.
  document.addEventListener('keydown', event => {
    if (!enabled || !event.altKey || event.ctrlKey || event.metaKey ||
        !['ArrowUp', 'ArrowDown'].includes(event.key) ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog[open]'))) return;
    const {currentPage} = getState();
    const page = line.parentElement?.isConnected ? line.parentElement :
      list.querySelector('.page[data-page-number="' + currentPage + '"]');
    if (!page) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const step = 24 / Math.max(1, page.clientHeight);
    place(page, position + (event.key === 'ArrowDown' ? step : -step));
    const bounds = line.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) {
      list.scrollTop += bounds.top - viewport.top - viewport.height / 3;
    }
  }, true);

  // A page jump or layout change may detach the old page from the list.
  list.addEventListener('scroll', () => {
    if (!enabled || !line.parentElement) return;
    const bounds = line.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    if (bounds.bottom < viewport.top || bounds.top > viewport.bottom) line.remove();
  }, {passive: true});

  chrome.storage.local.get('pdfReadingRuler').then(values => {
    if (!edited) setEnabled(values.pdfReadingRuler);
  }).catch(console.warn);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.pdfReadingRuler) setEnabled(changes.pdfReadingRuler.newValue);
  });
}
