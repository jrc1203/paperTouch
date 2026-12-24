// SPDX-License-Identifier: MIT
// Author: JoyRC
import {initReadingModes, paperGrain, paperWear} from './reading-modes.js';
import {makeDarkCanvas} from './smart-dark.js';

// Each page owns its render tasks and layers until it leaves the viewport.
export function createRenderer({records, activeRenders, annotations, getEngine, getView,
    applyHighlights, goToPage, showFailure, BASE_SCALE}) {
  const smartCache = new Map();
  const previews = new Map();

  function clearPreview(page) {
    const canvas = previews.get(page);
    if (!canvas) return;
    canvas.remove();
    canvas.width = canvas.height = 0;
    previews.delete(page);
  }
  const SMART_CACHE_PIXELS = 8_000_000;

  initReadingModes(mode => {
    if (mode === 'smart-dark') {
      for (const [page, active] of activeRenders) prepareSmartDark(page, active);
    }
  });

  function renderPage(pageElement) {
    const existing = activeRenders.get(pageElement);
    if (existing) return existing.ready;
    const {pageNumber} = records.get(pageElement);
    pageElement.style.setProperty('--paper-grain', paperGrain(pageNumber));
    const {rotation} = getView();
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
    const {rotation, zoom} = getView();
    const options = {scale: BASE_SCALE * zoom, rotation, signal};
    try {
      const rendered = await getEngine().renderPage(pageNumber, active.canvas, options);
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
      const textReady = getEngine().renderTextLayer(pageNumber, active.textContainer, options)
          .then(async ({layer, ready}) => {
            active.textLayer = layer;
            if (signal.aborted) layer.cancel();
            await ready;
            if (!signal.aborted) {
              active.textDivs = layer.textDivs;
              applyHighlights(pageElement);
            }
          }).catch(error => reportLayerError(signal, 'text', error));
      const linksReady = getEngine().getPageLinks(pageNumber, options).then(links => {
        if (!signal.aborted) drawLinks(active.linkContainer, links);
      }).catch(error => reportLayerError(signal, 'links', error));
      await painted;
      if (!signal.aborted) document.querySelector('#pdf-loading').hidden = true;
      if (!signal.aborted) {
        clearPreview(pageElement);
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
        const regions = await getEngine().getImageRegions(pageNumber, options, rendered, active.canvas);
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

  function releasePage(pageElement, {keepPreview = false} = {}) {
    const active = activeRenders.get(pageElement);
    if (!keepPreview) clearPreview(pageElement);
    if (!active) return;
    // Keep the last completed bitmap while a same-rotation zoom is repainting.
    if (keepPreview && active.painted?.options.rotation === getView().rotation) {
      clearPreview(pageElement);
      const preview = document.createElement('canvas');
      const source = document.documentElement.dataset.readingMode === 'smart-dark' && active.darkCanvas || active.canvas;
      preview.width = source.width;
      preview.height = source.height;
      preview.getContext('2d').drawImage(source, 0, 0);
      preview.className = 'page-render-preview';
      if (source === active.darkCanvas) preview.classList.add('dark-preview');
      pageElement.append(preview);
      previews.set(pageElement, preview);
    }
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
    // Wait for cancelled rendering and text work to settle before releasing PDF.js resources.
    const engine = getEngine();
    const pageNumber = records.get(pageElement)?.pageNumber;
    Promise.resolve(active.ready).catch(() => {}).then(async () => {
      if (activeRenders.has(pageElement) || !pageNumber || getEngine() !== engine) return;
      await engine?.cleanupPage(pageNumber, () => !activeRenders.has(pageElement));
    }).catch(() => {});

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

  return {renderPage, releasePage};
}
