<div align="center">

<img src="pdf-viewer-extension/icons/rho-tau-128.png" width="72" alt="">

# ρaperτouch

Read PDFs and websites on a paper-like background. Highlight a sentence, draw in the margins and save a copy.

**[Download ZIP](https://github.com/jrc1203/paperTouch/archive/refs/heads/main.zip)** · [Install](#install) · [Update](#update) · [Explore the tools](#features)

**[Watch or download the 42-second installation video](https://github.com/jrc1203/paperTouch/raw/refs/heads/main/images/install.mp4)** · Chrome on Windows · Silent with captions

[![Animated walkthrough of downloading, extracting, loading and pinning paperTouch, then highlighting a webpage](images/install-guide.gif)](https://github.com/jrc1203/paperTouch/raw/refs/heads/main/images/install.mp4)

</div>

<a id="install"></a>
## Install in Chrome

Use **Chrome 151 or newer on a computer**. You only need to do this once.

### 1. Download the ZIP

Click **Download ZIP** above. Or scroll to the top of [this repository](https://github.com/jrc1203/paperTouch), click the green **Code** button and choose **Download ZIP** at the bottom of the menu.

![GitHub Code menu with Download ZIP at the bottom](images/github.png)

### 2. Unpack the download

**Windows** — Open Downloads, right-click `paperTouch-main.zip`, choose **Extract All…**, pick a permanent location such as Documents and click **Extract**.

**Mac** — Double-click the ZIP in Finder. Move the extracted folder to Documents.

Open the extracted folder until you see **pdf-viewer-extension**. Keep this folder in place. Chrome reads the extension from here every time you use it.

![Folder diagram from the downloaded ZIP to pdf-viewer-extension and its manifest](images/extract.svg)

### 3. Open Chrome’s Extensions page

Open a new tab. Copy the line below, paste it into the **address bar at the top** and press Enter.

```text
chrome://extensions
```

Find **Developer mode** in the top-right corner.

![Chrome’s Extensions page before turning on Developer mode](images/open.png)

### 4. Turn on Developer mode and click Load unpacked

Flip the switch on the right. A new row appears. Click **Load unpacked** on the left.

![Developer mode on with Load unpacked at the far left](images/load.png)

In the folder window, open the extracted **paperTouch-main** folder. Select **pdf-viewer-extension** and click **Select Folder** or **Open**.

> **“Manifest file is missing”?** You may be one folder too high. Choose the folder that contains `manifest.json` directly. The file itself may be hidden in Chrome’s folder picker.

### 5. Check that it worked

The visual guide opens in a new tab. Back on the Extensions page, look for this card. The version number may differ.

![Installed extension card with Details and the enabled switch](images/install.png)

To read PDFs saved on your computer, click **Details** on the card and turn on **Allow access to file URLs**.

![Allow access to file URLs switched on](images/access.png)

### 6. Pin it and try Paper

Click the 🧩 puzzle piece beside Chrome’s address bar. Click the pin next to **ρaperτouch**. Open an ordinary website, click the pinned icon, switch **On** and choose **Paper**. Reload any tabs you had open before installation.

![Paper controls showing warmth, grain and Show markup toolbar](pdf-viewer-extension/guide/web.png)

The same icon opens PDF controls when you’re reading a PDF. To revisit the screenshots, click **⚙ Settings → Getting started → Visual guide to webpages and PDFs**.

<a id="update"></a>
## 🔄 Update on any computer

1. Open the extension popup and click **Settings**. Under **Updates**, choose the same folder you loaded in Chrome and allow write access if prompted.
2. Choose a local reminder or turn on **Check GitHub every week**. The weekly check is off by default. A confirmed update shows a badge and an **Update available** link in the popup. **Check for updates** remains available for a manual check.
3. If a newer version is available, click **Install now**. Save any open annotations, then reload the extension in `chrome://extensions` or restart Chrome. Saved preferences stay with the same installation.

If Chrome blocks folder access, use **Download manually** and copy the
files into the existing unpacked folder before reloading. Git users can
also run `git pull --ff-only` from their checkout.

![The Updates section asking for permission before connecting to GitHub](images/updates.png)

<a id="features"></a>
## What you can do

Text selection starts in **Red** on webpages and PDFs. Switch to **Black** or **Chrome default** in **Settings → Text selection**.

![A warm, textured PDF page with a yellow highlight and annotation tools](images/pdf-annotations.png)

### 📄 Read a PDF

Open a PDF in Chrome. Click the pinned ρaperτouch icon to choose a PDF reading mode or adjust Paper presets and settings. Use the viewer toolbar for find and markup. The sketch button opens the annotation controls. The save button in that tray saves a separate annotated PDF.

For a scanned page, open the viewer’s three-dot menu and choose **Recognize page text (OCR)**.
English recognition runs locally for the current page. Recognized text can be searched
and selected until the document closes. Recognition can contain mistakes.

Choose **Text reading view** from the same menu for a reflowed text-only view.
Reading order can vary on columns and equations. Open **My Marks** in the sidebar
and choose **Export notes (.md)** to save page-grouped highlights and pen-mark labels.

### 🌙 Theme a webpage

Open a regular webpage and click **ρaperτouch** in Chrome’s toolbar.

- **Paper** adds adjustable warmth and grain. **Inverted** reverses the page colors.
- **Dark** uses Dark Reader’s dynamic theming engine. Adjust brightness, contrast, sepia and grayscale in the popup. Open Settings for colors and fonts.
- Switch **On** to apply your selected reading mode across regular webpages. Switch **Off** to pause webpage theming and keep your selection. Click the site name to exclude that website or restore the global mode there. Dark leaves detected native dark themes alone.
- **Show markup toolbar** opens the pen, highlighter, note, eraser, and laser. Use the tray’s **Save** menu for a visible PNG or full-page PDF.

![Webpage save menu with full-page PDF and visible PNG](pdf-viewer-extension/guide/export.png)

<details>
<summary>Maintainer notes</summary>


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

</details>

## Credits

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) renders PDFs and their text layer.
- [Dark Reader](https://github.com/darkreader/darkreader) powers the dynamic webpage theme.
- [Chromium](https://github.com/chromium/chromium) served as a reference for PDF viewer behavior and layout.
- Lovely CODEX by OpenAI (SOL).

See the [third-party notices](pdf-viewer-extension/THIRD_PARTY_NOTICES.md) for versions and licenses.
