# Third-party notices

## PDF.js

- Version: 6.5.438 (official Mozilla generic distribution, release v6.5.438)
- Upstream: https://github.com/mozilla/pdf.js
- Upstream release: https://github.com/mozilla/pdf.js/releases/tag/v6.5.438
- License: Apache License 2.0; see `vendor/pdfjs/LICENSE`.
- Files copied without source modifications:
  - `vendor/pdfjs/pdf.mjs` ← `pdfjs-6.5.438-dist.zip/build/pdf.mjs`
  - `vendor/pdfjs/pdf.worker.mjs` ← `pdfjs-6.5.438-dist.zip/build/pdf.worker.mjs`
  - `vendor/pdfjs/LICENSE` ← `pdfjs-6.5.438-dist.zip/LICENSE`
  - `vendor/pdfjs/cmaps/`, `vendor/pdfjs/standard_fonts/`, and
    `vendor/pdfjs/wasm/` ← the corresponding directories in `pdfjs-dist@6.5.438`.
    Resource-specific licenses are included beside the bundled files.
- The text positioning rules in `viewer.css` adapt the Mozilla Foundation’s
  Apache-2.0 text layer styles from [PDF.js v6.5.438, web/text_layer_builder.css](https://github.com/mozilla/pdf.js/blob/v6.5.438/web/text_layer_builder.css),
  as distributed in `web/viewer.css`.

## Chromium WebUI and Lit

The package ships no Chromium, WebUI, or Lit source files. Its HTML and CSS
layout used the Chromium checkout at revision d23a86d7 as a reference.
The Chromium BSD license applies to that upstream checkout. The PDF.js files
and adapted text layer rules are noted above.

## Dark Reader

Local compatibility changes in 0.1.61 skip stale variable rules and preserve the original image value for invalid generated selectors.

The webpage dynamic theme uses the `darkreader.js` API bundle
from [Dark Reader 4.9.135](https://www.npmjs.com/package/darkreader/v/4.9.135).
The upstream project is [darkreader/darkreader](https://github.com/darkreader/darkreader).
Copyright © 2026 Dark Reader Ltd. See the bundled [MIT license](vendor/darkreader/LICENSE).
The bundle includes two integration changes. It skips inserting the inline
proxy when both proxy options are disabled, and routes resource-fetch failures
through Dark Reader's diagnostic logger while preserving its error response.
The full [Dynamic theme fixes config](https://github.com/darkreader/darkreader/blob/02973dedcf19484fcf64d1760c115113ed59b122/src/config/dynamic-theme-fixes.config)
is bundled as `vendor/darkreader/site-fixes.js`. Its header records the exact
source revision, and `scripts/update-dark-reader-fixes.py` regenerates it.

## Local OCR

- [Tesseract.js 6.0.1](https://github.com/naptha/tesseract.js/tree/v6.0.1)
  supplies `vendor/tesseract/tesseract.min.js` and `worker.min.js` from
  `dist/`. Apache-2.0; see `LICENSE-tesseract-js.md` and the adjacent
  bundled dependency notices.
- [Tesseract.js core 6.0.0](https://github.com/naptha/tesseract.js-core/tree/v6.0.0)
  supplies `tesseract-core-lstm.wasm.js`. Apache-2.0; see
  `LICENSE-tesseract-core.txt`.
- [English trained data](https://github.com/naptha/tessdata) is
  `@tesseract.js-data/eng@1.0.0`, `4.0.0_best_int/eng.traineddata.gz`.
  The package declares MIT; its overview is in `README-language-data.md`.
  The upstream trained-data repository distributes data under Apache-2.0;
  see `LICENSE-tessdata.txt`.
  Recognition uses the bundled files on the device.
