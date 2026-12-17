// SPDX-License-Identifier: MIT
// Author: JoyRC
import {waitForDownload} from './download-status.js';
import {PdfJsEngine} from './engine.js';
import {initReadingModes, paperGrain, paperWear} from './reading-modes.js';
import {makeDarkCanvas} from './smart-dark.js';
import {createAnnotations} from './annotations.js';
document.querySelector('.workspace').append(
    document.querySelector('#annotation-panel-template').content.cloneNode(true));
import {watchPaperAppearance, progressKey} from './reading-preferences.js';

const list = document.querySelector('#pages');
const status = document.querySelector('#status');
const title = document.querySelector('#title');
const fallbackButton = document.querySelector('#fallback');
const sidebar = document.querySelector('#sidebar');
const thumbnailPanel = document.querySelector('#thumbnail-panel');
const outlinePanel = document.querySelector('#outline-panel');
const findBar = document.querySelector('#find-bar');
const findQuery = document.querySelector('#find-query');
const findCount = document.querySelector('#find-count');
const pageNumberInput = document.querySelector('#page-number');
const pageCountLabel = document.querySelector('#page-count');
const zoomInput = document.querySelector('#zoom-value');
const records = new Map();
const activeRenders = new Map();
const visiblePages = new Set();
const thumbnailCanvases = new Map();
let searchMatches = [];
let searchIndex = -1;
let searchTimer;
let searchController;
let matchesByPage = new Map();
let engine;
let fallbackAvailable = false;
let currentPage = 1;
let zoom = .30;
let manualZoom = zoom;
let rotation = 0;
let originalBytes;
let fileName = 'document.pdf';
let downloadName = fileName;
let fitMode = null;
let documentInfo;
let presentationState;
let currentSheet;
let fitRequest = 0;
let pointerAnchor;
let fileProgressKey;
let progressTimer;
let pendingProgress;
let lastSavedProgress;
let printRunning = false;
const BASE_SCALE = 300 / 72;
let pageTurn;
const smartCache = new Map();
const SMART_CACHE_PIXELS = 8_000_000;
const annotations = createAnnotations(list, document.querySelector('#annotation-tools'),
    status, renderMarks);

initReadingModes(mode => {
  if (mode === 'smart-dark') {
    for (const [page, active] of activeRenders) prepareSmartDark(page, active);
  }
});
if (chrome.storage) watchPaperAppearance();

function scheduleProgressSave() {
  if (!fileProgressKey || document.visibilityState === 'hidden') return;
  const current = list.querySelector(`.page[data-page-number="${currentPage}"]`);
  const offset = current ? (list.getBoundingClientRect().top - current.getBoundingClientRect().top)
    / Math.max(1, current.offsetHeight) : 0;
  const progress = {page: currentPage, offset: presentationState ? 0 : Math.max(0, offset), zoom: presentationState?.zoom ?? zoom, manualZoom,
    fit: presentationState ? presentationState.fit : fitMode, zoomDpi: 300,
    book: bookButton.getAttribute('aria-pressed') === 'true',
    spread: presentationState?.spread ?? list.classList.contains('two-page')};
  pendingProgress = progress;
  clearTimeout(progressTimer);
  progressTimer = setTimeout(saveProgress, 300);
}

function saveProgress() {
  clearTimeout(progressTimer);
  if (!fileProgressKey || !pendingProgress) return;
  const progress = pendingProgress;
  pendingProgress = undefined;
  const serialized = JSON.stringify(progress);
  if (lastSavedProgress === serialized) return;
  lastSavedProgress = serialized;
  chrome.storage.local.set({[fileProgressKey]: progress}).catch(error => {
    if (lastSavedProgress === serialized) lastSavedProgress = undefined;
    console.warn('Could not save PDF progress', error);
  });
}

fallbackButton.addEventListener('click', () => fallbackToChrome());

function showFailure(message) {
  document.querySelector('#pdf-loading').hidden = true;
  status.textContent = message;
  fallbackButton.hidden = !fallbackAvailable;
}

async function fallbackToChrome() {
  if (fallbackAvailable) {
    await chrome.mimeHandler.abortAndFallbackToNativeHandler();
  }
}

function renderPage(pageElement) {
  const existing = activeRenders.get(pageElement);
  if (existing) return existing.ready;
  const {pageNumber} = records.get(pageElement);
  pageElement.style.setProperty('--paper-grain', paperGrain(pageNumber));
  const wear = paperWear(pageNumber);
  const wearLayer = document.createElement('div');
  wearLayer.className = 'paper-wear';
  wearLayer.setAttribute('aria-hidden', 'true');
  wearLayer.style.setProperty('--paper-marks-image', wear.marks);
  wearLayer.style.setProperty('--paper-nick-image', wear.nick);
  for (const effect of ['burn', 'fold']) {
    if (wear[effect] === 'none') continue;
    const detail = document.createElement('span');
    detail.className = `paper-detail paper-${effect}`;
    detail.style.backgroundImage = wear[effect];
    wearLayer.append(detail);
  }
  pageElement.append(wearLayer);
  const canvas = document.createElement('canvas');
  const textContainer = document.createElement('div');
  textContainer.className = 'textLayer';
  const linkContainer = document.createElement('div');
  linkContainer.className = 'linkLayer';
  const highlights = document.createElement('div');
  highlights.className = 'matchLayer';
  highlights.setAttribute('aria-hidden', 'true');
  pageElement.prepend(canvas);
  pageElement.append(highlights, textContainer, linkContainer);
  const annotationLayer = annotations.attach(pageElement, pageNumber, rotation);
  const active = {canvas, textContainer, linkContainer, highlights, wearLayer, annotationLayer,
    controller: new AbortController()};
  activeRenders.set(pageElement, active);
  active.ready = paintPage(pageElement, pageNumber, active);
  return active.ready;
}

async function paintPage(pageElement, pageNumber, active) {
  const {signal} = active.controller;
  const options = {scale: BASE_SCALE * zoom, rotation, signal};
  try {
    const rendered = await engine.renderPage(pageNumber, active.canvas, options);
    active.renderTask = rendered.task;
    if (signal.aborted) rendered.task.cancel();
    const painted = rendered.task.promise;
    if (signal.aborted) {
      await painted;
      return;
    }
    records.get(pageElement).dimensions = {
      width: rendered.baseWidth,
      height: rendered.baseHeight,
    };
    pageElement.style.width = `${rendered.width}px`;
    pageElement.style.height = `${rendered.height}px`;
    const textReady = engine.renderTextLayer(pageNumber, active.textContainer, options)
        .then(async ({layer, ready}) => {
          active.textLayer = layer;
          if (signal.aborted) layer.cancel();
          await ready;
          if (!signal.aborted) {
            active.textDivs = layer.textDivs;
            applyHighlights(pageElement);
          }
        }).catch(error => reportLayerError(signal, 'text', error));
    const linksReady = engine.getPageLinks(pageNumber, options).then(links => {
      if (!signal.aborted) drawLinks(active.linkContainer, links);
    }).catch(error => reportLayerError(signal, 'links', error));
    await painted;
    if (!signal.aborted) document.querySelector('#pdf-loading').hidden = true;
    if (!signal.aborted) {
      active.painted = {options, rendered};
      if (document.documentElement.dataset.readingMode === 'smart-dark') {
        prepareSmartDark(pageElement, active);
      }
    }
    await Promise.all([textReady, linksReady]);
  } catch (error) {
    if (signal.aborted || error.name === 'RenderingCancelledException') return;
    releasePage(pageElement);
    showFailure('Could not render page ' + pageNumber + '. Revisit the page to retry.');
    console.error('PDF page render failed', error);
  }
}

async function prepareSmartDark(page, active) {
  if (!active.painted || active.smartStarted) return;
  active.smartStarted = true;
  const {options, rendered} = active.painted;
  const {pageNumber} = records.get(page);
  const key = [pageNumber, options.scale, options.rotation, rendered.pixelRatio].join(':');
  try {
    let darkCanvas = smartCache.get(key);
    if (!smartCache.has(key)) {
      const regions = await engine.getImageRegions(pageNumber, options, rendered, active.canvas);
      if (options.signal.aborted) return;
      darkCanvas = regions ? makeDarkCanvas(active.canvas, regions) : null;
    }
    smartCache.delete(key);
    smartCache.set(key, darkCanvas);
    let pixels = 0;
    for (const canvas of smartCache.values()) pixels += canvas ? canvas.width * canvas.height : 0;
    while (pixels > SMART_CACHE_PIXELS || smartCache.size > 48) {
      const oldest = smartCache.keys().next().value;
      const canvas = smartCache.get(oldest);
      if (canvas) pixels -= canvas.width * canvas.height;
      smartCache.delete(oldest);
    }
    if (!darkCanvas) return;
    darkCanvas.className = 'smart-dark-canvas';
    active.darkCanvas = darkCanvas;
    active.canvas.classList.add('has-smart-dark');
    active.canvas.after(darkCanvas);
  } catch (error) {
    console.warn('Using gentle dim for PDF page', pageNumber, error);
  }
}

function reportLayerError(signal, layer, error) {
  if (!signal.aborted) console.warn('Could not load PDF ' + layer, error);
}

function releasePage(pageElement) {
  const active = activeRenders.get(pageElement);
  if (!active) return;
  active.controller.abort();
  active.renderTask?.cancel();
  active.textLayer?.cancel();
  active.canvas.width = 0;
  active.canvas.height = 0;
  active.canvas.remove();
  active.darkCanvas?.remove();
  active.textContainer.remove();
  active.linkContainer.remove();
  active.highlights.remove();
  active.wearLayer.remove();
  active.annotationLayer.remove();
  pageElement.style.removeProperty('--paper-grain');
  activeRenders.delete(pageElement);
}

function drawLinks(container, links) {
  for (const link of links) {
    const anchor = document.createElement('a');
    anchor.className = 'pdf-link';
    anchor.style.cssText = `left:${link.rect.left}px;top:${link.rect.top}px;width:${link.rect.width}px;height:${link.rect.height}px`;
    if (Number.isInteger(link.pageNumber) && link.pageNumber > 0) {
      anchor.href = `#page=${link.pageNumber}`;
      anchor.setAttribute('aria-label', `Go to page ${link.pageNumber}`);
      anchor.addEventListener('click', event => {
        event.preventDefault();
        goToPage(link.pageNumber);
      });
    } else if (link.url) {
      try {
        const url = new URL(link.url);
        if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) continue;
        anchor.href = url.href;
        anchor.setAttribute('aria-label', url.href);
        anchor.title = url.href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.referrerPolicy = 'no-referrer';
      } catch { continue; }
    } else continue;
    container.append(anchor);
  }
}

function applyHighlights(page) {
  const active = activeRenders.get(page);
  if (!active?.textDivs) return;
  const bounds = page.getBoundingClientRect();
  const boxes = document.createDocumentFragment();
  for (const match of matchesByPage.get(records.get(page).pageNumber) || []) {
    for (const segment of match.segments) {
      const node = active.textDivs[segment.index]?.firstChild;
      if (!node || segment.end > node.length) continue;
      const range = document.createRange();
      range.setStart(node, segment.start);
      range.setEnd(node, segment.end);
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        const box = document.createElement('span');
        box.className = 'search-hit';
        if (match === searchMatches[searchIndex]) box.classList.add('current');
        box.style.left = (rect.left - bounds.left) + 'px';
        box.style.top = (rect.top - bounds.top) + 'px';
        box.style.width = rect.width + 'px';
        box.style.height = rect.height + 'px';
        boxes.append(box);
      }
    }
  }
  active.highlights.replaceChildren(boxes);
}

async function navigateMatch(index) {
  if (!searchMatches.length) return;
  searchIndex = (index + searchMatches.length) % searchMatches.length;
  const match = searchMatches[searchIndex];
  const page = goToPage(match.pageNumber);
  findCount.textContent = `${searchIndex + 1} / ${searchMatches.length}`;
  for (const page of activeRenders.keys()) applyHighlights(page);
  const active = activeRenders.get(page);
  await active?.ready;
  if (findBar.hidden || searchMatches[searchIndex] !== match ||
      activeRenders.get(page) !== active) return;
  active?.highlights.querySelector('.current')?.scrollIntoView({block: 'center', inline: 'nearest'});
}

async function runSearch(signal) {
  const query = findQuery.value.trim();
  if (!query || !records.size) return;
  findCount.textContent = 'Searchingâ€¦';
  const results = await engine.search(query, {signal});
  if (signal.aborted) return;
  searchMatches = results;
  for (const match of results) {
    if (!matchesByPage.has(match.pageNumber)) matchesByPage.set(match.pageNumber, []);
    matchesByPage.get(match.pageNumber).push(match);
  }
  searchIndex = searchMatches.length ? 0 : -1;
  findCount.textContent = searchMatches.length ? `1 / ${searchMatches.length}` : '0 / 0';
  for (const page of activeRenders.keys()) applyHighlights(page);
  if (searchIndex >= 0) await navigateMatch(0);
}

function resetSearch() {
  clearTimeout(searchTimer);
  searchController?.abort();
  searchMatches = [];
  matchesByPage.clear();
  searchIndex = -1;
  findCount.textContent = '0 / 0';
  for (const page of activeRenders.keys()) applyHighlights(page);
}

async function renderThumbnail(button) {
  if (thumbnailCanvases.has(button)) return;
  const canvas = document.createElement('canvas');
  const controller = new AbortController();
  const active = {canvas, controller};
  thumbnailCanvases.set(button, active);
  button.firstElementChild.append(canvas);
  try {
    const result = await engine.renderThumbnail(Number(button.dataset.pageNumber),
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
  if (!fileProgressKey) return;
  const key = 'bookmarks:' + fileProgressKey;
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
  if (!fileProgressKey) return;
  const key = 'bookmarks:' + fileProgressKey;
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

saveBookmark.addEventListener('click', () => changeBookmark(currentPage, true));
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
    if (sidebar.dataset.open === String(open) && records.size && !presentationState) fitPage(true).catch(console.warn);
  });
});
document.querySelector('#show-thumbnails').addEventListener('click', () => setSidebarTab('thumbnails'));
document.querySelector('#show-outline').addEventListener('click', () => setSidebarTab('outline'));
document.querySelector('#show-marks').addEventListener('click', () => setSidebarTab('marks'));
const findButton = document.querySelector('#show-find');
const toolbar = document.querySelector('.toolbar');
const annotationTray = document.querySelector('#annotation-tools');
const annotationButton = document.querySelector('#annotation-toggle');
annotationTray.addEventListener('click', event => {
  if (event.target.closest('[data-tool]') && laserOn()) setLaser(false);
});

annotationButton.addEventListener('click', () => {
  annotationTray.hidden = !annotationTray.hidden;
  document.querySelector('#annotation-history').hidden = annotationTray.hidden;
  annotationButton.setAttribute('aria-expanded', String(!annotationTray.hidden));
  if (annotationTray.hidden) annotations.clearTool();
  else {
    setLaser(false);
    annotations.selectPen();
  }
});

const propertiesDialog = document.querySelector('#document-properties');
document.querySelector('#show-document-properties').addEventListener('click', async () => {
  if (!documentInfo || propertiesDialog.open) return;
  document.querySelector('#viewer-options').hidePopover();
  const info = documentInfo;
  const [pageSize, signatures] = await Promise.all([
    engine.getPageSize(currentPage, 1, rotation).catch(() => null),
    engine.getSignatureSummary().catch(() => null),
  ]);
  const size = originalBytes.byteLength;
  const formattedSize = size >= 1e6 ? `${(size / 1e6).toFixed(1)} MB` : `${(size / 1e3).toFixed(1)} KB`;
  const dimensions = pageSize ? `${(pageSize.width / 72).toFixed(2)} Ã— ${(pageSize.height / 72).toFixed(2)} in` +
      (pageSize.width >= pageSize.height ? ' (landscape)' : ' (portrait)') : null;
  const groups = [
    [['File name', fileName], ['File size', formattedSize]],
    [['Title', info.Title], ['Author', info.Author], ['Subject', info.Subject], ['Keywords', info.Keywords],
      ['Created', info.created?.toLocaleString()], ['Modified', info.modified?.toLocaleString()],
      ['Application', info.Creator]],
    [['PDF producer', info.Producer], ['PDF version', info.PDFFormatVersion],
      ['Page count', info.pageCount], ['Page size', dimensions],
      ['Fast web view', yesNo(info.IsLinearized)], ['Interactive forms', yesNo(info.IsAcroFormPresent)],
      ['XFA forms', yesNo(info.IsXFAPresent)], ['PDF/A claim', info.claimedPdfA ?
        info.claimedPdfA + ' (declared, not validated)' : 'None declared']],
    [['Digital signatures', signatures === null ? 'Unavailable' : signatures.length || 'None detected'],
      ['Integrity', 'Signature authenticity and tampering are not verified. Metadata dates are editable.']],
    ...(signatures ?? []).map((signature, index) => [
      [`Signature ${index + 1}`, signature.signerName || signature.fieldName],
      ['Signing date', signature.signed?.toLocaleString()], ['Signature format', signature.subFilter],
      ['Signed range', signature.coversWholeDocument ? 'Covers this file' : 'Does not cover this entire file'],
      ['Later PDF revisions', String(signature.modificationsAfterSignature ?? 'Unknown')],
    ]),
  ];
  const details = propertiesDialog.querySelector('dl');
  details.replaceChildren();
  const raw = propertiesDialog.querySelector('#raw-metadata');
  raw.open = false;
  raw.querySelector('pre').textContent = info.rawMetadata || 'No XMP metadata is embedded in this PDF.';
  for (const fields of groups) {
    const group = document.createElement('div');
    for (const [label, value] of fields) {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value || 'â€”';
      group.append(term, description);
    }
    details.append(group);
  }
  if (!propertiesDialog.open) propertiesDialog.showModal();
});

function yesNo(value) {
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : null;
}

function placeFind() {
  if (findBar.hidden) return;
  const anchor = findButton.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - findBar.offsetWidth - 8,
      (anchor.left + anchor.right - findBar.offsetWidth) / 2));
  findBar.style.left = `${left}px`;
  findBar.style.top = `${Math.max(anchor.bottom + 7, 8)}px`;
}

function setFindOpen(open, returnFocus = false) {
  if (open) setPresentationToolbarHidden(false);
  findBar.hidden = !open;
  findButton.setAttribute('aria-expanded', String(open));
  if (open) {
    placeFind();
    findQuery.focus();
    if (findQuery.value.trim()) scheduleSearch();
  } else {
    resetSearch();
    if (returnFocus) findButton.focus();
  }
}

findButton.addEventListener('click', () => setFindOpen(findBar.hidden));
document.querySelector('#close-find').addEventListener('click', () => setFindOpen(false, true));
function placeToolbarPanels() {
  placeFind();
  const bottom = toolbar.offsetHeight + 14;
  document.body.style.setProperty('--floating-toolbar-bottom', `${bottom}px`);
}

new ResizeObserver(placeToolbarPanels).observe(toolbar);
toolbar.addEventListener('transitionend', placeToolbarPanels);
window.addEventListener('resize', placeToolbarPanels);
document.querySelector('#find-next').addEventListener('click', () => navigateMatch(searchIndex + 1));
document.querySelector('#find-previous').addEventListener('click', () => navigateMatch(searchIndex - 1));
function scheduleSearch() {
  resetSearch();
  searchController = new AbortController();
  const {signal} = searchController;
  searchTimer = setTimeout(() => runSearch(signal).catch(error => {
    if (!signal.aborted) {
      findCount.textContent = 'Search failed';
      console.warn('PDF search failed', error);
    }
  }), 200);
}
findQuery.addEventListener('input', scheduleSearch);
findQuery.addEventListener('keydown', event => {
  if (event.key === 'Enter') navigateMatch(searchIndex + (event.shiftKey ? -1 : 1));
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    setFindOpen(false, true);
  }
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    setFindOpen(true);
    findQuery.select();
  }
});

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      renderPage(entry.target);
    } else {
      releasePage(entry.target);
    }
  }
}, {root: list, rootMargin: '1200px 0px'});

const pageTracker = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) visiblePages.add(entry.target);
    else visiblePages.delete(entry.target);
  }
  updatePageNumber();
}, {root: list, threshold: 0});

function createPagePlaceholders(pageCount, initialSize) {
  const fragment = document.createDocumentFragment();
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = document.createElement('section');
    page.className = 'page';
    const placeholderWidth = Math.round(initialSize.width * BASE_SCALE * zoom);
    const placeholderHeight = Math.round(initialSize.height * BASE_SCALE * zoom);
    page.style.width = `${placeholderWidth}px`;
    page.style.height = `${placeholderHeight}px`;
    page.dataset.pageNumber = String(pageNumber);
    page.setAttribute('aria-label', `Page ${pageNumber}`);
    const label = document.createElement('span');
    label.className = 'page-number';
    label.textContent = String(pageNumber);
    page.append(label);
    records.set(page, {pageNumber, label, dimensions: initialSize});
    fragment.append(page);
  }
  list.append(fragment);
  for (const page of records.keys()) {
    observer.observe(page);
    pageTracker.observe(page);
  }
}

function updatePageNumber() {
  if (list.classList.contains('page-by-page')) return;
  const viewport = list.getBoundingClientRect();
  const center = viewport.top + viewport.height / 2;
  let closest = currentPage;
  let distance = Infinity;
  for (const page of visiblePages) {
    const rect = page.getBoundingClientRect();
    const nextDistance = Math.abs((rect.top + rect.bottom) / 2 - center);
    if (nextDistance < distance) {
      distance = nextDistance;
      closest = Number(page.dataset.pageNumber);
    }
  }
  if (currentPage !== closest) {
    currentPage = closest;
    scheduleProgressSave();
  }
  pageNumberInput.value = String(currentPage);
}

function goToPage(pageNumber) {
  const bounded = Math.max(1, Math.min(records.size, Math.round(pageNumber)));
  const page = list.querySelector(`[data-page-number="${bounded}"]`);
  if (!page) return;
  const previousSpread = Math.floor((currentPage - 1) / 2);
  currentPage = bounded;
  scheduleProgressSave();
  pageNumberInput.value = String(bounded);
  if (list.classList.contains('page-by-page')) {
    currentSheet?.classList.remove('current-sheet');
    currentSheet = page.closest('.page-spread') || page;
    currentSheet.classList.add('current-sheet');
    list.scrollTo(0, 0);
    if (presentationState && list.classList.contains('two-page')) {
      const spread = Math.floor((bounded - 1) / 2);
      updatePresentationToolbar(Math.sign(spread - previousSpread) * list.clientHeight);
    }
  } else {
    page.scrollIntoView({behavior: 'instant', block: 'start', inline: 'nearest'});
  }
  renderPage(page);
  return page;
}

function refreshPageRenders() {
  for (const page of records.keys()) {
    const wasRendered = activeRenders.has(page);
    if (wasRendered) releasePage(page);
    const record = records.get(page);
    const dimensions = record.dimensions;
    if (dimensions) {
      const pageViewport = dimensionsForView(dimensions);
      page.style.width = `${pageViewport.width}px`;
      page.style.height = `${pageViewport.height}px`;
    }
    if (wasRendered) {
      observer.unobserve(page);
      observer.observe(page);
    }
  }
}

function dimensionsForView(dimensions) {
  const rotated = rotation % 180 !== 0;
  const width = rotated ? dimensions.height : dimensions.width;
  const height = rotated ? dimensions.width : dimensions.height;
  return {width: width * BASE_SCALE * zoom, height: height * BASE_SCALE * zoom};
}

function setZoom(value, minimum = 5, fit = null, page = currentPage, anchor = null) {
  if (!fit && !anchor && records.size) {
    const element = list.querySelector(`[data-page-number="${page}"]`);
    if (element) {
      const bounds = element.getBoundingClientRect();
      const viewport = list.getBoundingClientRect();
      const clamp = (value, start, end) => Math.min(end, Math.max(start, value));
      const clientX = clamp(viewport.left + viewport.width / 2, bounds.left, bounds.right);
      const clientY = clamp(viewport.top + viewport.height / 2, bounds.top, bounds.bottom);
      if (bounds.width && bounds.height) anchor = {page:element, clientX, clientY,
        x:(clientX - bounds.left) / bounds.width, y:(clientY - bounds.top) / bounds.height};
    }
  }
  fitRequest++;
  zoom = Math.max(minimum / 100, Math.min(5, Number(value) / 100));
  zoomInput.value = String(Math.round(zoom * 100));
  fitMode = fit;
  if (!fit) manualZoom = zoom;
  const label = fit === 'width' ? 'Fit Width. Click to fit page' :
      fit === 'page' ? 'Fit Page. Click for manual zoom' : 'Manual zoom. Click to fit width';
  fitCycle.dataset.fit = fit || 'normal';
  fitCycle.title = label;
  fitCycle.setAttribute('aria-label', label);
  list.classList.toggle('fit-single', fit === 'page');
  list.classList.toggle('fit-width', fit === 'width');
  refreshPageRenders();
  if (!records.size) return;
  goToPage(page);
  if (anchor) {
    const bounds = anchor.page.getBoundingClientRect();
    list.scrollBy({
      left: bounds.left + bounds.width * anchor.x - anchor.clientX,
      top: bounds.top + bounds.height * anchor.y - anchor.clientY,
      behavior: 'instant',
    });
  }
}

list.addEventListener('pointermove', event => {
  const page = event.target.closest('.page');
  if (!page) return;
  const bounds = page.getBoundingClientRect();
  pointerAnchor = {page, clientX: event.clientX, clientY: event.clientY,
    x: (event.clientX - bounds.left) / bounds.width,
    y: (event.clientY - bounds.top) / bounds.height};
});

async function fitPage(widthOnly, usePointer = false, auto = false) {
  if (!records.size) return;
  const request = ++fitRequest;
  const anchor = widthOnly && usePointer && visiblePages.has(pointerAnchor?.page)
    ? pointerAnchor : null;
  const target = anchor ? records.get(anchor.page).pageNumber : currentPage;
  const spread = list.classList.contains('two-page');
  const first = spread ? target - (target - 1) % 2 : target;
  const pages = [first];
  if (spread && first < records.size) pages.push(first + 1);
  const sizes = await Promise.all(pages.map(page => engine.getPageSize(page, 1, rotation)));
  if (request !== fitRequest) return;
  const sideways = rotation % 180 !== 0;
  for (const [index, number] of pages.entries()) {
    const page = list.querySelector(`[data-page-number="${number}"]`);
    const {width, height} = sizes[index];
    records.get(page).dimensions = sideways ? {width: height, height: width} : {width, height};
  }
  const style = getComputedStyle(list);
  const gutter = pages.length === 2 ? parseFloat(style.columnGap) : 0;
  const width = sizes.reduce((sum, size) => sum + size.width, 0);
  const widthZoom = (list.clientWidth - 4 - gutter) / (width * BASE_SCALE);
  const height = Math.max(...sizes.map(size => size.height));
  const toolbarInset = document.body.classList.contains('presentation') &&
      !document.body.classList.contains('presentation-toolbar-hidden') ? toolbar.offsetHeight + 14 : 0;
  const heightZoom = (list.clientHeight - toolbarInset - 8) / (height * BASE_SCALE);
  if (auto) widthOnly = widthZoom <= heightZoom;
  setZoom(Math.min(widthZoom, widthOnly ? Infinity : heightZoom) * 100,
      1, widthOnly ? 'width' : 'page', target, anchor);
}

let wheelZoom = 0;
let wheelFrame = 0;
let pageWheelTime = -Infinity;
document.addEventListener('wheel', event => {
  if (!event.ctrlKey && !event.metaKey) {
    if (list.classList.contains('page-by-page') &&
        list.contains(event.target) && event.deltaY) {
      event.preventDefault();
      const now = performance.now();
      const gap = now - pageWheelTime;
      pageWheelTime = now;
      const direction = Math.sign(event.deltaY);
      const bottom = list.scrollHeight - list.clientHeight;
      if (direction > 0 ? list.scrollTop < bottom - 1 : list.scrollTop > 1) {
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1;
        list.scrollTop += event.deltaY * unit;
      } else if (gap > 160) {
        const previous = currentPage;
        turnBookPage(direction, false);
        if (direction < 0 && previous !== currentPage) list.scrollTop = list.scrollHeight;
      }
    }
    return;
  }
  event.preventDefault();
  if (!records.size) return;
  wheelZoom += event.deltaMode === 0 ? event.deltaY : event.deltaY * 16;
  if (wheelFrame) return;
  wheelFrame = requestAnimationFrame(() => {
    setZoom(zoom * 100 * Math.exp(-wheelZoom * 0.002));
    wheelZoom = 0;
    wheelFrame = 0;
  });
}, {passive: false});

function rotateBy(amount) {
  if (!records.size) return;
  rotation = (rotation + amount + 360) % 360;
  fitPage(false, false, true).catch(console.warn);
}

function commitPageNumber() {
  goToPage(Number(pageNumberInput.value) || 1);
}

pageNumberInput.addEventListener('change', commitPageNumber);
pageNumberInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') commitPageNumber();
});
zoomInput.addEventListener('change', () => setZoom(Number(zoomInput.value) || 100));
zoomInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') setZoom(Number(zoomInput.value) || 100);
});
document.querySelector('#zoom-in').addEventListener('click', () => setZoom(zoom * 110));
document.querySelector('#zoom-out').addEventListener('click', () => setZoom(zoom * 100 / 1.1));
const fitCycle = document.querySelector('#fit-cycle');
fitCycle.addEventListener('click', () => {
  if (fitMode === 'page') setZoom(manualZoom * 100);
  else fitPage(!fitMode, !fitMode).catch(console.warn);
});
document.querySelector('#rotate-right').addEventListener('click', event =>
  rotateBy(event.shiftKey ? -90 : 90));
const twoPageButton = document.querySelector('#two-page');
const bookButton = document.querySelector('#book-mode');
bookButton.addEventListener('click', () => {
  bookButton.setAttribute('aria-pressed',
      String(bookButton.getAttribute('aria-pressed') !== 'true'));
  syncPaging();
  if (list.classList.contains('page-by-page')) fitPage(false).catch(console.warn);
  scheduleProgressSave();
});

const continuousButton = document.querySelector('#presentation-continuous');
const presentationSpread = document.querySelector('#presentation-spread');
continuousButton.addEventListener('click', () => {
  continuousButton.setAttribute('aria-pressed',
      String(continuousButton.getAttribute('aria-pressed') !== 'true'));
  setPresentationToolbarHidden(false);
  syncPaging();
  fitPage(list.classList.contains('two-page') && !list.classList.contains('page-by-page')).catch(console.warn);
});

function syncPaging() {
  const paged = presentationState ? continuousButton.getAttribute('aria-pressed') !== 'true'
    : !list.classList.contains('two-page') && bookButton.getAttribute('aria-pressed') === 'true';
  list.classList.toggle('page-by-page', paged);
  list.classList.toggle('presentation-continuous', Boolean(presentationState) && !paged);
  if (!paged) currentSheet?.classList.remove('current-sheet');
  if (records.size) goToPage(currentPage);
}

function turnBookPage(direction, animate = true) {
  if (!records.size) return;
  const spread = list.classList.contains('two-page');
  const first = spread ? currentPage - (currentPage - 1) % 2 : currentPage;
  const next = first + direction * (spread ? 2 : 1);
  if (next < 1 || next > records.size) return;
  const previous = list.querySelector(`[data-page-number="${currentPage}"]`);
  const source = Array.from(previous?.querySelectorAll('canvas') ?? []).find(canvas =>
    canvas.width && canvas.height && getComputedStyle(canvas).display !== 'none');
  if (spread || !animate || !source || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    goToPage(next);
    return;
  }
  pageTurn?.cancel();
  const bounds = previous.getBoundingClientRect();
  const viewport = list.getBoundingClientRect();
  const leaf = document.createElement('canvas');
  leaf.className = 'book-turn-leaf';
  leaf.width = Math.min(source.width, 1400);
  leaf.height = Math.max(1, Math.round(source.height * leaf.width / Math.max(1, source.width)));
  leaf.getContext('2d').drawImage(source, 0, 0, leaf.width, leaf.height);
  const clipTop = Math.max(bounds.top, viewport.top);
  const clipLeft = Math.max(bounds.left, viewport.left);
  const clipRight = Math.min(bounds.right, viewport.right);
  const clipBottom = Math.min(bounds.bottom, viewport.bottom);
  Object.assign(leaf.style, {left: `${bounds.left}px`, top: `${bounds.top}px`,
    width: `${bounds.width}px`, height: `${bounds.height}px`,
    transformOrigin: direction > 0 ? 'left center' : 'right center'});
  const mask = document.createElement('div');
  mask.className = 'book-turn-mask';
  mask.style.clipPath = `inset(${clipTop}px ${Math.max(0, innerWidth - clipRight)}px ${Math.max(0, innerHeight - clipBottom)}px ${clipLeft}px)`;
  mask.append(leaf);
  document.body.append(mask);
  goToPage(next);
  const fold = direction > 0 ? 'polygon(0 0, 86% 5%, 100% 100%, 0 100%)' :
    'polygon(14% 5%, 100% 0, 100% 100%, 0 100%)';
  pageTurn = leaf.animate([
    {transform: 'perspective(1500px)', clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)'},
    {transform: `perspective(1500px) rotateY(${-direction * 18}deg) skewY(${direction * 1.5}deg)`,
      clipPath: fold, filter: 'brightness(.9)', offset: .22},
    {transform: `perspective(1500px) rotateY(${-direction * 90}deg)`, filter: 'brightness(.65)', opacity: 0},
  ], {duration: 530, easing: 'ease-in-out'});
  pageTurn.finished.catch(() => {}).then(() => mask.remove());
}

function toggleSpread() {
  const enabled = !list.classList.contains('two-page');
  setSpread(enabled);
  if (presentationState || enabled || fitMode) {
    const widthOnly = presentationState ? enabled && !list.classList.contains('page-by-page')
      : enabled || fitMode === 'width';
    fitPage(widthOnly).catch(console.warn);
  }
}
twoPageButton.addEventListener('click', toggleSpread);
presentationSpread.addEventListener('click', toggleSpread);

function setSpread(enabled) {
  twoPageButton.setAttribute('aria-pressed', String(enabled));
  presentationSpread.setAttribute('aria-pressed', String(enabled));
  bookButton.hidden = enabled || Boolean(presentationState);
  if (enabled) pageTurn?.cancel();
  list.classList.toggle('two-page', enabled);
  const selectedPage = currentPage;
  const layout = document.createDocumentFragment();
  let row;
  for (const [page, {pageNumber}] of records) {
    if (enabled && pageNumber % 2 === 1) {
      row = document.createElement('div');
      row.className = 'page-spread';
      layout.append(row);
    }
    (enabled ? row : layout).append(page);
  }
  list.replaceChildren(layout);
  syncPaging();
  refreshPageRenders();
  if (records.size) goToPage(selectedPage);
}
document.querySelector('#presentation').addEventListener('click', enterPresentation);
const printButton = document.querySelector('#print');
const printRange = document.querySelector('#print-range');
const printFirst = document.querySelector('#print-first');
const printLast = document.querySelector('#print-last');
let lastPrintRange;
printButton.addEventListener('click', showPrintRange);
printRange.addEventListener('submit', event => {
  if (event.submitter?.value === 'cancel') return;
  event.preventDefault();
  if (printFirst.valueAsNumber > printLast.valueAsNumber) {
    printLast.setCustomValidity('The last page must be at or after the first page.');
    printLast.reportValidity();
    return;
  }
  printRange.close();
  lastPrintRange = [printFirst.valueAsNumber, printLast.valueAsNumber];
  printDocument(...lastPrintRange);
});
document.querySelector('#print-all').addEventListener('click', () => {
  printRange.close();
  lastPrintRange = [1, records.size];
  printDocument(...lastPrintRange);
});
printRange.addEventListener('input', () => printLast.setCustomValidity(''));

function showPrintRange() {
  if (!records.size || printRunning || printRange.open) return;
  printFirst.max = printLast.max = String(records.size);
  printFirst.value = String(lastPrintRange?.[0] ?? 1);
  printLast.value = String(lastPrintRange?.[1] ?? records.size);
  printLast.setCustomValidity('');
  printRange.showModal();
}
document.querySelector('#download').addEventListener('click', () => downloadDocument(originalBytes, downloadName, true));
const saveAnnotated = document.querySelector('#save-annotated-pdf');
const annotationSave = document.querySelector('#annotation-save');
document.querySelector('#dismiss-annotation-save').addEventListener('click', () => {
  annotationSave.hidden = true;
});
document.querySelector('#annotation-export').addEventListener('click', () => {
  saveAnnotated.click();
});
saveAnnotated.addEventListener('click', async () => {
  if (!engine || !originalBytes || saveAnnotated.disabled) return;
  saveAnnotated.disabled = true;
  const marks = annotations.getMarks();
  try {
    const bytes = marks.length ? await engine.saveAnnotations(marks) : originalBytes;
    const name = downloadName.replace(/\.pdf$/i, '') + ' (annotated).pdf';
    if (await downloadDocument(bytes, name, true)) annotations.acknowledgeExport(marks);
  } catch (error) {
    status.textContent = 'Could not save annotations to PDF';
    console.error(error);
  } finally {
    saveAnnotated.disabled = false;
  }
});

async function downloadDocument(data = originalBytes, name = fileName, saveAs = false) {
  if (!data) return false;
  const objectUrl = URL.createObjectURL(new Blob([data], {type: 'application/pdf'}));
  const safeName = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '') || 'document.pdf';
  // Reassert the source filename during Chrome's filename determination for blob downloads.
  function nameBlob(item, suggest) {
    if (item.url === objectUrl || item.finalUrl === objectUrl) {
      suggest({filename: safeName, conflictAction: 'uniquify'});
    }
  }
  const filenameEvent = chrome.downloads.onDeterminingFilename;
  filenameEvent?.addListener(nameBlob);
  try {
    const options = {filename: safeName, conflictAction: 'uniquify', saveAs};
    try {
      const id = await chrome.downloads.download({url: objectUrl, ...options});
      status.textContent = 'Download started';
      if (saveAs && !await waitForDownload(id)) {
        status.textContent = 'Download did not complete';
        return false;
      }
      if (saveAs) status.textContent = 'PDF saved';
      return true;
    } catch (error) {
      // Some browser contexts cannot hand an object URL to the download manager.
      if (saveAs || data.byteLength > 32 * 1024 * 1024) throw error;
    }
    const bytes = new Uint8Array(data);
    const encoded = [];
    const chunkSize = 48 * 1024; // A multiple of 3 keeps base64 chunks joinable.
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, bytes.length);
      let binary = '';
      for (let start = offset; start < end; start += 32 * 1024) {
        binary += String.fromCharCode(...bytes.subarray(start, Math.min(start + 32 * 1024, end)));
      }
      encoded.push(btoa(binary));
    }
    const url = 'data:application/pdf;base64,' + encoded.join('');
    await chrome.downloads.download({url, ...options});
    status.textContent = 'Download started';
    return true;
  } catch (error) {
    status.textContent = 'Download failed';
    console.error('PDF download failed', error);
    return false;
  } finally {
    filenameEvent?.removeListener(nameBlob);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}

async function printDocument(first, last) {
  if (!records.size || printRunning) return;
  printRunning = true;
  printButton.disabled = true;
  const printRotation = rotation;
  const output = document.createElement('div');
  output.className = 'print-output';
  document.body.append(output);
  const pageCount = last - first + 1;

  const imageUrls = [];
  let annotatedEngine;
  const canvas = document.createElement('canvas');

  function cleanup() {
    window.removeEventListener('afterprint', cleanup);
    for (const url of imageUrls) URL.revokeObjectURL(url);
    output.remove();
    document.body.classList.remove('print-ready');
    printRunning = false;
    printButton.disabled = false;
    status.textContent = '';
  }

  try {
    status.textContent = 'Preparing printâ€¦';
    const marks = annotations.getMarks().filter(mark => mark.page >= first && mark.page <= last);
    let printEngine = engine;
    if (marks.length) {
      const bytes = await engine.saveAnnotations(marks);
      annotatedEngine = new PdfJsEngine();
      await annotatedEngine.load(bytes, {url:engine.sourceUrl});
      printEngine = annotatedEngine;
    }
    let totalBytes = 0;
    for (let index = 0; index < pageCount; index++) {
      const rendered = await printEngine.renderPage(first + index, canvas, {
        scale: 200 / 72, rotation:printRotation, intent:'print',
      });
      await rendered.task.promise;
      const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
      if (!blob) throw new Error('Could not encode a print page.');
      totalBytes += blob.size;
      if (totalBytes > 192 * 1024 * 1024) {
        throw new Error('The print range exceeds the memory limit. Try a smaller range.');
      }
      const url = URL.createObjectURL(blob);
      imageUrls.push(url);
      const image = new Image();
      image.src = url;
      output.append(image);
      status.textContent = `Preparing printâ€¦ ${index + 1}/${pageCount}`;
    }
    // Decode the first sheet before opening print; Chrome loads the remaining images.
    await output.firstElementChild?.decode();
    document.body.classList.add('print-ready');
    window.addEventListener('afterprint', cleanup, {once: true});
    window.print();
  } catch (error) {
    cleanup();
    status.textContent = error.message || 'Print preparation failed';
    console.error('PDF print preparation failed', error);
  } finally {
    canvas.width = canvas.height = 0;
    if (annotatedEngine) await annotatedEngine.destroy().catch(console.warn);
  }
}

async function enterPresentation() {
  if (!records.size || presentationState) return;
  try {
    await document.body.requestFullscreen();
  } catch (error) {
    status.textContent = 'Fullscreen could not start. Click the PDF tab and try Present again.';
    console.warn('Presentation mode could not start', error);
    return;
  }
  status.textContent = '';
  presentationState = {zoom, fit: fitMode, spread: list.classList.contains('two-page')};
  document.body.classList.add('presentation');
  document.querySelector('#presentation').hidden = true;
  continuousButton.hidden = false;
  continuousButton.setAttribute('aria-pressed', 'false');
  if (presentationState.spread) setSpread(false);
  else syncPaging();
  twoPageButton.hidden = true;
  presentationSpread.hidden = false;
  pageWheelTime = -Infinity;
  bookButton.hidden = true;
  fitPage(false).catch(console.warn);
}

const laserButton = document.querySelector('#laser-toggle');
const laserDot = document.querySelector('#laser-dot');
const laserTrail = document.querySelector('#laser-trail');
let laserStroke;
const laserOn = () => list.classList.contains('laser-active');

function endLaserStroke() {
  if (!laserStroke) return;
  const {line} = laserStroke;
  laserStroke = undefined;
  laserDot.hidden = true;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fade = line.animate(reducedMotion ? [{opacity: 1}, {opacity: 0}] :
    [1, .62, 1, .62, 1, .62, 1, 0].map(opacity => ({opacity, easing: 'ease-in-out'})), {
    delay: 350, duration: 2450, fill: 'forwards',
  });
  fade.finished.then(() => line.remove()).catch(() => {});
}

function setLaser(enabled) {
  if (enabled) annotations.clearTool();
  laserButton.setAttribute('aria-pressed', String(enabled));
  list.classList.toggle('laser-active', enabled);
  laserDot.hidden = true;
  if (!enabled) {
    endLaserStroke();
    laserTrail.replaceChildren();
  }
}

laserButton.addEventListener('click', () => setLaser(!laserOn()));
list.addEventListener('pointerdown', event => {
  if (!laserOn() || event.button !== 0 || laserStroke) return;
  event.preventDefault();
  event.stopPropagation();
  window.getSelection()?.removeAllRanges();
  list.setPointerCapture(event.pointerId);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  laserTrail.replaceChildren(line);
  const points = line.points;
  const first = laserTrail.createSVGPoint();
  first.x = event.clientX;
  first.y = event.clientY;
  points.appendItem(first);
  laserStroke = {id: event.pointerId, line, points};
}, true);
list.addEventListener('pointermove', event => {
  if (!laserOn()) return;
  laserDot.style.left = `${event.clientX}px`;
  laserDot.style.top = `${event.clientY}px`;
  laserDot.hidden = false;
  if (laserStroke?.id === event.pointerId) {
    const point = laserTrail.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    laserStroke.points.appendItem(point);
  }
});
list.addEventListener('lostpointercapture', event => {
  if (laserStroke?.id === event.pointerId) endLaserStroke();
});
list.addEventListener('click', event => {
  if (!laserOn()) return;
  event.preventDefault();
  event.stopPropagation();
}, true);
list.addEventListener('pointerleave', () => { laserDot.hidden = true; });

let lastPresentationScroll = 0;
let presentationDistance = 0;

function setPresentationToolbarHidden(hidden) {
  const classes = document.body.classList;
  if (!classes.contains('presentation') || classes.contains('presentation-toolbar-hidden') === hidden) return;
  classes.toggle('presentation-toolbar-hidden', hidden);
  presentationDistance = 0;
}

function updatePresentationToolbar(delta) {
  if (!document.body.classList.contains('presentation') || !delta) return;
  const popupOpen = !findBar.hidden || document.querySelector(':popover-open, dialog[open]');
  if (delta < 0 || popupOpen) {
    presentationDistance = 0;
    setPresentationToolbarHidden(false);
    return;
  }
  presentationDistance += delta;
  if (presentationDistance >= list.clientHeight - 2) setPresentationToolbarHidden(true);
}

document.addEventListener('pointermove', event => {
  if (event.clientY < 12) setPresentationToolbarHidden(false);
});
toolbar.addEventListener('focusin', () => {
  setPresentationToolbarHidden(false);
});

document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) return;
  lastPresentationScroll = list.scrollTop;
  presentationDistance = 0;
  document.body.classList.remove('presentation-toolbar-hidden', 'presentation');
  if (presentationState) {
    const previous = presentationState;
    presentationState = null;
    document.querySelector('#presentation').hidden = false;
    continuousButton.hidden = true;
    presentationSpread.hidden = true;
    twoPageButton.hidden = false;
    bookButton.hidden = previous.spread;
    setLaser(false);
    if (previous.spread !== list.classList.contains('two-page')) setSpread(previous.spread);
    else syncPaging();
    if (previous.fit) fitPage(previous.fit === 'width').catch(console.warn);
    else setZoom(previous.zoom * 100);
  }
  placeFind();
});

document.addEventListener('keydown', event => {
  const editing = event.target.matches('input, textarea, [contenteditable="true"]');
  if (editing) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    const selection = window.getSelection();
    if (selection) {
      selection.selectAllChildren(list);
      event.preventDefault();
    }
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
    event.preventDefault();
    showPrintRange();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key === '[') { event.preventDefault(); rotateBy(-90); return; }
  if ((event.ctrlKey || event.metaKey) && event.key === ']') { event.preventDefault(); rotateBy(90); return; }
  if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
    event.preventDefault();
    if (fitMode === 'width') setZoom(manualZoom * 100);
    else fitPage(true);
    return;
  }
  if (event.key === 'Escape') {
    if (!findBar.hidden) { setFindOpen(false, true); return; }
    if (laserOn()) { setLaser(false); return; }
    if (document.fullscreenElement) document.exitFullscreen();
    return;
  }
  if (!bookButton.hidden && bookButton.getAttribute('aria-pressed') === 'true' &&
      !event.ctrlKey && !event.metaKey && !event.altKey &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    turnBookPage(event.key === 'ArrowRight' ? 1 : -1);
    return;
  }
  if (list.classList.contains('two-page') && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault();
    turnBookPage(event.key === 'ArrowDown' ? 1 : -1, false);
    return;
  }
  if (['ArrowUp','ArrowDown',' '].includes(event.key) && !list.classList.contains('two-page')) {
    const page = list.querySelector(`[data-page-number="${currentPage}"]`);
    const bounds = page?.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    const direction = event.key === 'ArrowUp' || event.shiftKey ? -1 : 1;
    if (bounds?.height > viewport.height + 2 &&
        (direction > 0 ? bounds.bottom > viewport.bottom + 2 : bounds.top < viewport.top - 2)) {
      event.preventDefault();
      list.scrollBy({top:direction * (event.key === ' ' ? viewport.height * .85 : 48)});
      return;
    }
  }
  if ((event.key === ' ' && event.shiftKey) || event.key === 'PageUp' ||
      event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    event.preventDefault();
    goToPage(currentPage - 1);
  } else if (event.key === 'PageDown' || event.key === ' ' ||
      event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    event.preventDefault();
    goToPage(currentPage + 1);
  }
});
list.addEventListener('scroll', () => {
  const top = list.scrollTop;
  if (!list.classList.contains('page-by-page')) updatePresentationToolbar(top - lastPresentationScroll);
  lastPresentationScroll = top;
  scheduleProgressSave();
  requestAnimationFrame(updatePageNumber);
});

const MAX_PDF_BYTES = 256 * 1024 * 1024;
const MAX_VIEWER_PAGES = 10_000;
class PdfLimitError extends Error {}

async function readPdfStream(response, limit = MAX_PDF_BYTES) {
  const reader = response.body.getReader();
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => {});
        throw new PdfLimitError('PDF exceeds the 256 MiB viewer limit. Use Open in Chrome Viewer.');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes.buffer;
  } finally {
    reader.releaseLock();
  }
}

async function openPdf() {
  try {
    if (!chrome.mimeHandler) {
      showFailure('Open a PDF in Chrome 151 or newer to use this viewer.');
      return;
    }
    const streamInfo = await chrome.mimeHandler.getStreamInfo();
    if (!streamInfo.embedded) {
      chrome.runtime.sendMessage({type:'paperTouch-top-level-pdf', tabId:streamInfo.tabId}).catch(() => {});
      // The address bar can still show an ordinary HTTP or file URL.
      chrome.runtime.onMessage.addListener((message, sender, respond) => {
        if ([chrome.runtime.getURL('web-popup.html'), chrome.runtime.getURL('web-capture.js')].includes(sender.url) &&
            message?.type === 'paperTouch-is-pdf' && message.tabId === streamInfo.tabId) {
          respond(true);
        }
      });
    }
    fallbackAvailable = true;
    fallbackButton.hidden = false;
    document.querySelector('#native-viewer-divider').hidden = false;
    const response = await fetch(streamInfo.streamUrl);
    // Read the one-time stream completely before parsing or falling back.
    const bytes = await readPdfStream(response);
    if (!response.ok) throw new Error(`PDF stream returned ${response.status}`);
    if (bytes.byteLength < 5) throw new Error('PDF stream is empty or incomplete');

    engine = new PdfJsEngine();
    originalBytes = bytes;
    fileName = pdfFilename(streamInfo.originalUrl);
    const metadata = await engine.load(bytes, {url: streamInfo.originalUrl});
    if (metadata.pageCount > MAX_VIEWER_PAGES) {
      await engine.destroy();
      engine = null;
      originalBytes = undefined;
      throw new PdfLimitError('PDF exceeds the 10,000-page viewer limit. Use Open in Chrome Viewer.');
    }
    documentInfo = metadata;
    const disposition = Object.entries(streamInfo.responseHeaders ?? {})
        .find(([key]) => key.toLowerCase() === 'content-disposition')?.[1];
    downloadName = suggestedFilename(streamInfo.originalUrl, fileName, metadata.Title,
        response.headers.get('content-disposition') || disposition);
    title.textContent = metadata.Title || fileName;
    status.textContent = '';
    pageCountLabel.textContent = String(metadata.pageCount);
    pageNumberInput.max = String(metadata.pageCount);
    const firstPageSize = await engine.getPageSize(1);
    let saved;
    try {
      const key = await progressKey(streamInfo.originalUrl);
      saved = (await chrome.storage.local.get(key))[key];
      fileProgressKey = key;
      await annotations.load(key);
    } catch (error) {
      console.warn('Could not load PDF progress', error);
    }
    if (Number.isFinite(saved?.zoom)) {
      const previousScale = saved.zoomDpi === 300 ? 1 : 1.25 / BASE_SCALE;
      zoom = Math.max(.05, Math.min(5, saved.zoom * previousScale));
      manualZoom = Number.isFinite(saved.manualZoom) ? saved.manualZoom : (saved.fit ? .30 : zoom);
      zoomInput.value = String(Math.round(zoom * 100));
    }
    createPagePlaceholders(metadata.pageCount, firstPageSize);
    if (saved?.book === true) bookButton.setAttribute('aria-pressed', 'true');
    if (saved?.spread === true) setSpread(true);
    else syncPaging();
    if (Number.isInteger(saved?.page)) goToPage(saved.page);
    if (saved?.fit === 'width' || saved?.fit === 'page') {
      await fitPage(saved.fit === 'width').catch(error => console.warn('Could not restore fit', error));
    }
    if (saved?.offset > 0 && Number.isInteger(saved.page)) {
      const page = list.querySelector(`.page[data-page-number="${saved.page}"]`);
      if (page) {
        await renderPage(page);
        await new Promise(resolve => requestAnimationFrame(resolve));
        list.scrollTop += page.getBoundingClientRect().top - list.getBoundingClientRect().top
          + page.offsetHeight * Math.min(1, saved.offset);
      }
    }
    createThumbnails(metadata.pageCount);
    document.querySelector('#my-bookmarks').disabled = !fileProgressKey;
    engine.getOutline().then(outline => {
      addOutline(outline, outlinePanel);
      document.querySelector('#show-outline').disabled = outline.length === 0;
    }).catch(error => console.warn('Could not load PDF outline', error));
  } catch (error) {
    showFailure(`This PDF could not be opened: ${error.message}`);
    if (fallbackAvailable && !(error instanceof PdfLimitError)) await fallbackToChrome();
  }
}

function pdfFilename(url) {
  const segment = new URL(url).pathname.split('/').pop() || 'PDF';
  try { return decodeURIComponent(segment); }
  catch { return segment; }
}

function suggestedFilename(url, basename, title, disposition = '') {
  let name;
  if (url.startsWith('file:')) {
    name = basename;
  } else {
    const encoded = /filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i.exec(disposition)?.[1];
    if (encoded) {
      try { name = decodeURIComponent(encoded.trim()); } catch {}
    }
    name ||= /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(disposition)?.slice(1).find(Boolean)?.trim();
    const opaque = value => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?:\.pdf)?$/i.test(value) ||
        (value.length > 75 && !/\s/.test(value));
    if (!name || opaque(name)) {
      name = !opaque(basename) && /\.pdf$/i.test(basename) ? basename
        : title || (!opaque(basename) ? basename : 'document');
    }
  }
  // A server-supplied filename may include a path. Only keep its last component.
  const leaf = name.split(/[\\/]/).pop();
  const stem = leaf.replace(/\.pdf$/i, '').trim().slice(0, 240).replace(/[\uD800-\uDBFF]$/, '');
  return (stem || 'document') + '.pdf';
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveProgress();
});

window.addEventListener('pagehide', () => {
  saveProgress();
  clearTimeout(searchTimer);
  searchController?.abort();
  observer.disconnect();
  pageTracker.disconnect();
  thumbnailObserver.disconnect();
  for (const button of thumbnailCanvases.keys()) releaseThumbnail(button);
  for (const page of records.keys()) releasePage(page);
  engine?.destroy();
});

openPdf();
