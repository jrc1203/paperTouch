# paperTouch

Created by **Joydeep Roy Chowdhury (JoyRC)**.
[GitHub](https://github.com/jrc1203) · [LinkedIn](https://www.linkedin.com/in/joyrc123)
· [Email](mailto:jrc123official@gmail.com)

First-party code is licensed under MIT. Bundled PDF.js retains its Apache-2.0
license and notices. See the [privacy policy](../PRIVACY.md),
[security review](../SECURITY.md), and [installation guide](../README.md).

This unpacked Chrome extension opens PDFs in a local PDF.js viewer with
Normal, Paper, Night Paper, and Smart Dark modes.

## Install

1. Use Chrome 151 or newer. Open `chrome://extensions`.
2. Turn on **Developer mode** in the upper right.
3. Click **Load unpacked** and choose the `pdf-viewer-extension` folder that
   contains `manifest.json`.
4. Open a local PDF or navigate to a web PDF served as `application/pdf`.
   The original PDF URL remains in the address bar. Use **Open in Chrome
   Viewer** to hand the current PDF back to the built-in viewer.
5. After updating the folder, click **Reload** on the extension card and
   reopen the PDF.

No build command is required. Keep `vendor/pdfjs` and the notices with the
extension folder when copying it to another computer. Chrome uses the
`downloads` permission to save the original file and `storage` to remember
reading preferences and progress.

## Reading controls

- Open **⋮ → Book turns** for animated Left and Right Arrow navigation.
  Book turns are available in single-page view.
- Open the sketch icon to show the annotation panel on the right. Select
  Highlighter before dragging over text.
  Draw with the pen, place a note, or select Delete and click a mark.
  Turn on **⋮ → Restore annotation drafts** if you want unsaved edits to
  return after reopening a PDF. This is off by default and uses extension
  storage. Click **Save PDF** in the reminder to
  download a separate annotated copy. Notes export as PDF text annotations.
- **100%** uses a 300-pixels-per-inch viewing scale. An A4 page is about
  2480 × 3508 pixels at this scale. The fit button cycles through manual
  zoom, Fit Width, and Fit Page.
  Print preparation has its own resolution and memory limits.
- In **Present**, scroll down to hide the floating toolbar. Scroll up or
  move the pointer to the top edge to bring it back. The laser works in
  both views. Drag to draw a temporary trail that holds for about two seconds,
  then softly pulses and fades.
- Click **Find** to open or close its compact panel below the toolbar.

- Click the floating button or press **Alt+P** to cycle reading modes.
- Open **More viewer options → Paper settings** to adjust tint, grain, age
  marks, edge nicks, scorched edges, and folded corners. Wear varies by
  page and stays in place when you scroll or reopen the book.
  **Reset to defaults** restores all six values.
  Changes preview live and are saved when the slider change is committed.
- The extension remembers the page, zoom or fit choice, and spread layout
  for each PDF URL. Paper settings and reading mode apply across PDFs.
- Smart Dark gently dims scans and some complex pages. When text overlaps
  a preserved image region, that text can retain its original color.

## Test in Chrome

1. Open a PDF, jump to a later page, choose a fit option or enter a zoom
   percentage, and reopen it. Repeat with a second PDF to check that the
   two positions are saved separately.
2. Enable Paper and move both sliders. Set each to zero briefly to check
   that its effect disappears. Reload to check the saved values.
3. Open DevTools for a local PDF, select **Network**, clear the log, then
   reload. Scroll, search, and switch modes. The viewer uses packaged
   resources and Chrome's browser-provided PDF stream. A web PDF's initial
   navigation still loads from its source, and clicking an external PDF
   link can navigate to the linked site.
4. Try Download and **Open in Chrome Viewer**. For printing a section, use
   **Print** and enter its first and last PDF page numbers before opening
   preview. The preview contains only the selected pages. Preparing an
   entire large PDF can take time.

See [architecture.md](architecture.md) for engine extension points and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for source and license details.
## Webpage controls

On a regular webpage, open paperTouch from Chrome's **Extensions** menu.
Choose **Paper**, **Super Night**, or **Dark**. Under **Paper settings**,
adjust warmth and grain. Under **Dark settings**, adjust the dynamic theme
and choose whether it should apply automatically to this site.
Turn on **Show markup toolbar** to use Laser, Pen, Highlighter,
or Eraser. Press **Esc** to release the active tool.

Open the markup toolbar's **Save** menu and choose **Save visible PNG** for
the viewport, or **Save full-page PDF** for the scrollable document. Select
**Include laser marks** if you want the temporary strokes in that export.
Keep the webpage active during capture. The PDF contains
one image per captured section, including marks outside the original viewport.
Fixed headers may repeat. Pages that change size while scrolling or exceed
60 screens or 48 MB of images may need visible PNG captures instead. On-page
marks are cleared on reload or navigation.
