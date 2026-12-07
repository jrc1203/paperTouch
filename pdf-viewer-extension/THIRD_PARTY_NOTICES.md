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
- The text positioning rules in `viewer.css` adapt the Mozilla Foundation’s
  Apache-2.0 text layer styles from [PDF.js v6.5.438, web/text_layer_builder.css](https://github.com/mozilla/pdf.js/blob/v6.5.438/web/text_layer_builder.css),
  as distributed in `web/viewer.css`.

## Chromium WebUI and Lit

The package ships no Chromium, WebUI, or Lit source files. Its HTML and CSS
layout used the Chromium checkout at revision d23a86d7 as a reference.
The Chromium BSD license applies to that upstream checkout. The PDF.js files
and adapted text layer rules above are the third-party code in this package.
