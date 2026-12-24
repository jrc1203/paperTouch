// SPDX-License-Identifier: MIT
// Author: JoyRC
import {waitForDownload} from './download-status.js';
import {PdfJsEngine} from './engine.js';

export function initOutput({records, annotations, status, getDocumentState}) {
  let printRunning = false;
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
  document.querySelector('#download').addEventListener('click', () => {
    const {originalBytes, downloadName} = getDocumentState();
    downloadDocument(originalBytes, downloadName);
  });
  const saveAnnotated = document.querySelector('#save-annotated-pdf');
  const annotationSave = document.querySelector('#annotation-save');
  document.querySelector('#dismiss-annotation-save').addEventListener('click', () => {
    annotationSave.hidden = true;
  });
  document.querySelector('#annotation-export').addEventListener('click', () => {
    saveAnnotated.click();
  });
  saveAnnotated.addEventListener('click', async () => {
    const {engine, originalBytes, downloadName} = getDocumentState();
    if (!engine || !originalBytes || saveAnnotated.disabled) return;
    saveAnnotated.disabled = true;
    const marks = annotations.getMarks();
    try {
      const bytes = marks.length ? await engine.saveAnnotations(marks) : originalBytes;
      const name = downloadName.replace(/\.pdf$/i, '') + ' (annotated).pdf';
      if (await downloadDocument(bytes, name)) annotations.acknowledgeExport(marks);
    } catch (error) {
      status.textContent = 'Could not save annotations to PDF';
      console.error(error);
    } finally {
      saveAnnotated.disabled = false;
    }
  });

  async function downloadDocument(data, filename) {
    if (!data) return false;
    const file = new File([data], filename, {type: 'application/pdf'});
    const url = URL.createObjectURL(file);
    try {
      // Let Chrome handle the explicit name without a competing global listener.
      const id = await chrome.downloads.download({url, filename, conflictAction: 'uniquify', saveAs: true});
      status.textContent = 'Download started';
      const saved = await waitForDownload(id);
      status.textContent = saved ? 'PDF saved' : 'Download did not complete';
      return saved;
    } catch (error) {
      status.textContent = 'PDF was not saved';
      console.warn('PDF download did not complete', error);
      return false;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function printDocument(first, last) {
    if (!records.size || printRunning) return;
    printRunning = true;
    printButton.disabled = true;
    const {engine, rotation: printRotation} = getDocumentState();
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
      status.textContent = 'Preparing print…';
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
        status.textContent = `Preparing print… ${index + 1}/${pageCount}`;
      }
      // Wait for every sheet so print preview cannot capture unfinished images.
      await Promise.all(Array.from(output.children, image => image.decode()));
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

  return {showPrintRange};
}
