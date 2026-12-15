// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  if (globalThis.paperTouchSyncSystem || document.contentType === 'application/pdf' ||
      document.body?.matches(':has(> embed[type="application/pdf"]:only-child)')) return;
  const hostname = location.hostname;
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  let revision = 0;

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
    const {webDarkGlobal, webNormalSites, webThemeEnabled, webThemeMode, webPaper} =
      await chrome.storage.local.get(['webDarkGlobal','webNormalSites','webThemeEnabled','webThemeMode','webPaper']);
    if (requested !== revision) return;
    let mode = webThemeEnabled && webNormalSites?.[hostname] !== true ? webThemeMode : 'normal';
    if (!['paper','inverted','dark'].includes(mode)) mode = 'normal';
    if (mode === 'dark' && !globalThis.paperTouchDark?.isActive() && usesNativeDark()) {
      mode = 'normal';
    }
    if (mode !== 'normal' && !globalThis.paperTouchPage) {
      const result = await chrome.runtime.sendMessage({type:'paperTouch-load-web-tools'});
      if (result?.error) throw new Error(result.error);
    }
    if (requested === revision) {
      return globalThis.paperTouchPage?.('global-mode', {mode, dark:webDarkGlobal, paper:webPaper});
    }
  }

  globalThis.paperTouchSyncSystem = sync;
  function refresh() {
    sync().catch(error => console.warn('ρaperτouch could not apply the site theme.',error));
  }
  scheme.addEventListener('change', refresh);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (['webDarkGlobal','webNormalSites','webThemeEnabled','webThemeMode','webPaper']
        .some(key => changes[key])) refresh();
  });
  refresh();
})();
