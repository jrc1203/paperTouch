# Viewer architecture

The UI depends on a document engine interface, not on a specific PDF library.
The first implementation is PDF.js; a future EPUB engine can implement the
same interface without changing toolbar or page-list code.

## DocumentEngine

- `load(data, options)` — parse bytes and return document metadata.
- `getPageCount()` — return the total number of pages.
- `getPageSize(pageNumber, scale, rotation)` — return rendered dimensions.
- `renderPage(pageNumber, canvas, options)` — draw one page into a canvas.
- `renderThumbnail(pageNumber, canvas, options)` — draw a small page preview.
- `getOutline()` — return a tree of labels and destinations.
- `getPageLinks(pageNumber, options)` — return positioned links and page targets.
- `search(query)` — return page and match locations.
- `renderTextLayer(pageNumber, container, options)` — create selectable text.
- `getMetadata()` — return title, author, dates, and related document fields.
- `destroy()` — cancel tasks and release document resources.

PDF.js page numbers are one-based in this adapter. Later UI stages should use
the interface above and keep PDF.js-specific objects inside the adapter.

Stage 1 implements loading, page count, dimensions, canvas rendering, metadata,
and cleanup. Stage 2 adds zoom and rotation. Stage 3 implements outlines,
links, thumbnails, search, and a selectable text layer through this interface.
The viewer code uses only DocumentEngine methods and does not import PDF.js.
Stage 4 adds printing from page canvases, downloading the buffered original,
presentation mode, and a two-page layout. Downloads use Chrome's downloads API
so the original filename and bytes reach Chrome's download manager. The print
scale adapts to document length to keep total raster memory bounded, and pages
render in small batches to avoid a long serial wait before the print dialog
opens.

Search returns page numbers and character ranges within text items. The viewer
measures those ranges in the same text layer used for selection. A page jump
starts rendering at its destination. Leaving a page cancels its work and
releases its canvas. Page, text, or link errors during reading stay in the
extension. Native fallback is available for documents that fail to open and
through the toolbar button.

Stage 5 keeps reading modes in the viewer layer. The mode lives on the document
root and is saved in `chrome.storage.local`. Paper uses an isolated multiply
tint and a seeded SVG texture on each page. Lazy rendering creates and releases
the texture with the canvas. Night Paper dims the canvas with a sepia filter.
Print media rules omit both effects.

Stage 6 adds Smart Dark. The PDF.js adapter inspects paint operators and maps
image regions to backing canvas pixels. The viewer preserves those regions
from the original canvas and caches processed canvases by page, scale, and
rotation. The cache is limited to 8 million pixels and 48 entries. Scans and
operations that cannot be mapped reliably use gentle dimming. Night Paper
remains available in the mode cycle for pages that need a different treatment.
The original canvas remains available for mode changes and printing.

Stage 7 saves the page, zoom, fit choice, and spread layout under a hash of the
original PDF URL with its fragment removed. Paper control values are global
preferences and update CSS custom properties. Both use extension-local
storage. Changing engines should leave reading preferences and controls
independent of document parsing.

To add EPUB support, register a separate document entry point and implement
the DocumentEngine methods for EPUB. The engine should provide stable
locations or map them to page numbers for navigation, search, and restore.
Keep EPUB reflow and resource resolution inside that adapter. Gate PDF-specific
features such as rotation and image operator analysis on engine capabilities.
