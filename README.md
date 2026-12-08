# PDF Reading Modes

**paperTouch** is the current extension by **Joydeep Roy Chowdhury (JoyRC)**.
Start with its [README](pdf-viewer-extension/README.md). This root README
describes the earlier overlay prototype.

A small Manifest V3 Chrome extension that adds Normal, Paper, and Dark modes to Chrome's built-in PDF viewer. It does not replace the PDF viewer or handle PDF files itself.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** in the top-right corner.
3. Select **Load unpacked**.
4. Choose this extension folder (the folder containing `manifest.json`).
5. Open or reload a PDF. Use the floating N/P/D button or **Alt+P** to cycle modes. Click the extension toolbar icon to open paper settings.

For local PDFs, turn on **Allow access to file URLs** for this extension on `chrome://extensions`.

## Files

- `manifest.json`: Declares the extension, permissions, content script, toolbar action, and Alt+P command.
- `content.js`: Detects PDF pages, creates the button and paper overlay, applies modes, and remembers the selected mode.
- `content.css`: Styles the floating button and non-interactive overlay.
- `background.js`: Sends the Alt+P command to the active PDF tab.
- `popup.html`, `popup.css`, `popup.js`: Provide the toolbar settings panel for paper tone, warmth, grain, age variation, and soft edge wear.
- `icons/`: Toolbar PNG icons at 16, 48, and 128 pixels.

## Paper settings

Open the extension toolbar button to adjust the paper tone, warmth, grain, age variation, and soft edge wear. Changes save automatically and update open PDF tabs. The grain is generated inline with SVG `feTurbulence`; its seed and mottled staining shift as the document scrolls. There are no downloaded assets or network requests. The code keeps default values at the top of `content.js`. If the browser lacks `mix-blend-mode`, Paper mode falls back to a sepia filter plus grain.

The page overlay starts below 56 px and, when Chrome exposes an `<embed>`, is bounded to that PDF element so Dark mode avoids inverting the surrounding viewer controls. The paper texture combines fine noise, mottled aging, soft edge shading, and slow stain drift. Its texture seed changes as the PDF scrolls; Chrome's embedded viewer does not expose a stable page-by-page styling API, so this is a visual approximation across the reading surface.

## Manual test checklist

Run these checks in Chrome after loading the unpacked extension:

- [ ] Open a regular web page: no button or page changes should appear.
- [ ] Open a PDF: the button should show N, then cycle N → P → D → N.
- [ ] Confirm Paper mode has a warm, varied paper texture; adjust settings from the extension toolbar popup.
- [ ] Confirm Dark mode inverts the PDF content and returns cleanly to Normal.
- [ ] Click and drag to select text, scroll, search, zoom, rotate, print, download, and use thumbnails/annotations in the built-in viewer.
- [ ] Click the toolbar icon to open settings; press Alt+P to cycle modes.
- [ ] Select a mode, open another PDF, and confirm the saved mode is applied.
- [ ] Repeat with a local PDF after enabling **Allow access to file URLs**.

Dark mode uses a white `difference` overlay so it still affects Chrome's rendered PDF surface when CSS filters on the PDF embed are ignored. The overlay starts below the PDF toolbar and does not intercept input. PDF viewer internals are controlled by Chrome and are not exposed as a stable extension API, so check rendering in the Chrome build you use.
