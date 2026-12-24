// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  if (globalThis.paperTouchSyncSystem || document.contentType === 'application/pdf' ||
      document.body?.matches(':has(> embed[type="application/pdf"]:only-child)')) return;
  const hostname = location.hostname;
  const siteKey = 'webDisabled:' + hostname;
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  let revision = 0;
  let pdfTab = false;
  // Tint immediately after local preferences arrive, before the worker and
  // markup tools load. Never block interaction or hide the document.
  let preview;
  function previewPaper(paper) {
    const warmth = Number.isFinite(paper?.tint) ? paper.tint / 100 : .6;
    preview = document.createElement('div');
    preview.setAttribute('aria-hidden', 'true');
    preview.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;' +
      'pointer-events:none!important;z-index:2147483647!important;mix-blend-mode:multiply!important;' +
      `background:rgb(${255-17*warmth} ${255-34*warmth} ${255-64*warmth})!important`;
    document.documentElement.append(preview);
  }
  chrome.runtime.onMessage.addListener(message => {
    if (message?.type !== 'paperTouch-suspend-web-theme') return;
    pdfTab = true;
    refresh();
  });

  function usesNativeDark() {
    if (document.querySelector('meta[name="darkreader"]') && !globalThis.paperTouchDark?.isActive()) return true;
    for (const element of [document.body, document.documentElement]) {
      if (!element) continue;
      const style = getComputedStyle(element);
      const background = style.backgroundColor.match(/^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
      if (!background || (background[4] !== undefined && Number(background[4]) < .9)) continue;
      const [, red, green, blue] = background.map(Number);
      const luminance = .213 * red + .715 * green + .072 * blue;
      if (luminance < 105) return true;
      if (luminance > 155) return false;
    }
    const colorScheme = getComputedStyle(document.documentElement).colorScheme;
    return colorScheme.includes('dark') && (!colorScheme.includes('light') || scheme.matches);
  }

  async function sync() {
    const requested = ++revision;
    const stored =
      await chrome.storage.local.get([siteKey,'webDarkGlobal','webNormalSites','webThemeEnabled','webThemeMode','webPaper']);
    if (requested !== revision) return;
    const {webDarkGlobal, webNormalSites, webThemeMode, webPaper} = stored;
    const webThemeEnabled = stored.webThemeEnabled && !stored[siteKey];
    const choice = webNormalSites?.[hostname];
    const selected = choice === true ? 'normal' : choice || webThemeMode;
    preview?.remove();
    if (webThemeEnabled && !pdfTab && selected !== 'normal') {
      if (selected === 'paper' && !globalThis.paperTouchPage) previewPaper(webPaper);
      // The popup can already control a page while a slow resource is pending.
      if (document.readyState === 'loading' && !globalThis.paperTouchPage) {
        await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, {once:true}));
      }
      if (requested !== revision) return;
      if (await chrome.runtime.sendMessage({type:'paperTouch-web-context'}) === true) pdfTab = true;
    }
    if (requested !== revision) return;
    let mode = !pdfTab && webThemeEnabled ? selected : 'normal';
    if (!['paper','inverted','dark'].includes(mode)) mode = 'normal';
    if (mode === 'dark' && !globalThis.paperTouchDark?.isActive() && usesNativeDark()) {
      mode = 'normal';
    }
    if (mode !== 'normal' && (!globalThis.paperTouchPage || (mode === 'dark' && !globalThis.paperTouchDark))) {
      const result = await chrome.runtime.sendMessage({type:'paperTouch-load-web-tools', dark:mode === 'dark'});
      if (result?.error) throw new Error(result.error);
    }
    if (requested === revision) {
      return globalThis.paperTouchPage?.('global-mode', {mode, disabled:!webThemeEnabled, dark:webDarkGlobal, paper:webPaper});
    }
  }

  globalThis.paperTouchSyncSystem = refresh;
  function refresh() {
    const pending = sync();
    const current = revision;
    return pending.catch(error => console.warn('ρaperτouch could not apply the site theme.',error))
      .finally(() => { if (current === revision) preview?.remove(); });
  }
  scheme.addEventListener('change', refresh);
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if ([siteKey,'webDarkGlobal','webNormalSites','webThemeEnabled','webThemeMode','webPaper']
        .some(key => changes[key])) refresh();
  });
  refresh();
})();
