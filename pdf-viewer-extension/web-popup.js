// SPDX-License-Identifier: MIT
// Author: JoyRC

const controls = document.querySelector('#controls');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const toolbar = document.querySelector('#toolbar');
const paperInputs = ['tint','grain'].map(name => document.getElementById(name));
const status = document.querySelector('#status');
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
const darkPanel = document.querySelector('#dark-options');
const darkInputs = [...darkPanel.querySelectorAll('[data-dark]')];
const customSite = document.querySelector('#dark-custom-site');
const autoSite = document.querySelector('#dark-auto-site');
const webScripts = ['vendor/darkreader/darkreader.js','web-dark.js','web-page.js'];
let site;
let sitePattern;
let dark;
let webDarkGlobal;
let webDarkSites = {};

function siteSettings() { return webDarkSites[site]?.settings; }

async function pageCommand(command, value = null) {
  const [{result}] = await chrome.scripting.executeScript({
    target: {tabId: tab.id},
    func: (name, argument) => globalThis.paperTouchPage?.(name, argument),
    args: [command, value],
  });
  if (!result) throw new Error('This page does not support webpage controls.');
  return result;
}

function showState(state) {
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
  toolbar.checked = state.toolbar;
  darkPanel.hidden = state.mode !== 'dark';
  if (state.dark) {
    dark = state.dark;
    for (const input of darkInputs) {
      const value = dark[input.dataset.dark];
      if (input.type === 'checkbox') input.checked = value;
      else input.value = input.dataset.dark === 'fontFamily' && !dark.useFont ? '' : value;
      if (input.type === 'range') showDarkValue(input);
    }
    for (const label of darkPanel.querySelectorAll('[data-scheme]')) {
      label.hidden = label.dataset.scheme !== (dark.mode === 1 ? 'dark' : 'light');
    }
    customSite.checked = Boolean(siteSettings());
    autoSite.checked = Boolean(webDarkSites[site]?.automatic);
  }
  for (const input of paperInputs) {
    input.value = state.paper[input.id];
    document.querySelector(`#${input.id}-value`).textContent = `${input.value}%`;
  }
}

function showDarkValue(input) {
  const suffix = input.dataset.dark === 'textStroke' ? ' px' : '%';
  input.labels[0].querySelector('output').textContent = input.value + suffix;
}

async function saveDark(settings) {
  if (customSite.checked) {
    webDarkSites[site] = {...webDarkSites[site], settings};
    await chrome.storage.local.set({webDarkSites});
  } else {
    webDarkGlobal = settings;
    await chrome.storage.local.set({webDarkGlobal});
  }
  showState(await pageCommand('dark-settings', settings));
}

function serialize(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent.trim() || null;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  return {name:node.localName, namespace:node.namespaceURI,
    attributes:[...node.attributes].map(attribute => [attribute.name, attribute.value]),
    children:[...node.childNodes].map(serialize).filter(Boolean)};
}

async function run(action) {
  controls.disabled = true;
  status.textContent = '';
  try {
    await action();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    controls.disabled = false;
  }
}


try {
  const url = new URL(tab.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Open a regular webpage to use these controls.');
  site = url.protocol + '//' + url.hostname;
  sitePattern = site + '/*';
  const [{result:initialized}] = await chrome.scripting.executeScript({
    target:{tabId:tab.id}, func:() => typeof globalThis.paperTouchPage === 'function',
  });
  if (!initialized) await chrome.scripting.executeScript({target:{tabId:tab.id}, files:webScripts});
  const source = new DOMParser().parseFromString(await (await fetch('viewer.html')).text(), 'text/html');
  await pageCommand('init', {
    tray:serialize(source.querySelector('#annotation-panel-template').content.firstElementChild),
    history:[...source.querySelector('#annotation-history').children].map(serialize),
    note:serialize(source.querySelector('#annotation-note-dialog')),
    laser:serialize(source.querySelector('#laser-toggle')),
  });
  const stored = await chrome.storage.local.get(['webPaper','webDarkGlobal','webDarkSites']);
  ({webDarkGlobal, webDarkSites = {}} = stored);
  if (webDarkSites[site]?.automatic && !await chrome.permissions.contains({origins:[sitePattern]})) {
    webDarkSites[site].automatic = false;
    await chrome.storage.local.set({webDarkSites});
  }
  await pageCommand('dark-settings', siteSettings() ?? webDarkGlobal);
  showState(await pageCommand('paper', stored.webPaper));
  controls.disabled = false;
} catch {
  status.textContent = 'Webpage controls are unavailable here. Use the viewer toolbar for PDFs.';
}

for (const button of modeButtons) {
  button.addEventListener('click', () => run(async () => {
    showState(await pageCommand('mode', button.dataset.mode));
    if (button.dataset.mode === 'dark') darkPanel.open = true;
  }));
}
for (const input of darkInputs) {
  if (input.type === 'range') input.addEventListener('input', () => showDarkValue(input));
  input.addEventListener('change', () => run(async () => {
    const key = input.dataset.dark;
    const value = input.type === 'checkbox' ? input.checked :
      input.type === 'range' || key === 'mode' ? Number(input.value) : input.value.trim();
    if (input.type === 'text' && !/^(auto|#[0-9a-f]{6})$/i.test(value)) {
      input.value = dark[key];
      throw new Error('Enter auto or a six-digit hex color such as #445566.');
    }
    const settings = {...dark,[key]:value};
    if (key === 'fontFamily') settings.useFont = Boolean(value);
    if (input.type === 'text') settings[key] = value.toLowerCase();
    await saveDark(settings);
  }));
}
customSite.addEventListener('change', () => run(async () => {
  if (customSite.checked) await saveDark(dark);
  else {
    delete webDarkSites[site].settings;
    await chrome.storage.local.set({webDarkSites});
    showState(await pageCommand('dark-settings',webDarkGlobal));
  }
}));
autoSite.addEventListener('change', () => {
  const automatic = autoSite.checked;
  // Request the current site's permission directly from this click.
  const permission = automatic ? chrome.permissions.request({origins:[sitePattern]}) : Promise.resolve(true);
  run(async () => {
    try {
      if (!await permission) throw new Error('Automatic theming needs access to this site.');
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(site)));
      const id = 'paperTouch-dark-' + [...hash].map(byte => byte.toString(16).padStart(2,'0')).join('');
      const existing = await chrome.scripting.getRegisteredContentScripts({ids:[id]});
      if (automatic && !existing.length) {
        await chrome.scripting.registerContentScripts([{id,matches:[sitePattern],
          js:[...webScripts,'web-dark-auto.js'],runAt:'document_idle'}]);
      }
      if (!automatic && existing.length) await chrome.scripting.unregisterContentScripts({ids:[id]});
      webDarkSites[site] = {...webDarkSites[site],automatic};
      await chrome.storage.local.set({webDarkSites});
      if (!automatic) await chrome.permissions.remove({origins:[sitePattern]});
    } finally {
      autoSite.checked = Boolean(webDarkSites[site]?.automatic);
    }
  });
});
document.querySelector('#dark-reset').addEventListener('click', () => run(async () => {
  const state = await pageCommand('dark-settings',null);
  await saveDark(state.dark);
}));
toolbar.addEventListener('change', () => run(async () =>
  showState(await pageCommand('toolbar', toolbar.checked))));
for (const input of paperInputs) {
  input.addEventListener('input', () => {
    document.querySelector(`#${input.id}-value`).textContent = `${input.value}%`;
    const paper = Object.fromEntries(paperInputs.map(control => [control.id, Number(control.value)]));
    pageCommand('paper', paper).catch(error => { status.textContent = error.message; });
    chrome.storage.local.set({webPaper:paper}).catch(error => { status.textContent = error.message; });
  });
}
