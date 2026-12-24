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

  async function showPage(number) {
    const {engine} = getState();
    if (!engine) return;
    page = Math.max(1, Math.min(engine.getPageCount(), number));
    const request = ++revision;
    pageLabel.textContent = 'Page ' + page + ' of ' + engine.getPageCount();
    previous.disabled = page === 1;
    next.disabled = page === engine.getPageCount();
    text.textContent = 'Loading text…';
    try {
      const paragraphs = await engine.getReadingParagraphs(page);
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
