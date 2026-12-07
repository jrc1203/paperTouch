// Defaults are also shown in the toolbar popup; users can change them there.
const DEFAULT_PAPER_SETTINGS = {
  color: "#E8D7B2",
  tint: 0.92,
  grain: 0.16,
  aging: 0.38,
  edgeWear: 0.28
};
const MODES = ["normal", "paper", "dark"];
const FILTER_FALLBACK = !CSS.supports("mix-blend-mode", "multiply");

(() => {
  function findPdfElement() {
    return document.querySelector(
      'embed[type="application/pdf"], embed[type="application/x-google-chrome-pdf"], object[type="application/pdf"]'
    ) || (document.contentType === "application/pdf" ? document.querySelector("embed") : null);
  }

  // Leave ordinary pages completely alone.
  if (document.contentType !== "application/pdf" && !findPdfElement()) return;

  let mode = "normal";
  let settings = { ...DEFAULT_PAPER_SETTINGS };
  let button;
  let overlay;
  let lastShortcutAt = 0;
  const originalFilters = new WeakMap();

  function pdfTarget() {
    return findPdfElement() || document.documentElement;
  }

  function positionOverlayOverPdf() {
    const pdf = findPdfElement();
    if (!pdf) {
      overlay.style.inset = "56px 0 0";
      overlay.style.width = "auto";
      overlay.style.height = "auto";
      return;
    }
    const rect = pdf.getBoundingClientRect();
    const top = Math.max(56, rect.top);
    overlay.style.inset = "auto";
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${Math.max(0, rect.bottom - top)}px`;
  }

  function setFilter(value) {
    const target = pdfTarget();
    if (!originalFilters.has(target)) originalFilters.set(target, target.style.filter);
    target.style.filter = value || originalFilters.get(target);
  }

  function addUi() {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "pdf-reading-mode-overlay";
      overlay.setAttribute("aria-hidden", "true");
      document.documentElement.append(overlay);
    }
    if (!button) {
      button = document.createElement("button");
      button.id = "pdf-reading-mode-button";
      button.type = "button";
      button.addEventListener("click", cycleMode);
      document.documentElement.append(button);
    }
  }

  function grainDataUri(seed) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(%23n)" opacity="${settings.grain}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  function renderPaper(scrollPosition = 0) {
    const pageSpan = Math.max(420, window.innerHeight * 0.82);
    const pagePart = scrollPosition / pageSpan;
    const pageSeed = 1 + (Math.floor(pagePart) % 97);
    const phase = pagePart % 1;
    const age = Math.max(0, Math.min(1, settings.aging));
    const edge = Math.max(0, Math.min(1, settings.edgeWear));
    const spotA = 12 + ((pageSeed * 13 + phase * 22) % 34);
    const spotB = 62 + ((pageSeed * 7 + phase * 17) % 29);
    const stain = (0.035 + age * 0.16).toFixed(3);
    const edgeShade = (edge * 0.18).toFixed(3);

    // Seed and stain placement change as the document scrolls, so each page region
    // gets a slightly different, continuous-looking paper surface.
    const layers = [
      `radial-gradient(ellipse at ${spotA}% 23%, rgba(116, 76, 33, ${stain}), transparent 38%)`,
      `radial-gradient(ellipse at ${spotB}% 76%, rgba(255, 246, 216, ${stain}), transparent 42%)`,
      `radial-gradient(ellipse at 0% 50%, rgba(91, 59, 24, ${edgeShade}), transparent 20%), radial-gradient(ellipse at 100% 50%, rgba(91, 59, 24, ${edgeShade}), transparent 20%)`,
      grainDataUri(pageSeed)
    ];
    if (FILTER_FALLBACK) {
      overlay.style.backgroundColor = "transparent";
      overlay.style.opacity = "1";
      overlay.style.mixBlendMode = "normal";
      overlay.style.backgroundImage = layers[3];
      overlay.style.backgroundSize = "240px 320px";
      overlay.style.backgroundPosition = `0 ${Math.round(scrollPosition)}px`;
      overlay.style.backgroundRepeat = "repeat";
    } else {
      overlay.style.backgroundColor = settings.color;
      overlay.style.opacity = String(settings.tint);
      overlay.style.mixBlendMode = "multiply";
      overlay.style.backgroundImage = layers.join(", ");
      overlay.style.backgroundSize = "100% 100%, 100% 100%, 100% 100%, 240px 320px";
      overlay.style.backgroundPosition = `0 0, 0 0, 0 0, 0 ${Math.round(scrollPosition)}px`;
      overlay.style.backgroundRepeat = "no-repeat, no-repeat, no-repeat, repeat";
    }
    overlay.style.setProperty("--paper-aging", String(age));
  }

  function applyMode() {
    if (!button || !overlay) return;
    positionOverlayOverPdf();
    const names = { normal: "Normal", paper: "Paper", dark: "Dark" };
    button.textContent = mode[0].toUpperCase();
    button.title = `Reading mode: ${names[mode]} (click to change)`;
    button.setAttribute("aria-label", button.title);
    document.documentElement.dataset.pdfReadingMode = mode;
    const target = pdfTarget();

    if (mode === "paper") {
      overlay.style.display = "block";
      if (FILTER_FALLBACK) {
        // Keep the texture overlay and let the PDF surface supply the warm tint.
        setFilter("sepia(0.25) saturate(0.9) brightness(0.96)");
        renderPaper(window.scrollY || 0);
      } else {
        setFilter("");
        renderPaper(window.scrollY || 0);
      }
    } else if (mode === "dark") {
      // Difference blending inverts the rendered PDF surface even where Chrome's
      // native PDF embed ignores CSS filters. The toolbar is above this layer.
      overlay.style.display = "block";
      overlay.style.backgroundImage = "none";
      overlay.style.backgroundColor = "#fff";
      overlay.style.opacity = "0.9";
      overlay.style.mixBlendMode = "difference";
      setFilter("");
    } else {
      overlay.style.display = "none";
      setFilter("");
    }
  }

  async function saveMode() {
    try { await chrome.storage.local.set({ readingMode: mode }); } catch { /* tab remains usable */ }
  }

  function cycleMode() {
    mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    applyMode();
    saveMode();
  }

  addUi();
  applyMode();

  document.addEventListener("keydown", (event) => {
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "p") {
      const now = Date.now();
      if (now - lastShortcutAt < 300) return;
      lastShortcutAt = now;
      event.preventDefault();
      cycleMode();
    }
  }, true);

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "CYCLE_READING_MODE") return;
    const now = Date.now();
    if (now - lastShortcutAt < 300) return;
    lastShortcutAt = now;
    cycleMode();
  });

  chrome.storage.local.get(["readingMode", "paperSettings"], (saved) => {
    if (MODES.includes(saved.readingMode)) mode = saved.readingMode;
    settings = { ...DEFAULT_PAPER_SETTINGS, ...(saved.paperSettings || {}) };
    applyMode();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.readingMode && MODES.includes(changes.readingMode.newValue)) {
      mode = changes.readingMode.newValue;
    }
    if (changes.paperSettings) {
      settings = { ...DEFAULT_PAPER_SETTINGS, ...(changes.paperSettings.newValue || {}) };
    }
    applyMode();
  });

  // The PDF viewer may scroll a nested container, so capture scroll events too.
  document.addEventListener("scroll", (event) => {
    if (mode !== "paper") return;
    const target = event.target;
    const position = target === document ? window.scrollY : (target?.scrollTop || window.scrollY || 0);
    renderPaper(position);
  }, true);

  window.addEventListener("resize", () => {
    positionOverlayOverPdf();
    if (mode === "paper") renderPaper(window.scrollY || 0);
  });
})();
