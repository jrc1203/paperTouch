// SPDX-License-Identifier: MIT
// Author: JoyRC
(async () => {
  const page = globalThis.paperTouchPage;
  if (!page) return;
  const site = location.protocol + '//' + location.hostname;
  const {webDarkGlobal, webDarkSites} = await chrome.storage.local.get(['webDarkGlobal','webDarkSites']);
  const entry = webDarkSites?.[site];
  if (!entry?.automatic) return;
  await page('dark-settings', entry.settings ?? webDarkGlobal);
  await page('mode','dark');
})().catch(error => console.warn('paperTouch could not apply the site theme.',error));
