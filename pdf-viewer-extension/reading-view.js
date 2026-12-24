// SPDX-License-Identifier: MIT
// Author: JoyRC
// A lightweight text-only view. Untagged PDFs may have an imperfect reading order.
export function initReadingView({getState, goToPage}) {
  const dialog = document.querySelector('#reading-view');
  const text = document.querySelector('#reading-content');
  const pageLabel = document.querySelector('#reading-page');
  const previous = document.querySelector('#reading-previous');
  const next = document.querySelector('#reading-next');
  let page = 1;
  let revision = 0;

  // Text preferences are independent of the visual PDF zoom.
  const size = document.querySelector('#reading-size');
  const spacing = document.querySelector('#reading-spacing');
  const order = document.querySelector('#reading-order');
  const defaults = {readingTextSize: 18, readingLineSpacing: 165, readingOrder: 'document'};
  let edited = false;
  function applyAppearance(values) {
    const clamp = (value, input, fallback) => Number.isFinite(value)
      ? Math.max(Number(input.min), Math.min(Number(input.max), value)) : fallback;
    order.value = values.readingOrder === 'position' ? 'position' : 'document';
    size.value = clamp(values.readingTextSize, size, defaults.readingTextSize);
    spacing.value = clamp(values.readingLineSpacing, spacing, defaults.readingLineSpacing);
    text.style.setProperty('--reading-size', size.value + 'px');
    text.style.setProperty('--reading-spacing', Number(spacing.value) / 100);
    document.querySelector('output[for="reading-size"]').value = size.value + ' px';
    document.querySelector('output[for="reading-spacing"]').value = spacing.value + '%';
  }
  function saveAppearance() {
    edited = true;
    const values = {readingTextSize: Number(size.value), readingLineSpacing: Number(spacing.value), readingOrder: order.value};
    applyAppearance(values);
    chrome.storage.local.set(values).catch(console.warn);
  }
  for (const input of [size, spacing]) {
    input.addEventListener('input', () => {
      edited = true;
      applyAppearance({readingTextSize: Number(size.value), readingLineSpacing: Number(spacing.value)});
    });
    input.addEventListener('change', saveAppearance);
  }
  order.addEventListener('change', () => {
    saveAppearance();
    if (dialog.open) showPage(page);
  });
  document.querySelector('#reading-reset').addEventListener('click', () => {
    applyAppearance(defaults);
    saveAppearance();
    if (dialog.open) showPage(page);
  });
  applyAppearance(defaults);
  chrome.storage.local.get(Object.keys(defaults)).then(values => {
    if (!edited) applyAppearance(values);
  }).catch(console.warn);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.keys(defaults).some(key => changes[key])) return;
    chrome.storage.local.get(Object.keys(defaults)).then(applyAppearance).catch(console.warn);
  });

  async function showPage(number) {
    const {engine} = getState();
    if (!engine) return;
    page = Math.max(1, Math.min(engine.getPageCount(), number));
    const request = ++revision;
    pageLabel.textContent = 'Page ' + page + ' of ' + engine.getPageCount();
    text.setAttribute('aria-label', 'Text of page ' + page);
    previous.disabled = page === 1;
    next.disabled = page === engine.getPageCount();
    text.textContent = 'Loading text…';
    try {
      const paragraphs = await engine.getReadingParagraphs(page, order.value);
      if (request !== revision) return;
      text.replaceChildren();
      if (!paragraphs.length) text.textContent = 'No text layer on this page. Use Recognize page text for a scan.';
      for (const paragraph of paragraphs) {
        const p = document.createElement('p');
        p.textContent = paragraph;
        text.append(p);
      }
      text.scrollTop = 0;
    } catch {
      if (request === revision) text.textContent = 'Could not load page text.';
    }
  }

  document.querySelector('#show-reading-view').addEventListener('click', () => {
    document.querySelector('#viewer-options').hidePopover();
    const state = getState();
    if (!state.engine) return;
    dialog.showModal();
    showPage(state.currentPage);
  });
  previous.addEventListener('click', () => showPage(page - 1));
  next.addEventListener('click', () => showPage(page + 1));
  document.querySelector('#reading-return').addEventListener('click', () => {
    dialog.close();
    goToPage(page);
  });
  dialog.addEventListener('close', () => { revision++; });
}
