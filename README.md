# ρaperτouch

![ρaperτouch icon](pdf-viewer-extension/icons/rho-tau-48.png)

Read and annotate PDFs and webpages in Chrome. Switch to paper textures or a dark theme, mark passages, and save a copy.

## ⬇ Download and install

1. On GitHub, select **Code → Download ZIP** and extract the downloaded folder. If the repository is private, sign in to GitHub first.
2. In **Chrome 151 or newer**, open `chrome://extensions` and turn on **Developer mode**.
3. Select **Load unpacked** and choose the **`pdf-viewer-extension`** folder inside the extracted project. That folder contains `manifest.json`.
4. Open Chrome’s 🧩 **Extensions** menu and pin **ρaperτouch** for quick access.

## 📄 Read a PDF

Open a PDF in Chrome. Use the viewer toolbar for reading modes, find, and markup. The sketch button opens the annotation controls. The save button in that tray saves a separate annotated PDF.

## 🌙 Theme a webpage

Open a regular webpage and click **ρaperτouch** in Chrome’s toolbar.

- **Paper** adds adjustable warmth and grain. **Super Night** darkens the page.
- **Dark** uses Dark Reader’s dynamic theming engine. Expand **Dark settings** for brightness, contrast, sepia, grayscale, dark or light appearance, colors, font, and system appearance.
- Dark follows the system appearance on regular webpages. A mode chosen from the popup applies to the current page until you navigate.
- **Customize this site only** saves a separate set of controls. **Apply automatically on this site** remembers Dark for that site. Use **Follow system dark mode** if you want the site to stay light when the system is light.
- **Show markup toolbar** opens the pen, highlighter, note, eraser, and laser. Use the tray’s **Save** menu for a visible PNG or full-page PDF.

## 🔄 Update on any computer

Download the latest **`main`** source from GitHub, or run `git pull --ff-only` if you cloned it. Update the same unpacked folder, then open `chrome://extensions`, click **Reload** on ρaperτouch’s card, and reopen the tabs you want to use.

Dark Reader’s Dynamic site rules are bundled with the extension. Upstream
updates the rules as websites change. For maintenance, choose a reviewed
[upstream fixes commit](https://github.com/darkreader/darkreader/commits/main/src/config/dynamic-theme-fixes.config),
run `python scripts/update-dark-reader-fixes.py <full-commit-sha>`, and test
affected sites before committing the regenerated rules. Keep the engine
version and its local changes under review when updating the engine itself.

## Credits

Created by **Joydeep Roy Chowdhury (JoyRC)**.

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) renders PDFs and their text layer.
- [Dark Reader](https://github.com/darkreader/darkreader) powers the dynamic webpage theme.
- [Chromium](https://github.com/chromium/chromium) served as a reference for PDF viewer behavior and layout.

See the [third-party notices](pdf-viewer-extension/THIRD_PARTY_NOTICES.md) for versions and licenses.
