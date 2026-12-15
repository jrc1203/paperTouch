// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  function apply(value) {
    document.documentElement.setAttribute('data-papertouch-selection',
      value === 'red' || value === 'chrome' ? value : 'black');
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.selectionPreset) apply(changes.selectionPreset.newValue);
  });
  chrome.storage.local.get('selectionPreset').then(({selectionPreset}) => apply(selectionPreset))
      .catch(console.warn);
})();
