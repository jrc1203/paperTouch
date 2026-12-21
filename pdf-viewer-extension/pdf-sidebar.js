// SPDX-License-Identifier: MIT
// Author: JoyRC
export function createSidebar({records, getEngine, getProgressKey, getCurrentPage,
    isPresenting, goToPage, fitPage}) {
  const sidebar = document.querySelector('#sidebar');
  const thumbnailPanel = document.querySelector('#thumbnail-panel');
  const outlinePanel = document.querySelector('#outline-panel');

  const thumbnailCanvases = new Map();

  async function renderThumbnail(button) {
    if (thumbnailCanvases.has(button)) return;
    const canvas = document.createElement('canvas');
    const controller = new AbortController();
    const active = {canvas, controller};
    thumbnailCanvases.set(button, active);
    button.firstElementChild.append(canvas);
    try {
      const result = await getEngine().renderThumbnail(Number(button.dataset.pageNumber),
          canvas, {signal: controller.signal});
      active.task = result.task;
      if (controller.signal.aborted) active.task.cancel();
      await active.task.promise;
    } catch (error) {
      if (!controller.signal.aborted) console.warn('PDF thumbnail failed', error);
      if (thumbnailCanvases.get(button) === active) releaseThumbnail(button);
    }
  }

  function releaseThumbnail(button) {
    const active = thumbnailCanvases.get(button);
    if (!active) return;
    active.controller.abort();
    active.task?.cancel();
    active.canvas.width = 0;
    active.canvas.height = 0;
    active.canvas.remove();
    thumbnailCanvases.delete(button);
  }

  const thumbnailObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) renderThumbnail(entry.target);
      else releaseThumbnail(entry.target);
    }
  }, {root: sidebar, rootMargin: '250px 0px'});

  function setSidebarTab(tab) {
    for (const [name, panel] of [['thumbnails', thumbnailPanel], ['outline', outlinePanel],
      ['marks', document.querySelector('#marks-panel')]]) {
      panel.hidden = tab !== name;
      document.querySelector('#show-' + name).setAttribute('aria-pressed', String(tab === name));
    }
  }

  function pageJump(page, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => goToPage(page));
    return button;
  }

  function renderMarks(marks) {
    const panel = document.querySelector('#mark-list');
    panel.replaceChildren();
    if (!marks.length) {
      panel.textContent = 'Your highlights and pen marks appear here.';
      return;
    }
    const groups = new Set();
    const pages = new Map();
    for (const mark of [...marks].sort((first, second) => first.page - second.page)) {
      const group = mark.group && mark.group + ':' + mark.page;
      if (group && groups.has(group)) continue;
      if (group) groups.add(group);
      if (!pages.has(mark.page)) pages.set(mark.page, []);
      pages.get(mark.page).push(mark.text?.trim().slice(0, 160) ||
        (mark.kind === 'highlight' || mark.freeHighlight ? 'Highlight' : 'Pen mark'));
    }
    for (const [page, marksOnPage] of pages) {
      const entry = document.createElement('div');
      const items = document.createElement('ul');
      for (const label of marksOnPage) {
        const item = document.createElement('li');
        item.textContent = label;
        items.append(item);
      }
      entry.append(pageJump(page, 'Page ' + page), items);
      panel.append(entry);
    }
  }

  const bookmarkPanel = document.querySelector('#bookmark-panel');
  const saveBookmark = document.querySelector('#save-bookmark');

  async function renderBookmarks() {
    if (!getProgressKey()) return;
    const key = 'bookmarks:' + getProgressKey();
    const pages = (await chrome.storage.local.get(key))[key] ?? [];
    const panel = document.querySelector('#bookmark-list');
    panel.replaceChildren();
    if (!pages.length) panel.textContent = 'No bookmarked pages yet.';
    for (const page of pages) {
      const row = document.createElement('div');
      const jump = pageJump(page, 'Page ' + page);
      jump.addEventListener('click', () => bookmarkPanel.hidePopover());
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove bookmark for page ' + page);
      remove.addEventListener('click', () => changeBookmark(page, false));
      row.append(jump, remove);
      panel.append(row);
    }
  }

  let bookmarkWrite = Promise.resolve();
  function changeBookmark(page, save) {
    if (!getProgressKey()) return;
    const key = 'bookmarks:' + getProgressKey();
    bookmarkWrite = bookmarkWrite.then(async () => {
      const pages = new Set((await chrome.storage.local.get(key))[key]);
      if (save) pages.add(page);
      else pages.delete(page);
      await chrome.storage.local.set({[key]: [...pages].sort((a,b) => a - b)});
      await renderBookmarks();
      document.querySelector('#bookmark-status').textContent =
        save ? 'Bookmarked page ' + page : 'Removed bookmark for page ' + page;
    }).catch(reportBookmarkError);
  }

  function reportBookmarkError() {
    document.querySelector('#bookmark-status').textContent = 'Could not access saved bookmarks.';
  }

  saveBookmark.addEventListener('click', () => changeBookmark(getCurrentPage(), true));
  bookmarkPanel.addEventListener('toggle', event => {
    if (event.newState === 'open') renderBookmarks().catch(reportBookmarkError);
  });
  renderMarks([]);

  function addOutline(items, parent) {
    for (const item of items) {
      const entry = document.createElement('div');
      const row = document.createElement('div');
      row.className = 'outline-row';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'outline-item';
      button.textContent = item.title || 'Section';
      button.disabled = !item.pageNumber;
      if (item.pageNumber) button.addEventListener('click', () => goToPage(item.pageNumber));
      if (item.children?.length) {
        const children = document.createElement('div');
        children.className = 'outline-children';
        children.hidden = true;
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'outline-toggle';
        toggle.textContent = 'â€º';
        toggle.setAttribute('aria-label', 'Subsections of ' + button.textContent);
        toggle.setAttribute('aria-expanded', 'false');
        toggle.addEventListener('click', () => {
          children.hidden = !children.hidden;
          toggle.setAttribute('aria-expanded', String(!children.hidden));
          if (!children.hidden && !children.hasChildNodes()) addOutline(item.children, children);
        });
        row.append(toggle);
        entry.append(row, children);
      } else {
        entry.append(row);
      }
      row.append(button);
      parent.append(entry);
    }
  }

  function createThumbnails(pageCount) {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const button = document.createElement('button');
      button.className = 'thumbnail-item';
      button.dataset.pageNumber = String(pageNumber);
      const preview = document.createElement('span');
      preview.className = 'thumbnail-preview';
      button.append(preview, `Page ${pageNumber}`);
      button.addEventListener('click', () => goToPage(pageNumber));
      thumbnailPanel.append(button);
      thumbnailObserver.observe(button);
    }
  }

  const sidebarToggle = document.querySelector('#toggle-sidebar');
  sidebarToggle.setAttribute('aria-controls', 'sidebar');
  sidebarToggle.setAttribute('aria-expanded', 'false');
  sidebarToggle.addEventListener('click', () => {
    const open = sidebar.dataset.open !== 'true';
    sidebar.dataset.open = String(open);
    sidebar.inert = !open;
    sidebarToggle.setAttribute('aria-expanded', String(open));
    // Refit after the panel reaches its final width, including reduced motion.
    sidebar.getBoundingClientRect();
    Promise.allSettled(sidebar.getAnimations().map(animation => animation.finished)).then(() => {
      if (sidebar.dataset.open === String(open) && records.size && !isPresenting()) fitPage(true).catch(console.warn);
    });
  });
  document.querySelector('#show-thumbnails').addEventListener('click', () => setSidebarTab('thumbnails'));
  document.querySelector('#show-outline').addEventListener('click', () => setSidebarTab('outline'));
  document.querySelector('#show-marks').addEventListener('click', () => setSidebarTab('marks'));

  function dispose() {
    thumbnailObserver.disconnect();
    for (const button of thumbnailCanvases.keys()) releaseThumbnail(button);
  }
  return {renderMarks, createThumbnails, showOutline: items => addOutline(items, outlinePanel), dispose};
}
