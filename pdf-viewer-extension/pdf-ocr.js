// SPDX-License-Identifier: MIT
// Author: JoyRC
// OCR runs on demand, one page at a time, using only bundled language data.
export function initOcr({getState, onRecognized}) {
  const dialog = document.querySelector('#ocr-dialog');
  const start = document.querySelector('#ocr-start');
  const status = document.querySelector('#ocr-status');
  let controller;
  let worker;
  let library;

  function loadLibrary() {
    if (!library) library = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = chrome.runtime.getURL('vendor/tesseract/tesseract.min.js');
      script.onload = () => resolve(globalThis.Tesseract);
      script.onerror = () => { library = null; script.remove(); reject(new Error('OCR could not load.')); };
      document.head.append(script);
    });
    return library;
  }

  document.querySelector('#show-ocr').addEventListener('click', () => {
    document.querySelector('#viewer-options').hidePopover();
    const {currentPage, engine} = getState();
    if (!engine) return;
    status.textContent = 'Recognize page ' + currentPage + ' locally. Existing text layers are kept.';
    start.disabled = false;
    dialog.showModal();
  });

  dialog.addEventListener('close', () => {
    controller?.abort();
    const current = worker;
    worker = null;
    current?.terminate().catch(() => {});
  });

  start.addEventListener('click', async () => {
    const {engine, currentPage} = getState();
    if (!engine) return;
    const job = new AbortController();
    controller = job;
    start.disabled = true;
    status.textContent = 'Preparing page…';
    const canvas = document.createElement('canvas');
    let localWorker;
    try {
      if (await engine.hasPageText(currentPage)) {
        status.textContent = 'This page already has selectable text. OCR is unnecessary.';
        return;
      }
      const scale = 2.5;
      const rendered = await engine.renderPage(currentPage, canvas, {
        scale, pixelDensity: 1, signal: job.signal,
      });
      const cancelRender = () => rendered.task.cancel();
      job.signal.addEventListener('abort', cancelRender, {once:true});
      await rendered.task.promise;
      job.signal.removeEventListener('abort', cancelRender);
      const tesseract = await loadLibrary();
      job.signal.throwIfAborted();
      const base = chrome.runtime.getURL('vendor/tesseract/');
      localWorker = await tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'tesseract-core-lstm.wasm.js',
        langPath: base, workerBlobURL: false, cacheMethod: 'none',
        logger: message => {
          if (!job.signal.aborted && message.status === 'recognizing text')
            status.textContent = 'Recognizing… ' + Math.round(message.progress * 100) + '%';
        },
      });
      worker = localWorker;
      job.signal.throwIfAborted();
      const {data} = await localWorker.recognize(canvas, {}, {blocks:true});
      job.signal.throwIfAborted();
      const words = (data.blocks || []).flatMap(block => block.paragraphs || [])
        .flatMap(paragraph => paragraph.lines || []).flatMap(line => line.words || [])
        .filter(word => word.text.trim() && word.bbox.x1 > word.bbox.x0 && word.bbox.y1 > word.bbox.y0);
      if (!words.length) {
        status.textContent = 'No English text was recognized on this page.';
        return;
      }
      await engine.setOcrWords(currentPage, words, scale, rendered.pixelRatio);
      onRecognized(currentPage);
      status.textContent = 'Recognized ' + words.length + ' words. Search and select them on this page.';
    } catch (error) {
      if (!job.signal.aborted) status.textContent = 'OCR failed: ' + (error.message || error);
    } finally {
      await localWorker?.terminate().catch(() => {});
      if (worker === localWorker) worker = null;
      canvas.width = canvas.height = 0;
      if (!job.signal.aborted) start.disabled = false;
    }
  });
}
