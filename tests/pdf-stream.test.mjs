// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {readPdfStream, PdfLimitError} from '../pdf-viewer-extension/pdf-stream.js';

test('PDF chunks stay ordered at the size limit and release the stream', async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(Uint8Array.of(37, 80));
      controller.enqueue(Uint8Array.of(68, 70));
      controller.close();
    },
  });
  const bytes = await readPdfStream({body}, 4);
  assert.equal(new TextDecoder().decode(bytes), '%PDF');
  assert.equal(body.locked, false);
});

test('Oversized streams cancel before returning partial data', async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(5)); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(readPdfStream({body}, 4), PdfLimitError);
  assert.equal(cancelled, true);
  assert.equal(body.locked, false);
});

test('Interrupted streams propagate the original failure and release the lock', async () => {
  const body = new ReadableStream({
    pull(controller) { controller.error(new Error('Interrupted')); },
  });
  await assert.rejects(readPdfStream({body}), /Interrupted/);
  assert.equal(body.locked, false);
});
