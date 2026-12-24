import {displayPage, resolvePage} from './page-labels.js';
// SPDX-License-Identifier: MIT
// Author: JoyRC
import {pdfFilename, suggestedFilename} from './pdf-filename.js';
import {PdfJsEngine} from './engine.js';
import {createAnnotations} from './annotations.js';
import {createRenderer} from './pdf-render.js';
import {createSearch} from './pdf-search.js';
import {createSidebar} from './pdf-sidebar.js';
import {initProperties} from './pdf-properties.js';
import {initOutput} from './pdf-output.js';
import {initLaser} from './pdf-laser.js';
import {initOcr} from './pdf-ocr.js';
import {initReadingView} from './reading-view.js';
import {initReadingRuler} from './reading-ruler.js';
import {initResearchNotes} from './research-notes.js';
import {initAdaptiveRendering} from './adaptive-render.js';
import {MAX_VIEWER_PAGES, PdfLimitError, readPdfStream} from './pdf-stream.js';
import {watchPaperAppearance, progressKey} from './reading-preferences.js';

document.querySelector('.workspace').append(
    document.querySelector('#annotation-panel-template').content.cloneNode(true));

const list = document.querySelector('#pages');
document.querySelector('#skip-to-pages').addEventListener('click', () => list.focus());
const status = document.querySelector('#status');
const title = document.querySelector('#title');
const fallbackButton = document.querySelector('#fallback');
let pageLabels;
const pageNumberInput = document.querySelector('#page-number');
const pageCountLabel = document.querySelector('#page-count');
const zoomInput = document.querySelector('#zoom-value');
const records = new Map();
const activeRenders = new Map();
const visiblePages = new Set();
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
const BASE_SCALE = 300 / 72;
let pageTurn;

// The engine and view change after startup. Read them when each action runs.
const getEngine = () => engine;
const getDocumentState = () => ({engine, documentInfo, currentPage, rotation, originalBytes, fileName, downloadName});
const navigation = createSidebar({records, getEngine, goToPage, fitPage,
  getProgressKey: () => fileProgressKey, getCurrentPage: () => currentPage,
  isPresenting: () => Boolean(presentationState)});
const annotations = createAnnotations(list, document.querySelector('#annotation-tools'),
    status, navigation.renderMarks);
const search = createSearch({records, activeRenders, getEngine, goToPage, setPresentationToolbarHidden});
const {findBar, placeFind, setFindOpen} = search;
const {renderPage, releasePage} = createRenderer({records, activeRenders, annotations, getEngine,
  getView: () => ({zoom, rotation}), applyHighlights: search.applyHighlights, goToPage, showFailure, BASE_SCALE});
initAdaptiveRendering({list, visiblePages, records, renderPage, releasePage});
initReadingView({getState:getDocumentState, goToPage});
initReadingRuler({list, getState:getDocumentState});
initResearchNotes({getMarks:annotations.getMarks, getState:getDocumentState});
initOcr({getState:getDocumentState, onRecognized(pageNumber) {
  const page = list.querySelector('[data-page-number="' + pageNumber + '"]');
  if (page && activeRenders.has(page)) {
    releasePage(page);
    renderPage(page);
  }
}});
if (chrome.storage) watchPaperAppearance();

function scheduleProgressSave() {
  if (!fileProgressKey || document.visibilityState === 'hidden') return;
  const current = list.querySelector(`.page[data-page-number="${currentPage}"]`);
  const offset = current ? (list.getBoundingClientRect().top - current.getBoundingClientRect().top)
    / Math.max(1, current.offsetHeight) : 0;
  const horizontal = list.scrollLeft / Math.max(1, list.scrollWidth - list.clientWidth);
  const progress = {page: currentPage, offset: presentationState ? 0 : Math.max(0, offset),
    horizontal: presentationState ? 0 : Math.max(0, Math.min(1, horizontal)), zoom: presentationState?.zoom ?? zoom, manualZoom,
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

initProperties(getDocumentState);
function placeToolbarPanels() {
  placeFind();
  const bottom = toolbar.offsetHeight + 14;
  document.body.style.setProperty('--floating-toolbar-bottom', `${bottom}px`);
}

new ResizeObserver(placeToolbarPanels).observe(toolbar);
toolbar.addEventListener('transitionend', placeToolbarPanels);
window.addEventListener('resize', placeToolbarPanels);

// Refit after the viewport or sidebar changes size. Debounce the sidebar
// transition so a large document is not rendered on every frame.
let lastPageViewport;
let refitTimer;
new ResizeObserver(() => {
  const size = `${list.clientWidth}x${list.clientHeight}`;
  if (size === lastPageViewport) return;
  lastPageViewport = size;
  clearTimeout(refitTimer);
  if (!fitMode || !records.size || !list.clientWidth || !list.clientHeight) return;
  refitTimer = setTimeout(() => {
    if (fitMode) fitPage(fitMode === 'width').catch(console.warn);
  }, 120);
}).observe(list);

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
  if (document.activeElement !== pageNumberInput) pageNumberInput.value = displayPage(currentPage, pageLabels);
  pageNumberInput.title = `PDF page ${currentPage} of ${records.size}. Enter # followed by a physical page number to jump.`;
}

function goToPage(pageNumber) {
  const bounded = Math.max(1, Math.min(records.size, Math.round(pageNumber)));
  const page = list.querySelector(`[data-page-number="${bounded}"]`);
  if (!page) return;
  const previousSpread = Math.floor((currentPage - 1) / 2);
  currentPage = bounded;
  scheduleProgressSave();
  pageNumberInput.value = displayPage(bounded, pageLabels);
  pageNumberInput.title = `PDF page ${bounded} of ${records.size}. Enter # followed by a physical page number to jump.`;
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
    if (wasRendered) releasePage(page, {keepPreview: true});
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
  const page = resolvePage(pageNumberInput.value, pageLabels, records.size);
  if (page) goToPage(page);
  else pageNumberInput.value = displayPage(currentPage, pageLabels);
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
  ], {duration: 560, easing: 'cubic-bezier(.35, .05, .2, 1)'});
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
const {showPrintRange} = initOutput({records, annotations, status, getDocumentState});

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

const {laserOn, setLaser} = initLaser(list, annotations);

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
    const loadedEngine = engine;
    loadedEngine.getPageLabels().then(labels => {
      if (engine !== loadedEngine) return;
      pageLabels = labels;
      pageNumberInput.value = displayPage(currentPage, pageLabels);
    }).catch(console.warn);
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
    if (Number.isFinite(saved?.horizontal) && saved.horizontal > 0 && !saved.fit) {
      list.scrollLeft = Math.min(1, saved.horizontal) * Math.max(0, list.scrollWidth - list.clientWidth);
    }
    navigation.createThumbnails(metadata.pageCount);
    document.querySelector('#my-bookmarks').disabled = !fileProgressKey;
    engine.getOutline().then(outline => {
      navigation.showOutline(outline);
      document.querySelector('#show-outline').disabled = outline.length === 0;
    }).catch(error => console.warn('Could not load PDF outline', error));
  } catch (error) {
    showFailure(`This PDF could not be opened: ${error.message}`);
    if (fallbackAvailable && !(error instanceof PdfLimitError)) await fallbackToChrome();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveProgress();
});

window.addEventListener('pagehide', () => {
  saveProgress();
  search.dispose();
  observer.disconnect();
  pageTracker.disconnect();
  navigation.dispose();
  for (const page of records.keys()) releasePage(page);
  engine?.destroy();
});

openPdf();
