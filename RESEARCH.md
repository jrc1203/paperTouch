# PDF viewer extension research

Research date: 7 December 2026  
Chromium source snapshot inspected: d23a86d7  
Scope: source and documentation research only. No viewer or extension was built, installed, or runtime-tested.

## Executive summary

A custom extension can take over PDF navigation and render the PDF in an extension page. Chrome added a public PDF MIME-handler API in Chrome 151. It covers local file PDFs and web PDFs, gives the extension the response Chrome already received, and provides an API to hand a document back to Chrome's built-in viewer.

The copied Chromium viewer UI is not a self-contained web app. It is the front end to Chrome's private PDF plugin and browser-only APIs. A regular extension cannot load that native plugin or call the private APIs. Copying the UI can give a strong visual starting point, but the bridge and renderer need to be replaced. The practical route is a locally bundled PDF.js renderer with a port of the desired Chrome-like controls.

Paper and Night Paper modes are practical as per-page presentation layers. Smart Dark mode that changes text and paper while retaining embedded images in original colors is the hardest requirement. Applying a CSS filter to a whole PDF page also changes the images.

Verdict: feasible as a substantial extension project, with feature-by-feature parity rather than a drop-in copy of Chrome's built-in viewer. Reusing source UI is viable under its licenses, but it does not give access to Chrome's PDFium engine.

## 1. Sparse Chromium checkout and size

I created a shallow, blob-filtered sparse clone at:

**.research/chromium-src**

The checkout is pinned to Chromium source revision **d23a86d7**. It contains:

- **chrome/browser/resources/pdf** — viewer UI, TypeScript, HTML templates, and styles.
- **chrome/browser/pdf** and **components/pdf** — browser-side PDF integration and shared PDF code.
- **pdf** — plugin bridge and PDFium-facing glue.
- **ui/webui/resources** — shared Chromium WebUI components used by the viewer.
- **third_party/lit/v3_0** — the Lit dependency used by those components.
- **chrome/common/extensions/api** and **chrome/browser/extensions/api/pdf_viewer_private** — API definitions and permission restrictions relevant to the built-in viewer.

The checkout uses Git shallow mode and the **blob:none** partial-clone filter. Sparse checkout is enabled. At the time measured, the complete clone directory occupied about **54.55 MiB** by summed file sizes: about **27.64 MiB** of checked-out files plus **26.90 MiB** of Git metadata and fetched objects. Filesystem allocation and directory overhead are not included. This includes the selected WebUI resource tree, which is needed to inspect imports but is broader than the PDF folder alone.

The viewer's build file shows that Chromium runs WebUI generation and optimization steps and imports shared resources such as Lit, help-bubble components, common elements, JavaScript helpers, CSS, and images. A sparse checkout helps source inspection; it does not itself produce a runnable extension bundle.

## 2. How the built-in viewer communicates with its PDF engine

The source viewer has a toolbar, side navigation, dialogs, and a scrolling page area. PDF page content is supplied by an internal embed/plugin. The JavaScript controller sends messages to that plugin and receives replies or notifications. An internal wrapper also relays messages across the viewer's frame boundary. This is a private Chromium protocol, not a public extension API.

### Viewer to plugin requests and controls

The current controller defines these base message types:

- **displayAnnotations**, **getNamedDestination**, **getPageBoundingBox**, **getPasswordComplete**, **getSaveDataBlock**
- **getSelectedText**, **getSuggestedFileName**, **getThumbnail**, **highlightSearchTerms**, **highlightTextFragments**
- **loadPreviewPage**, **print**, **releaseSaveInBlockBuffers**, **resetPrintPreviewMode**
- **rotateClockwise**, **rotateCounterclockwise**, **save**, **saveAttachment**, **selectAll**
- **setBackgroundColor**, **setPresentationMode**, **setTwoUpView**, **stopScrolling**, **viewport**
- **focus** is also part of the JavaScript controller's request union; it is a focus/bridge control rather than one of the PDFium message handlers.

Two of these are for Chrome's print-preview integration: **loadPreviewPage** and **resetPrintPreviewMode**.

When Chromium builds its optional Ink2 annotation feature, the UI adds:

- **annotationRedo**, **annotationUndo**, **deleteTextAnnotation**, **editTextAnnotation**, **finishTextAnnotation**
- **getAllTextAnnotations**, **getAnnotationBrush**, **setAnnotationBrush**, **setAnnotationMode**
- **startSignatureStroke**, **continueSignatureStroke**, **finishSignatureStroke**

Most request/reply calls carry a message ID so the controller can match an asynchronous response. The base reply types are **getSelectedTextReply**, **getThumbnailReply**, **getPageBoundingBoxReply**, **getNamedDestinationReply**, **getSuggestedFileNameReply**, and **saveAttachmentReply**. With Ink2 enabled, the extra replies are **continueSignatureStrokeReply**, **finishSignatureStrokeReply**, **getAllTextAnnotationsReply**, **getAnnotationBrushReply**, and **startSignatureStrokeReply**.

Saving also uses token-based messages instead of only the request/reply pattern: **saveData**, **saveDataBlock**, and **consumeSaveToken**.

### Plugin to viewer notifications

The viewer handles these engine notifications:

- **attachments**, **beep**, **bookmarks**, **documentDimensions**, **documentFocusChanged**
- **email**, **executedEditCommand**, **finishInkStroke**, **formFocusChange**, **getPassword**
- **loadProgress**, **metadata**, **navigate**, **rendererPreferencesUpdated**
- **sendClickEvent**, **sendKeyEvent**, **setIsEditing**, **setHasSearchifyText**, **showSearchifyInProgress**
- **startInkStroke**, **startedFindInPage**, **touchSelectionOccurred**, **updateThumbnail**

Ink notifications and thumbnail updates are conditional on the Ink2 build feature. **printPreviewLoaded** is specific to print preview.

The controller separately consumes viewport, navigation, gesture, and save transport messages: **ackScrollToRemote**, **consumeSaveToken**, **gesture**, **goToPage**, **navigateToDestination**, **saveData**, **saveDataBlock**, **scrollBy**, **setScrollPosition**, **setSmoothScrolling**, **swipe**, and **syncScrollFromRemote**. The internal frame wrapper adds the handshake/size/remote-scroll names **connect**, **updateSize**, and **syncScrollToRemote**. Some names overlap because the wrapper forwards messages between frames and the plugin.

There is also a separate viewer-to-embedder scripting channel with names such as **initialize**, **resetPrintPreviewMode**, **loadPreviewPage**, **hideToolbar**, **darkModeChanged**, **selectAll**, **getSelectedText**, **print**, and **sendKeyEvent**. These are host/integration messages, not all direct PDFium plugin requests.

### Why this protocol cannot simply be copied

The bridge expects Chrome's internal PDF plugin, browser-provided stream information, a special frame relationship, and privileged API access. The plugin glue calls into Chromium's PDFium engine for rendering, text selection, search, metadata, page sizes, printing, saving, annotations, and navigation. A regular extension cannot construct that internal plugin or invoke its private API.

A copied UI therefore needs a new engine adapter. With PDF.js, the adapter would translate UI actions into PDF.js operations and emit equivalent UI events. Every existing Chromium controller call cannot be assumed to map one-to-one.

## 3. Viewer features: UI work versus engine work

“UI” below means the controls and layout can be drawn in HTML/CSS. “Engine” means the feature needs PDF parsing, page rendering, content information, or browser integration. Most complete features need both.

| Feature | UI part | Engine or browser part |
|---|---|---|
| Toolbar and dialogs | Buttons, menus, fields, labels, visual states | Values such as page count, zoom bounds, loading state, and enabled actions come from the document or host |
| Page navigation | Page-number field, next/previous controls | Page count, page geometry, destination lookup, scrolling to the right coordinates |
| Thumbnails | Sidebar list, selection outline, scrolling | Render thumbnail images and update them after edits |
| Table of contents/bookmarks | Tree and click handling | Parse outlines and resolve named destinations/page coordinates |
| Search | Search bar and result navigation UI | Extract/index text, find matches, report hit count/current match, scroll and highlight results |
| Text selection | Cursor/selection styling | Extract text, map glyphs to coordinates, support copy and form-field focus |
| Zoom | Buttons, input, fit menu | Recalculate layout, scale/rerender pages, preserve the correct scroll point |
| Fit width/page | Menu and selected state | Compute zoom from page dimensions and viewport size |
| Two-page view | Toggle and layout preference | Pair pages and recalculate page positions/layout |
| Rotate | Buttons and state | Rotate page content, dimensions, thumbnails, and print output |
| Print | Button and print dialog handoff | Generate/submit printable pages and preserve form/annotation changes |
| Download/save | Button, filename prompt, progress state | Return original or edited PDF bytes and attachments; browser performs file saving |
| Presentation mode | Fullscreen UI and toolbar behavior | Coordinate page layout, navigation, gestures, and zoom behavior |
| Password prompt | Dialog and validation display | Attempt document decryption and report success/failure |
| Attachments | Attachment panel and save action | Parse embedded files and provide their bytes |
| Annotations | Tools, color/size controls, panels | Place/edit marks in PDF coordinates, undo/redo, serialize edits into the saved PDF |
| Keyboard shortcuts | Listen for keys and trigger actions | The target action often needs PDF state or engine work; event forwarding is needed for keys inside the rendered content |

Some verified current Chromium shortcuts include Ctrl/Command+A for select all, Ctrl+[ and Ctrl+] for rotate, Ctrl+\ for fit toggle, and page/arrow/space keys for navigation or scrolling. Ink2 builds add undo/redo shortcuts. The exact shortcuts and modifier meaning vary by operating system and build options. Browser-level Ctrl+F, Ctrl+P, and related host behavior should be tested separately from viewer-owned handlers.

## 4. What must change to run the UI in an extension page

The source is a Chromium WebUI, not a portable static page. A port needs to:

1. **Bundle or replace shared imports.** The UI imports chrome://resources modules for Lit, Chromium elements, help bubbles, assertions, load-time strings, common utilities, CSS, and images. An extension page cannot resolve the internal chrome://resources origin. Copy only the needed resources, rewrite imports to extension-relative paths, and preserve each dependency's license.
2. **Replace generated WebUI output.** Chromium's GN build runs WebUI generation and optimization, processes conditional template blocks, wraps HTML templates, and injects localized strings. The extension needs its own static HTML, normal JavaScript modules, and explicit string data. This is a packaging task even if the product source remains plain JS/HTML/CSS.
3. **Replace private browser APIs.** The built-in component manifest uses chrome.pdfViewerPrivate, resourcesPrivate, internal content settings, internal host permissions, and an extension ID reserved for Chrome's PDF Viewer. The permission metadata marks pdfViewerPrivate as component-only and allowlists the built-in viewer. Those APIs cannot be requested by a normal extension.
4. **Replace the native PDF plugin and bridge.** The Chromium embed plus PDFium plugin is the renderer. A public extension page cannot load that built-in plugin as a reusable component. It must bundle another PDF renderer and adapt each toolbar/sidebar operation.
5. **Replace browser services.** Zoom synchronization, tab navigation, file saving, print handoff, metrics, content settings, and native fullscreen behaviors use browser-side services. The extension must implement or simplify those behaviors using public extension/web APIs.
6. **Recreate language and accessibility details.** The source relies on Chromium localization, keyboard conventions, screen-reader semantics, and internal focus behavior. These need to be retained or deliberately reimplemented during the port.

This means “copy the viewer UI” can preserve its appearance and much of its interaction model, but cannot preserve the private plugin execution path.

## 5. Paper and Smart Dark mode feasibility

- **Paper with grain:** feasible. Put the paper texture/background on each PDF page element, not in a viewport-fixed overlay. Derive a stable texture seed from the page number so each page looks slightly different while the marks stay attached to that page during scroll, zoom, and two-page layout. Keep the texture layer pointer-transparent. Light grain and a per-page edge/shadow treatment can suggest old paper without changing page geometry or obstructing text selection.
- **Night Paper:** feasible using a dark warm page color and light text colors. This can be a controlled renderer theme or a per-page presentation layer, depending on the PDF.js render structure.
- **Smart Dark, preserving image colors:** high risk. A whole-page CSS inversion flips embedded photographs, charts, and colored art. In a canvas renderer, pixels for text, vector shapes, and images are composited together. PDF.js exposes operations while rendering, so a prototype could selectively treat some operations, but reliably classifying text/background/vector artwork versus photographs is a renderer-level feature with many edge cases. Text-layer spans alone do not solve it: the text layer supports selection/accessibility, while the visible glyphs are already painted into the PDF page canvas. Treat image preservation as an experimental stage with a clear fallback; do not promise perfect results until tested on a varied PDF corpus.

## 6. Opening local and web PDFs in Manifest V3

Chrome's public chrome.mimeHandler API is the direct interception path in Chrome 151 and newer. The extension manifest registers application/pdf with a handler page such as viewer.html. Chrome then loads that page for top-level PDF navigations and, if requested with can_embed: true, PDF documents in embed/object/iframe contexts.

The handler page calls chrome.mimeHandler.getStreamInfo(), then fetches the supplied streamUrl exactly once from the extension origin and reads the response bytes for the renderer. It also receives the original URL, MIME type, response headers, embedded flag, and tab ID. This works for local file:/// PDFs without the user enabling “Allow access to file URLs,” as well as ordinary web PDFs. The original PDF URL stays in Chrome's address bar. This mechanism handles PDF documents, not PDF-looking URLs whose server does not serve them as PDFs or PDF files loaded as ordinary inline image/subresources.

For fallback, the handler can call chrome.mimeHandler.abortAndFallbackToNativeHandler() when it cannot render a document. Chrome tears down the extension handler and hands the buffered document to its built-in PDF viewer. If Chrome has not finished receiving the response, a fallback can require reloading; that can fail for one-time URLs or POST responses. The handler should read the provided stream fully before deciding to fall back. A separate enable/disable control can let the user choose whether the extension handles PDFs at all.

On Chrome versions before 151, the manifest declaration does not register a public handler, so PDFs continue to open in Chrome's built-in viewer. Avoid older webRequest redirect workarounds as the primary plan: they have difficulty preserving local-file, POST, and single-use response behavior.

No broad web host permission is needed just to receive the MIME stream. The extension must still package its renderer and viewer files locally. Runtime network access is not needed for PDF rendering.

## 7. Licences and notices

- Chromium's top-level source license is BSD 3-Clause. For copied source, keep the existing copyright and license headers. Include the Chromium BSD 3-Clause license text and its disclaimer in the extension's third-party notices or documentation. Do not use Google or contributor names to endorse the extension.
- PDF.js is Apache License 2.0. If included, keep the Apache license text, required copyright/attribution notices, and any upstream NOTICE file that applies. Mark files that you changed. Keep PDF.js attribution visible in the bundled notices.
- Chromium is a source tree with third-party components; the top-level BSD license does not cover every dependency. The selected Lit and Chromium WebUI resources need a file-by-file or generated third-party license inventory before redistribution. Do not assume a copied resource inherits Chromium's top-level license.
- Keep a record of the exact upstream revision and dependency versions. When updating Chromium UI or PDF.js later, refresh the notices for the files actually shipped.

This is a practical notice checklist, not legal advice.

## 8. Feasibility, risks, and staged plan

### Verdict

A custom extension viewer that opens PDFs automatically and looks close to Chrome's viewer is feasible. The public MIME handler solves the “how does a PDF get into an extension page?” question, including local files and native fallback on supported Chrome versions.

The largest project cost is the viewer engine and the UI-to-engine adapter. Chromium's front end is coupled to a private plugin bridge. Using PDF.js locally avoids writing a PDF parser and renderer, while still allowing a no-network runtime. If “no external libraries” remains a requirement, there is no practical extension-accessible path to reuse Chrome's private PDFium plugin; implementing PDF parsing and rendering from scratch makes the project impractical.

A close visual match is realistic. Exact behavior across every built-in Chrome feature is not a realistic first milestone. Smart Dark with unchanged image colors is the least certain feature.

### Proposed stages and a test for each

1. **Lock the source and notices.** Record the Chromium revision and the exact Chromium UI/shared files to reuse; list each packaged dependency and license.  
   **Test:** every copied file maps to an upstream path and a recorded license; a clean package contains no unexplained dependencies.
2. **Prove PDF routing before porting the UI.** Create the smallest MV3 MIME-handler proof page that reads the stream and reports its metadata.  
   **Test:** open a local PDF, a standard HTTPS PDF, and an embedded PDF; confirm original URL/title behavior, one-time stream consumption, and expected handling when MIME type is not PDF.
3. **Prove native fallback.** Force the handler to reject a valid PDF and an invalid PDF.  
   **Test:** after the stream is fully read, each rejected document opens in Chrome's built-in viewer. Separately check the documented caveat for an unfinished stream and a single-use/POST response.
4. **Integrate a locally bundled PDF.js engine.** Render a basic page without copying Chrome UI yet.  
   **Test:** render text, image, vector, scanned, multipage, large, and password-protected sample PDFs; check that no runtime request leaves the extension.
5. **Port the Chrome-like frame and controls.** Add toolbar, page field, sidebar, thumbnails, outline, zoom/fit, two-page mode, rotate, and navigation with an adapter.  
   **Test:** exercise each control at different zooms, page sizes, and scroll positions; verify keyboard navigation and text selection still work.
6. **Add search, links, attachments, print, and save.** Implement one feature at a time over the renderer adapter.  
   **Test:** verify text matches and result navigation, internal/external links, attachment extraction, print output, and original/edited file downloads against known sample documents.
7. **Add form and annotation behavior.** Decide the exact supported form fields and annotation types before promising parity.  
   **Test:** enter and save form data; create/edit/delete annotations; close and reopen the saved PDF and compare the persisted result.
8. **Add Paper and Night Paper as page-attached effects.** Use static per-page texture seeds and keep overlays within each page.  
   **Test:** scroll continuously, zoom, use two-page view, resize, and compare repeated visits to the same page; verify texture stays on its page and never intercepts selection/clicks.
9. **Prototype Smart Dark separately.** Start with a small corpus and renderer-level operation separation.  
   **Test:** compare black text on white paper, colored diagrams, grayscale scans, and photographs. Record which content types preserve image colors and provide an explicit non-smart dark fallback for failures.
10. **Run browser regression and distribution checks.** Test current Chrome and the oldest supported Chrome version, local and remote PDFs, accessibility, and permissions.  
    **Test:** verify MIME routing, Chrome fallback, print, download, keyboard shortcuts, file handling, no network dependency, extension notices, and the no-build-tools packaging workflow.

## Source references

The sparse checkout was inspected at Chromium revision d23a86d7. These links point to the corresponding upstream source areas:

- [Chromium PDF viewer page template](https://github.com/chromium/chromium/blob/d23a86d7/chrome/browser/resources/pdf/pdf_viewer.html)
- [Chromium PDF viewer controller/UI](https://github.com/chromium/chromium/blob/d23a86d7/chrome/browser/resources/pdf/pdf_viewer.ts)
- [Chromium plugin message controller](https://github.com/chromium/chromium/blob/d23a86d7/chrome/browser/resources/pdf/controller.ts)
- [Chromium internal plugin frame wrapper](https://github.com/chromium/chromium/blob/d23a86d7/chrome/browser/resources/pdf/pdf_internal_plugin_wrapper.ts)
- [Chromium PDF WebUI build target](https://github.com/chromium/chromium/blob/d23a86d7/chrome/browser/resources/pdf/BUILD.gn)
- [PDFium-facing WebPlugin glue](https://github.com/chromium/chromium/blob/d23a86d7/pdf/pdf_view_web_plugin.cc)
- [PDF Ink2 message implementation](https://github.com/chromium/chromium/blob/d23a86d7/pdf/pdf_ink_module.cc)
- [Built-in PDF viewer component manifest](https://github.com/chromium/chromium/blob/d23a86d7/chrome/browser/resources/pdf/manifest.json)
- [Private API permission allowlist](https://github.com/chromium/chromium/blob/d23a86d7/chrome/common/extensions/api/_permission_features.json)
- [Private PDF viewer API definition](https://github.com/chromium/chromium/blob/d23a86d7/chrome/common/extensions/api/pdf_viewer_private.idl)
- [Chrome MIME handler API guide](https://developer.chrome.com/docs/extensions/reference/api/mimeHandler)
- [Chromium license](https://github.com/chromium/chromium/blob/main/LICENSE)
- [PDF.js license](https://github.com/mozilla/pdf.js/blob/master/LICENSE)
- [PDF.js getting started and generic viewer](https://mozilla.github.io/pdf.js/getting_started/)
- [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)

