// SPDX-License-Identifier: MIT
// Author: JoyRC
const framework = ['vendor/darkreader/darkreader.js', 'vendor/darkreader/site-fixes.js',
  'web-dark.js', 'laser-trail.js', 'web-page.js'];

export async function loadWebTools(target) {
  const [check] = await chrome.scripting.executeScript({
    target, injectImmediately: true, func: () => typeof globalThis.paperTouchPage === 'function' &&
      typeof globalThis.paperTouchLaser === 'function',
  });
  if (!check.result) {
    await chrome.scripting.executeScript({
      target: {tabId: target.tabId, documentIds:[check.documentId]}, injectImmediately: true, files:framework,
    });
  }
}
