// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  const web = ['http:', 'https:'].includes(location.protocol);
  const siteKey = 'webDisabled:' + location.hostname;
  const keys = web ? ['selectionPreset', 'webThemeEnabled', siteKey] : ['selectionPreset'];
  async function refresh() {
    const settings = await chrome.storage.local.get(keys);
    if (web && (!settings.webThemeEnabled || settings[siteKey])) {
      document.documentElement.removeAttribute('data-papertouch-selection');
      return;
    }
    const value = settings.selectionPreset;
    document.documentElement.setAttribute('data-papertouch-selection',
      value === 'black' || value === 'chrome' ? value : 'red');
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && keys.some(key => key in changes)) refresh().catch(console.warn);
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh().catch(console.warn);
  });
  refresh().catch(console.warn);
})();
