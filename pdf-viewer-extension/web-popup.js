// SPDX-License-Identifier: MIT
// Author: JoyRC

const controls = document.querySelector('#controls');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const toolbar = document.querySelector('#toolbar');
const paperInputs = ['tint','grain'].map(name => document.getElementById(name));
const status = document.querySelector('#status');
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
const darkPanel = document.querySelector('#dark-options');
const darkInputs = [...controls.querySelectorAll('[data-dark]')];
const appearanceButtons = [...darkPanel.querySelectorAll('[data-appearance]')];
const appearance = darkPanel.querySelector('[data-dark="mode"]');
const customSite = document.querySelector('#dark-custom-site');
const autoSite = document.querySelector('#dark-auto-site');
const webScripts = chrome.runtime.getManifest().content_scripts[0].js;
let site;
let dark;
let webDarkGlobal;
let webDarkSites = {};

const adjustments = new Map();
for (const input of controls.querySelectorAll('input[type="range"]')) {
  const label = input.labels[0];
  const output = label.querySelector('output');
  output.id ||= `${input.id}-value`;
  output.setAttribute('for', input.id);
  const row = document.createElement('div');
  row.className = 'adjustment';
  const track = document.createElement('div');
  track.className = 'adjustment-track';
  const name = label.textContent.trim();
  const steps = [-1, 1].map(direction => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = direction < 0 ? '‹' : '›';
    button.setAttribute('aria-label', `${direction < 0 ? 'Decrease' : 'Increase'} ${name}`);
    button.setAttribute('aria-describedby', output.id);
    button.addEventListener('click', () => {
      if (direction < 0) input.stepDown();
      else input.stepUp();
      showAdjustment(input);
      input.dispatchEvent(new Event('change', {bubbles: true}));
    });
    return button;
  });
  label.before(row);
  track.append(input, label);
  row.append(steps[0], track, steps[1], output);
  adjustments.set(input, {output, steps});
  input.addEventListener('input', () => showAdjustment(input));
  showAdjustment(input);
}

for (const button of appearanceButtons) {
  button.addEventListener('click', () => {
    appearance.value = button.dataset.appearance;
    appearance.dispatchEvent(new Event('change', {bubbles: true}));
  });
}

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
  toolbar.setAttribute('aria-pressed', String(state.toolbar));
  toolbar.textContent = state.toolbar ? 'Hide markup toolbar' : 'Show markup toolbar';
  darkPanel.hidden = state.mode !== 'dark';
  document.querySelector('.desk-tabs').hidden = state.mode !== 'dark';
  if (state.mode !== 'dark') {
    document.querySelector('#filter').hidden = false;
    document.querySelector('#more').hidden = true;
    for (const button of document.querySelectorAll('[data-panel]')) {
      button.setAttribute('aria-pressed', String(button.dataset.panel === 'filter'));
    }
  }
  document.querySelector('#paper-options').hidden = state.mode !== 'paper';
  if (state.dark) {
    dark = state.dark;
    for (const input of darkInputs) {
      const value = dark[input.dataset.dark];
      if (input.type === 'checkbox') input.checked = value;
      else input.value = input.dataset.dark === 'fontFamily' && !dark.useFont ? '' : value;
      if (input.type === 'range') showAdjustment(input);
    }
    for (const button of appearanceButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.appearance === appearance.value));
    }
    for (const label of controls.querySelectorAll('[data-scheme]')) {
      label.hidden = label.dataset.scheme !== (dark.mode === 1 ? 'dark' : 'light');
    }
    customSite.checked = Boolean(siteSettings());
    autoSite.checked = Boolean(webDarkSites[site]?.automatic);
  }
  for (const input of paperInputs) {
    input.value = state.paper[input.id];
    showAdjustment(input);
  }
}

function showAdjustment(input) {
  const {output, steps} = adjustments.get(input);
  const min = Number(input.min), max = Number(input.max), value = input.valueAsNumber;
  input.style.setProperty('--level', `${100 * (value - min) / (max - min)}%`);
  const key = input.dataset.dark;
  if (key === 'brightness' || key === 'contrast') {
    const offset = value - 100;
    output.value = `${offset > 0 ? '+' : ''}${offset}`;
  } else {
    output.value = value === 0 && ['sepia', 'grayscale', 'textStroke'].includes(key) ? 'Off'
      : input.value + (key === 'textStroke' ? ' px' : '%');
  }
  input.setAttribute('aria-valuetext', output.value);
  steps[0].disabled = value <= min;
  steps[1].disabled = value >= max;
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

async function initializeMarkup() {
  const source = new DOMParser().parseFromString(await (await fetch('viewer.html')).text(), 'text/html');
  await pageCommand('init', {
    tray:serialize(source.querySelector('#annotation-panel-template').content.firstElementChild),
    history:[...source.querySelector('#annotation-history').children].map(serialize),
    note:serialize(source.querySelector('#annotation-note-dialog')),
    laser:serialize(source.querySelector('#laser-toggle')),
  });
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
  document.querySelector('#site-name').textContent = url.hostname;
  site = url.protocol + '//' + url.hostname;
  const [{result:initialized}] = await chrome.scripting.executeScript({
    target:{tabId:tab.id}, func:() => typeof globalThis.paperTouchPage === 'function',
  });
  if (!initialized) await chrome.scripting.executeScript({target:{tabId:tab.id}, files:webScripts});
  const stored = await chrome.storage.local.get(['webPaper','webDarkGlobal','webDarkSites']);
  ({webDarkGlobal, webDarkSites = {}} = stored);
  await pageCommand('dark-settings', siteSettings() ?? webDarkGlobal);
  showState(await pageCommand('paper', stored.webPaper));
  controls.disabled = false;
} catch {
  status.textContent = 'Webpage controls are unavailable here. Use the viewer toolbar for PDFs.';
}

for (const button of modeButtons) {
  button.addEventListener('click', () => run(async () => {
    showState(await pageCommand('mode', button.dataset.mode));
    document.querySelector('[data-panel=filter]').click();
  }));
}
const panelButtons = [...controls.querySelectorAll('[data-panel]')];
for (const button of panelButtons) {
  button.addEventListener('click', () => {
    for (const sibling of panelButtons) {
      const selected = sibling === button;
      sibling.setAttribute('aria-pressed', String(selected));
      document.getElementById(sibling.dataset.panel).hidden = !selected;
    }
  });
}
for (const input of darkInputs) {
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
autoSite.addEventListener('change', () => run(async () => {
  webDarkSites[site] = {...webDarkSites[site], automatic:autoSite.checked};
  await chrome.storage.local.set({webDarkSites});
}));
document.querySelector('#dark-reset').addEventListener('click', () => run(async () => {
  const state = await pageCommand('dark-settings',null);
  await saveDark(state.dark);
}));
toolbar.addEventListener('click', () => run(async () => {
  const enabled = toolbar.getAttribute('aria-pressed') !== 'true';
  if (enabled) await initializeMarkup();
  showState(await pageCommand('toolbar', enabled));
}));
document.querySelector('#paper-reset').addEventListener('click', () => run(async () => {
  const state = await pageCommand('paper', null);
  await chrome.storage.local.set({webPaper:state.paper});
  showState(state);
}));
for (const input of paperInputs) {
  input.addEventListener('change', () => run(async () => {
    const paper = Object.fromEntries(paperInputs.map(control => [control.id, Number(control.value)]));
    await chrome.storage.local.set({webPaper:paper});
    showState(await pageCommand('paper', paper));
  }));
}
