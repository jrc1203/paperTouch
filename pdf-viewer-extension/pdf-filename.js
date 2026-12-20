// SPDX-License-Identifier: MIT
// Author: JoyRC
export function pdfFilename(url) {
  const segment = new URL(url).pathname.split('/').pop() || 'PDF';
  try { return decodeURIComponent(segment); }
  catch { return segment; }
}

export function suggestedFilename(url, basename, title, disposition = '') {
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
  const leaf = String(name).split(/[\\/]/).pop();
  // Keep the PDF suffix visible and reserve space for " (annotated).pdf".
  let stem = leaf.replace(/[\u202a-\u202e\u2066-\u2069]/gi, '')
      .replace(/[:*?"<>|\u0000-\u001f]/g, '_').trim().replace(/\.pdf$/i, '')
      .slice(0, 232).replace(/[\uD800-\uDBFF]$/, '').replace(/[. ]+$/, '').trimStart();
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = '_' + stem;
  return (stem || 'document') + '.pdf';
}
