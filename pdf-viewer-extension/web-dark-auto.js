// SPDX-License-Identifier: MIT
// Author: JoyRC
(async () => {
  const page = globalThis.paperTouchPage;
  if (!page || globalThis.paperTouchSystemTheme) return;
  globalThis.paperTouchSystemTheme = true;
  const site = location.protocol + '//' + location.hostname;
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  let revision = 0;
  async function sync() {
    const requested = ++revision;
    const {webDarkGlobal, webDarkSites} = await chrome.storage.local.get(['webDarkGlobal','webDarkSites']);
    if (requested !== revision) return;
    const entry = webDarkSites?.[site];
    const settings = entry?.settings ?? webDarkGlobal;
    const dark = scheme.matches || (entry?.automatic === true && !settings?.followSystem);
    await page('system-mode', {dark, settings});
  }
  function refresh() {
    sync().catch(error => console.warn('paperTouch could not apply the site theme.',error));
  }
  scheme.addEventListener('change', refresh);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.webDarkGlobal || changes.webDarkSites)) refresh();
  });
  await sync();
})().catch(error => console.warn('paperTouch could not apply the site theme.',error));
