# PDFCraft review and SimpleView conversion plan

## What PDFCraft contributes

1. **Separate the viewer from document processing.** PDFCraft puts parsing,
   rendering, and export behind a session API. Its desktop and browser apps
   use a Rust engine, and its web app compiles the egui interface to WebAssembly.
   SimpleView can adopt that separation by adding a conversion worker beside
   its existing PDF.js adapter. [Architecture](https://github.com/storytold/pdfcraft/blob/main/docs/architecture.md)
   · [Engine API](https://github.com/storytold/pdfcraft/blob/main/crates/engine/README.md)
2. **Use a common document model for conversions.** PDFCraft's workspace
   identifies separate writers and a Word document model. Its PDF creation
   crate handles explicit page sizes and fonts. For SimpleView, a smaller
   shared model could represent headings, paragraphs, images, links, and
   chapter order. Each converter would translate that model into its own
   output format. [Cargo workspace](https://github.com/storytold/pdfcraft/blob/main/Cargo.toml)
   · [PDF creation](https://github.com/storytold/pdfcraft/blob/main/crates/create/README.md)
3. **Keep OCR separate.** PDFCraft treats scan recognition as its own job
   with word locations, confidence, and optional review. Its built-in
   recognizer has separately licensed models. SimpleView can defer OCR until
   basic conversion works and use image pages for scanned PDFs in the meantime.
   [OCR crate](https://github.com/storytold/pdfcraft/blob/main/crates/ocr/README.md)
4. **Verify results against real documents.** PDFCraft checks reading order
   against an independent extractor. For SimpleView, test prose, two columns,
   tables, scanned pages, different languages, and a large textbook. The
   public documentation reviewed here does not identify a PDF ↔ EPUB converter
   ready to reuse. [Project README](https://github.com/storytold/pdfcraft)
5. **Review licenses per component.** The workspace declares MIT or Apache
   2.0. Fonts, icons, vendored code, and OCR models have their own terms.
   A future import needs an exact revision, applicable license and notices,
   and attribution in SimpleView. This review uses PDFCraft as a reference.
   [License inventory](https://github.com/storytold/pdfcraft/blob/main/LICENSES.toml)
   · [Notice](https://github.com/storytold/pdfcraft/blob/main/NOTICE)

## Proposed implementation order

1. **Local conversion workspace.** Add a separate Convert page with a file
   picker, direction and output settings, progress, and Cancel. Read the
   selected file locally in a worker and save a new output file. Keep the
   viewer's PDF routing independent. Test cancellation and large file handling.
2. **PDF to fixed-layout EPUB.** Use PDF.js to render one page at a time.
   Package page images, XHTML, EPUB metadata, and a contents list using a
   local ZIP writer. This is the best first option for your engineering
   textbook because pages, equations, and diagrams keep their placement.
   An image-based EPUB does not provide selectable or reflowable text by
   default. Validate the package and compare rendered pages in EPUB readers.
   [EPUB 3.3](https://www.w3.org/TR/epub-33/)
3. **EPUB to PDF.** Start with EPUB files that are not DRM-protected. Read the
   package manifest and spine, resolve local assets, and preview sanitized
   chapter content. Use Chrome's **Save as PDF** first, with A4 and margin
   controls. A direct PDF download would need a separate PDF generation
   solution. Test chapter order, fonts, linked images, and page breaks.
4. **PDF to reflowable EPUB.** Add an experimental prose mode using PDF text
   positions and available structure. Infer paragraphs, headings, and reading
   order and show a preview before export. Treat columns, equations, tables,
   footnotes, and scans as separate quality cases. Add OCR only after testing
   its size, accuracy, and offline model packaging.

Keep all book processing local. Before supporting EPUB input, bound ZIP
expansion and reject archive path traversal. Strip scripts and event handlers
and block remote resource loading in the conversion preview. Preserve the
original file and avoid overwriting it.

## Word, JPEG, text editing, and signatures

| Request | PDFCraft source | Reuse in SimpleView |
| --- | --- | --- |
| PDF to Word | [Export crate](https://github.com/storytold/pdfcraft/blob/main/crates/export/src/lib.rs) builds DOCX from extracted content and infers layout. | A candidate for a bundled Rust-to-WASM worker. Test tables, formulas, fonts, and reading order. |
| Word to PDF | [Create crate](https://github.com/storytold/pdfcraft/blob/main/crates/create/README.md) delegates conversion to a local LibreOffice process. | The existing path requires a desktop companion and does not run in the browser build. |
| PDF to JPG | [Image exporter](https://github.com/storytold/pdfcraft/blob/main/crates/engine/src/export.rs) renders pages and encodes JPEG. | Candidate for a WASM wrapper. Check which rendering and encoding dependencies build for the browser. |
| JPG to PDF | [Create crate](https://github.com/storytold/pdfcraft/blob/main/crates/create/README.md) embeds JPEGs into new PDF pages. | Candidate for a WASM wrapper. Preserve EXIF orientation and test page sizing and DPI. |
| Edit existing text | [Edit crate](https://github.com/storytold/pdfcraft/blob/main/crates/edit/src/lib.rs) exposes block and line replacement. | A candidate with limitations. PDFCraft reports weaker coverage for existing text, especially CJK and right-to-left text. Test embedded fonts and reflow separately. |
| Signatures | [Sign crate](https://github.com/storytold/pdfcraft/blob/main/crates/sign/README.md) provides visible appearances and certificate signing. | Visible marks and cryptographic signing are separate features. The crate refuses RSA private-key signing in browser builds. |

The [web entry point](https://github.com/storytold/pdfcraft/blob/main/apps/pdfcraft-web/Cargo.toml)
builds the egui app with Trunk and WebAssembly. Reusing the engine logic would
require compiling and bundling selected Rust crates and adding a JavaScript
bridge. Start with JPG → PDF and PDF → JPG as the smallest integration test.
Pin the revision and audit the selected dependencies before bundling them.
