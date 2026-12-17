// SPDX-License-Identifier: MIT
// Author: JoyRC
export function waitForDownload(id) {
  return new Promise((resolve, reject) => {
    function finish(state) {
      if (state !== 'complete' && state !== 'interrupted') return;
      chrome.downloads.onChanged.removeListener(onChanged);
      resolve(state === 'complete');
    }
    function onChanged(change) {
      if (change.id === id) finish(change.state?.current);
    }
    chrome.downloads.onChanged.addListener(onChanged);
    // The download can finish before download() returns its ID.
    chrome.downloads.search({id}).then(([item]) => finish(item?.state ?? 'interrupted'))
        .catch(error => {
          chrome.downloads.onChanged.removeListener(onChanged);
          reject(error);
        });
  });
}
