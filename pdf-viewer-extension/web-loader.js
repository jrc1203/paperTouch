// SPDX-License-Identifier: MIT
// Author: JoyRC
const basic = ['laser-trail.js', 'web-page.js'];
const darkEngine = ['vendor/darkreader/darkreader.js', 'vendor/darkreader/site-fixes.js', 'web-dark.js'];

// Load the larger dark theme engine only for pages that request it.
export async function loadWebTools(target, {dark = false} = {}) {
  const [check] = await chrome.scripting.executeScript({
    target, injectImmediately: true, func: () => ({
      basic: typeof globalThis.paperTouchPage === 'function',
      dark: Boolean(globalThis.paperTouchDark),
    }),
  });
  const files = [...(dark && !check.result.dark ? darkEngine : []),
    ...(!check.result.basic ? basic : [])];
  if (files.length) {
    await chrome.scripting.executeScript({
      target: {tabId: target.tabId, documentIds:[check.documentId]}, injectImmediately: true, files,
    });
  }
}
