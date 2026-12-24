// SPDX-License-Identifier: MIT
// Author: JoyRC
// Keeps PDF.js objects behind the small engine interface used by the UI.
import * as pdfjs from './vendor/pdfjs/pdf.mjs';
import {imageRegions} from './smart-dark.js';
import {SearchTextCache} from './search-text-cache.js';
import {makeOcrIndex, renderOcrLayer} from './ocr-layer.js';

function markColor(hex, fallback) {
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1).match(/../g).map(n => parseInt(n, 16)) : fallback;
}

pdfjs.GlobalWorkerOptions.workerSrc =
    chrome.runtime.getURL('vendor/pdfjs/pdf.worker.mjs');

export class PdfJsEngine {
  constructor() {
    this.document = null;
    this.textCache = new SearchTextCache();
    this.ocrPages = new Map();
  }

  async load(data, {url} = {}) {
    this.sourceUrl = url;
    // PDF.js rejects file: as a link base. Keep it above for same-document navigation.
    const docBaseUrl = pdfjs.createValidAbsoluteUrl(url)?.href;
    // PDF.js transfers its input to a worker. Keep the original for Download.
    this.loadingTask = pdfjs.getDocument({data: new Uint8Array(data.slice(0)),
      docBaseUrl, enableXfa: false, maxImageSize: 40_000_000,
      cMapUrl: chrome.runtime.getURL('vendor/pdfjs/cmaps/'), cMapPacked: true,
      standardFontDataUrl: chrome.runtime.getURL('vendor/pdfjs/standard_fonts/'),
      wasmUrl: chrome.runtime.getURL('vendor/pdfjs/wasm/'),
      canvasMaxAreaInBytes: 96 * 1024 * 1024});
    this.document = await this.loadingTask.promise;
    return this.getMetadata();
  }

  getPageCount() {
    return this.document.numPages;
  }

  async getPageLabels() {
    return await this.document.getPageLabels();
  }

  async cleanupPage(pageNumber, stillInactive) {
    const document = this.document;
    if (!document) return false;
    const page = await document.getPage(pageNumber);
    if (this.document !== document || !stillInactive()) return false;
    return page.cleanup();
  }

  async getPageSize(pageNumber, scale = 1, rotation = 0) {
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({scale, rotation: (page.rotate + rotation) % 360});
    return {width: viewport.width, height: viewport.height};
  }

  async saveAnnotations(marks) {
    const storage = this.document.annotationStorage;
    const keys = [];
    const {HIGHLIGHT, INK} = pdfjs.AnnotationEditorType;
    try {
      for (const [index, mark] of marks.entries()) {
        const page = await this.document.getPage(mark.page);
        const viewport = page.getViewport({scale: 1});
        const points = mark.points.map(([x, y]) =>
          viewport.convertToPdfPoint(x * viewport.width, y * viewport.height));
        const xs = points.map(point => point[0]);
        const ys = points.map(point => point[1]);
        const rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        const data = {pageIndex: mark.page - 1, rect, rotation: 0, opacity: 1};
        if (mark.kind === 'highlight') {
          const [left, bottom, right, top] = rect;
          Object.assign(data, {annotationType: HIGHLIGHT, color: markColor(mark.color, [255, 212, 66]), opacity: .38,
            quadPoints: [left, top, right, top, left, bottom, right, bottom],
            outlines: [[left, top, right, top, right, bottom, left, bottom]]});
        } else if (mark.kind === 'pen') {
          const lines = points.flatMap(([x, y]) => [NaN, NaN, NaN, NaN, x, y]);
          const thickness = Math.max(.5, Math.min(mark.freeHighlight ? 18 : 8, Number(mark.width) || 2)) * .75;
          Object.assign(data, {annotationType: INK, color: markColor(mark.color, [226, 69, 66]), thickness,
            opacity: mark.freeHighlight ? .38 : 1,
            rect: [rect[0] - thickness, rect[1] - thickness, rect[2] + thickness, rect[3] + thickness],
            paths: {points: [points.flat()], lines: [lines]}});
        } else {
          continue;
        }
        // PDF.js's worker recognizes this prefix for new editor annotations.
        const key = 'pdfjs_internal_editor_' + index;
        keys.push(key);
        storage.setValue(key, data);
      }
      return keys.length ? await this.document.saveDocument() : await this.document.getData();
    } finally {
      for (const key of keys) storage.remove(key);
    }
  }

  async renderPage(pageNumber, canvas, {
    scale = 1, rotation = 0, signal, intent = 'display',
    pixelDensity = intent === 'display' ? Math.max(1, globalThis.devicePixelRatio || 1) : 1,
  } = {}) {
    const page = await this.document.getPage(pageNumber);
    signal?.throwIfAborted();
    const viewport = page.getViewport({scale, rotation: (page.rotate + rotation) % 360});
    const baseViewport = page.getViewport({scale: 1});
    const context = canvas.getContext('2d', {alpha: false});
    // Render in device pixels while keeping layout and text layers in CSS pixels.
    const maxSide = intent === 'display' ? 6144 : 4096;
    const maxPixels = intent === 'display' ? 12_000_000 : 9_000_000;
    const ratio = Math.min(pixelDensity, maxSide / viewport.width, maxSide / viewport.height,
        Math.sqrt(maxPixels / (viewport.width * viewport.height)));
    canvas.width = Math.max(1, Math.round(viewport.width * ratio));
    canvas.height = Math.max(1, Math.round(viewport.height * ratio));
    const task = page.render({canvasContext: context, viewport, intent,
      transform: [ratio, 0, 0, ratio, 0, 0]});
    return {
      task,
      pixelRatio: ratio,
      width: viewport.width,
      height: viewport.height,
      baseWidth: baseViewport.width,
      baseHeight: baseViewport.height,
    };
  }

  async getImageRegions(pageNumber, {scale, rotation}, rendered, canvas) {
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({scale, rotation: (page.rotate + rotation) % 360});
    const matrix = viewport.transform.map(value => value * rendered.pixelRatio);
    return imageRegions(await page.getOperatorList(), pdfjs.OPS,
        matrix, canvas.width, canvas.height);
  }

  async getOutline() {
    const outline = await this.document.getOutline() || [];
    const convertItems = async items => Promise.all(items.map(async item => ({
      title: item.title,
      pageNumber: await this.resolveDestination(item.dest),
      children: await convertItems(item.items || []),
    })));
    return convertItems(outline);
  }

  async resolveDestination(destination) {
    if (!destination) return null;
    try {
      const resolved = typeof destination === 'string' ?
          await this.document.getDestination(destination) : destination;
      const target = resolved?.[0];
      if (target == null) return null;
      const index = Number.isInteger(target) ? target : await this.document.getPageIndex(target);
      return index >= 0 && index < this.document.numPages ? index + 1 : null;
    } catch {
      return null;
    }
  }

  async resolveFragmentDestination(url) {
    if (!url) return null;
    let fragment;
    try {
      if (url.startsWith('#')) {
        fragment = url.slice(1);
      } else {
        const source = new URL(this.sourceUrl);
        const target = new URL(url, source);
        if (!target.hash) return null;
        fragment = target.hash.slice(1);
        source.hash = '';
        target.hash = '';
        if (source.href !== target.href) return null;
      }
    } catch { return null; }
    const parameters = new URLSearchParams(fragment);
    const page = Number(parameters.get('page'));
    if (Number.isInteger(page) && page > 0 && page <= this.document.numPages) return page;
    const name = parameters.get('nameddest') || parameters.get('dest');
    if (name) return this.resolveDestination(name);
    try { return this.resolveDestination(decodeURIComponent(fragment)); }
    catch { return null; }
  }

  async getPageLinks(pageNumber, {scale = 1.25, rotation = 0} = {}) {
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({scale, rotation: (page.rotate + rotation) % 360});
    const annotations = await page.getAnnotations({intent: 'display'});
    return Promise.all(annotations
        .filter(item => item.annotationType === pdfjs.AnnotationType.LINK)
        .map(async item => {
          if (!item.rect || item.rect.length !== 4 || !item.rect.every(Number.isFinite)) return null;
          const [left, bottom, right, top] = item.rect;
          const [x1, y1] = viewport.convertToViewportPoint(left, bottom);
          const [x2, y2] = viewport.convertToViewportPoint(right, top);
          const url = item.url || item.unsafeUrl || null;
          return {
            rect: {left: Math.min(x1, x2), top: Math.min(y1, y2),
              width: Math.abs(x2 - x1), height: Math.abs(y2 - y1)},
            url,
            pageNumber: await this.resolveDestination(item.dest) ||
                await this.resolveFragmentDestination(item.unsafeUrl) ||
                await this.resolveFragmentDestination(url),
          };
        })).then(links => links.filter(Boolean));
  }

  async hasPageText(pageNumber) {
    const page = await this.document.getPage(pageNumber);
    const content = await page.getTextContent();
    return content.items.some(item => typeof item.str === 'string' && item.str.trim());
  }

  async setOcrWords(pageNumber, words, scale, pixelRatio) {
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({scale, rotation:page.rotate});
    this.ocrPages.set(pageNumber, makeOcrIndex(words, viewport, pixelRatio));
    this.textCache.clear();
  }

  async getReadingParagraphs(pageNumber, order = 'document') {
    const ocr = this.ocrPages.get(pageNumber);
    if (ocr) return [ocr.index.text.trim()];
    const page = await this.document.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines = [];
    let line;
    for (const item of content.items) {
      if (typeof item.str !== 'string') continue;
      if (!line) {
        const [,,c,d,x,y] = item.transform;
        line = {text:'', x, y, height:Math.hypot(c,d) || item.height || 1};
      }
      line.text += item.str;
      if (item.hasEOL) {
        if (line.text.trim()) lines.push(line);
        line = null;
      }
    }
    if (line?.text.trim()) lines.push(line);
    // Some PDFs store lines in an unusual order. Offer a spatial alternative
    // while keeping the PDF's own order as the default for columns and tables.
    if (order === 'position') lines.sort((a, b) =>
      Math.abs(a.y - b.y) > Math.min(a.height, b.height) * .45 ? b.y - a.y : a.x - b.x);
    const paragraphs = [];
    let previous;
    for (const current of lines) {
      const close = previous && Math.abs(previous.x - current.x) < current.height * 3 &&
        Math.abs(previous.y - current.y) < current.height * 2 &&
        current.height / previous.height > .8 && current.height / previous.height < 1.25;
      if (close) paragraphs[paragraphs.length - 1] += ' ' + current.text.trim();
      else paragraphs.push(current.text.trim());
      previous = current;
    }
    return paragraphs;
  }

  async renderTextLayer(pageNumber, container, {scale = 1.25, rotation = 0, signal} = {}) {
    const page = await this.document.getPage(pageNumber);
    signal?.throwIfAborted();
    const viewport = page.getViewport({scale, rotation: (page.rotate + rotation) % 360});
    container.style.setProperty('--total-scale-factor', viewport.scale * viewport.userUnit);
    const ocr = this.ocrPages.get(pageNumber);
    if (ocr) return {layer:renderOcrLayer(ocr, container, viewport), ready:Promise.resolve()};
    const layer = new pdfjs.TextLayer({
      textContentSource: page.streamTextContent(),
      container,
      viewport,
    });
    const ready = layer.render();
    return {layer, ready};
  }

  async searchPage(query, pageNumber, {signal} = {}) {
    const needle = query.trim().replace(/\s+/g, ' ');
    if (!needle) return [];
    signal?.throwIfAborted();
    let cached = this.ocrPages.get(pageNumber)?.index || this.textCache.get(pageNumber);
    if (!cached) {
      const page = await this.document.getPage(pageNumber);
      const content = await page.getTextContent();
      signal?.throwIfAborted();
      const items = content.items.filter(item => typeof item.str === 'string');
      let text = '';
      const ranges = [];
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        ranges.push({index, start:text.length, end:text.length + item.str.length});
        text += item.str + (item.hasEOL ? ' ' : '');
      }
      cached = {text, ranges};
      this.textCache.set(pageNumber, cached);
    }
    const pattern = new RegExp(RegExp.escape(needle), 'giu');
    const matches = [];
    for (const match of cached.text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      const segments = cached.ranges.filter(range =>
        range.start < end && range.end > match.index && range.start < range.end)
        .map(range => ({index:range.index, start:Math.max(0, match.index - range.start),
          end:Math.min(end, range.end) - range.start}));
      if (segments.length) matches.push({pageNumber, segments});
    }
    return matches;
  }

  async search(query, {signal, onPage} = {}) {
    const matches = [];
    for (let pageNumber = 1; pageNumber <= this.document.numPages; pageNumber++) {
      const pageMatches = await this.searchPage(query, pageNumber, {signal});
      signal?.throwIfAborted();
      if (onPage) onPage(pageNumber, pageMatches);
      else matches.push(...pageMatches);
      if (pageNumber % 12 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    return matches;
  }

  async renderThumbnail(pageNumber, canvas, options) {
    return this.renderPage(pageNumber, canvas, {...options, scale: 0.18, pixelDensity: 1});
  }

  async getMetadata() {
    const result = await this.document.getMetadata();
    const {CreationDate, ModDate} = result.info;
    return {...result.info, pageCount: this.document.numPages,
      created: pdfjs.PDFDateString.toDateObject(CreationDate),
      modified: pdfjs.PDFDateString.toDateObject(ModDate),
      rawMetadata: result.metadata?.getRaw() || null,
      claimedPdfA: result.metadata?.get('pdfaid:part')
        ? `PDF/A-${result.metadata.get('pdfaid:part')}${result.metadata.get('pdfaid:conformance') || ''}`
        : null};
  }

  async getSignatureSummary() {
    const signatures = await this.document.getSignatures();
    return (signatures ?? []).map(signature => ({
      ...signature,
      signed: pdfjs.PDFDateString.toDateObject(signature.signingTime),
    }));
  }

  async destroy() {
    const loadingTask = this.loadingTask;
    this.loadingTask = null;
    this.document = null;
    this.textCache.clear();
    this.ocrPages.clear();
    await loadingTask?.destroy();
  }
}
