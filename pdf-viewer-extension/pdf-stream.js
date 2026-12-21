// SPDX-License-Identifier: MIT
// Author: JoyRC
const MAX_PDF_BYTES = 256 * 1024 * 1024;
export const MAX_VIEWER_PAGES = 10_000;
export class PdfLimitError extends Error {}

export async function readPdfStream(response, limit = MAX_PDF_BYTES) {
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
