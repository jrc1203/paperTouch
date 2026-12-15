# ρaperτouch

![ρaperτouch icon](pdf-viewer-extension/icons/rho-tau-48.png)

Read and annotate PDFs and webpages in Chrome. Switch to paper textures or a dark theme, mark passages, and save a copy.

## ⬇ Download and install

1. On GitHub, select **Code → Download ZIP** and extract the downloaded folder.
2. In **Chrome 151 or newer**, open `chrome://extensions` and turn on **Developer mode**.
3. Select **Load unpacked** and choose the **`pdf-viewer-extension`** folder inside the extracted project. That folder contains `manifest.json`.
4. Open Chrome’s 🧩 **Extensions** menu and pin **ρaperτouch** for quick access.

![Chrome Extensions with Developer mode on and Load unpacked visible](images/install.png)

On first install, ρaperτouch opens a six-step guided tour. To replay it, click the extension’s gear icon and choose **Take the guided tour** on the Settings page.

![The guided tour pointing to the Paper mode practice button](images/guided-tour.png)

## 🔄 Update on any computer

1. Open the extension popup and click **Settings**. Under **Updates**, choose the same folder you loaded in Chrome and allow write access if prompted.
2. Choose a local reminder or turn on **Check GitHub every week**. The weekly check is off by default. A confirmed update shows a badge and an **Update available** link in the popup. **Check for updates** remains available for a manual check.
3. If a newer version is available, click **Install now**. Save any open annotations, then reload the extension in `chrome://extensions` or restart Chrome. Saved preferences stay with the same installation.

If Chrome blocks folder access, use **Download manually** and copy the
files into the existing unpacked folder before reloading. Git users can
also run `git pull --ff-only` from their checkout.

![The Updates section asking for permission before connecting to GitHub](images/updates.png)

## What you can do

In **Settings → Text selection**, choose **Black**, **Red**, or **Chrome default** for selected text on webpages and PDFs.

![A warm, textured PDF page with a yellow highlight and annotation tools](images/pdf-annotations.png)

## 📄 Read a PDF

Open a PDF in Chrome. Click the pinned ρaperτouch icon to choose a PDF reading mode or adjust Paper presets and settings. Use the viewer toolbar for find and markup. The sketch button opens the annotation controls. The save button in that tray saves a separate annotated PDF.

## 🌙 Theme a webpage

Open a regular webpage and click **ρaperτouch** in Chrome’s toolbar.

- **Paper** adds adjustable warmth and grain. **Inverted** reverses the page colors.
- **Dark** uses Dark Reader’s dynamic theming engine. Expand **Dark settings** for brightness, contrast, sepia, grayscale, dark or light appearance, colors, font, and system appearance.
- Switch **On** to apply your selected reading mode across regular webpages. Switch **Off** to pause webpage theming and keep your selection. Click the site name to exclude that website or restore the global mode there. Dark leaves detected native dark themes alone.
- **Show markup toolbar** opens the pen, highlighter, note, eraser, and laser. Use the tray’s **Save** menu for a visible PNG or full-page PDF.

## Maintainer notes

To make an update available, push the finished commit to **main** and
tag that commit with the exact manifest version, for example `v0.1.45`.
The updater reads public tags and downloads files from the selected commit.
Add an entry for each new version in `pdf-viewer-extension/whats-new.js` before tagging. After an upgrade, **What’s new** opens with the changes since the previous version. It is also available from Settings.

Dark Reader’s Dynamic site rules are bundled with the extension. Upstream
updates the rules as websites change. For maintenance, choose a reviewed
[upstream fixes commit](https://github.com/darkreader/darkreader/commits/main/src/config/dynamic-theme-fixes.config),
run `python scripts/update-dark-reader-fixes.py <full-commit-sha>`, and test
affected sites before committing the regenerated rules. Keep the engine
version and its local changes under review when updating the engine itself.

## Credits

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) renders PDFs and their text layer.
- [Dark Reader](https://github.com/darkreader/darkreader) powers the dynamic webpage theme.
- [Chromium](https://github.com/chromium/chromium) served as a reference for PDF viewer behavior and layout.
- Lovely CODEX by OpenAI (SOL).

See the [third-party notices](pdf-viewer-extension/THIRD_PARTY_NOTICES.md) for versions and licenses.
