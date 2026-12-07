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

Stages 1 through 4 copy no Chromium or Lit source files. The toolbar/page layout is
a small plain HTML/CSS implementation informed by the Chromium checkout at
revision d23a86d7, rather than copied Chromium code. Thus no Chromium or Lit
file is shipped yet. If later work copies UI files or WebUI dependencies, add
each shipped file, its exact upstream path/revision, and its own license here
before packaging it.
