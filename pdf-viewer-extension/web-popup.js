// SPDX-License-Identifier: MIT
// Author: JoyRC
import {loadWebTools} from "./web-loader.js";
import {initPaperSettings} from './reading-preferences.js';
import {STORAGE_KEY} from './reading-modes.js';
import {compareVersions} from './update-source.js';

document.querySelector('#settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage().then(() => window.close()).catch(console.warn);
});
const updateNotice = document.querySelector('#update-available');
updateNotice.addEventListener('click', () => document.querySelector('#settings').click());
chrome.storage.local.get('updateCandidate').then(({updateCandidate}) => {
  if (!updateCandidate) return;
  updateNotice.hidden = compareVersions(updateCandidate.version, chrome.runtime.getManifest().version) <= 0;
}).catch(console.warn);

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
const siteButton = document.querySelector('#site-name');
let site;
let siteDisabled = false;
const siteMode = document.querySelector('#site-mode');
let dark;
let webNormalSites = {};
let webThemeEnabled = false;
let webThemeMode = 'normal';
const power = document.querySelector('#web-power');

function showPower() {
  power.setAttribute('aria-checked', String(webThemeEnabled));
  power.textContent = webThemeEnabled ? 'On' : 'Off';
}

async function syncTheme() {
  await chrome.scripting.executeScript({target:{tabId:tab.id}, injectImmediately:true,
    func:() => globalThis.paperTouchSyncSystem?.()});
  showState(await pageCommand('status'));
}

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

async function pageCommand(command, value = null) {
  const [{result}] = await chrome.scripting.executeScript({
    target: {tabId: tab.id}, injectImmediately:true,
    func: (name, argument) => globalThis.paperTouchPage?.(name, argument),
    args: [command, value],
  });
  if (!result) throw new Error('This page does not support webpage controls.');
  return result;
}

function showState(state) {
  const effective = siteMode.value || webThemeMode;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === effective));
  toolbar.setAttribute('aria-pressed', String(state.toolbar));
  toolbar.textContent = state.toolbar ? 'Hide markup toolbar' : 'Show markup toolbar';
  darkPanel.hidden = effective !== 'dark';
  document.querySelector('#dark-reset').hidden = effective !== 'dark';
  document.querySelector('#paper-options').hidden = effective !== 'paper';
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
  await chrome.storage.local.set({webDarkGlobal:settings});
  showState(await pageCommand('dark-settings', settings));
}

async function saveSiteChoice(mode) {
  // Preserve existing Normal exceptions saved as true.
  const {webNormalSites: saved = {}} = await chrome.storage.local.get('webNormalSites');
  webNormalSites = {...saved, [site]: mode === 'normal' ? true : mode};
  if (!mode) delete webNormalSites[site];
  await chrome.storage.local.set({webNormalSites});
  showSiteChoice();
  await syncTheme();
}

function showSiteChoice() {
  const choice = webNormalSites[site];
  siteMode.value = choice === true ? 'normal' : choice || '';
  siteMode.setAttribute('aria-checked', String(Boolean(siteMode.value)));
  siteMode.querySelector('span').textContent = siteMode.value ? 'This website' : 'Global';
  siteButton.textContent = (siteDisabled ? '× ' : '✓ ') + site;
  siteButton.setAttribute('aria-pressed',String(!siteDisabled));
  siteButton.title = (siteDisabled ? 'Enable' : 'Disable') + ' paperTouch on ' + site;
  siteButton.setAttribute('aria-label', siteButton.title);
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
  const tray = source.querySelector('#annotation-panel-template').content.firstElementChild;
  tray.querySelector('[data-tool="delete"]').before(
      document.querySelector('#web-note-tool').content.firstElementChild.cloneNode(true));
  tray.querySelector('#annotation-erasers select')?.closest('label').remove();
  await pageCommand('init', {
    tray:serialize(tray),
    history:[...source.querySelector('#annotation-history').children].map(serialize),
    note:serialize(document.querySelector('#web-note-dialog').content.firstElementChild),
    laser:serialize(source.querySelector('#laser-toggle')),
  });
}

function offerRetry() {
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry';
  retry.addEventListener('click', () => location.reload());
  status.replaceChildren('Couldn’t connect to this page. ', retry);
}

async function run(action) {
  controls.disabled = true;
  siteButton.disabled = power.disabled = true;
  status.textContent = '';
  try {
    await action();
  } catch (error) {
    offerRetry();
    console.warn(error);
  } finally {
    siteButton.disabled = power.disabled = false;
    controls.disabled = siteDisabled || !webThemeEnabled;
  }
}


async function isPdfTab() {
  if (!tab?.id) return false;
  if (tab.url === chrome.runtime.getURL('viewer.html')) return true;
  return chrome.runtime.sendMessage({type:'paperTouch-is-pdf', tabId:tab.id}).catch(() => false);
}

async function showPdfControls() {
  controls.hidden = true;
  power.hidden = true;
  siteButton.hidden = true;
  const panel = document.querySelector('#pdf-controls');
  const paper = panel.querySelector('#paper-settings');
  const buttons = panel.querySelectorAll('[data-pdf-mode]');
  function showMode(value) {
    const mode = value === 'night-paper' ? 'inverted' : value || 'normal';
    paper.hidden = mode !== 'paper';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.pdfMode === mode));
    }
  }
  function selectMode(mode) {
    return chrome.storage.local.set({[STORAGE_KEY]:mode}).catch(error => {
      status.textContent = 'Could not save PDF reading mode.';
      console.warn(error);
    });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]) showMode(changes[STORAGE_KEY].newValue);
  });
  const saved = await chrome.storage.local.get(STORAGE_KEY);
  showMode(saved[STORAGE_KEY]);
  initPaperSettings(paper, () => selectMode('paper'));
  for (const button of buttons) button.addEventListener('click', () => selectMode(button.dataset.pdfMode));
  panel.hidden = false;
}

if (await isPdfTab()) await showPdfControls();
else await initWebControls();

async function initWebControls() {
  try {
    const url = new URL(tab.url);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Open a regular webpage to use these controls.');
    document.querySelector('#site-name').textContent = url.hostname;
    site = url.hostname;
    await loadWebTools({tabId:tab.id});
    await chrome.scripting.executeScript({target:{tabId:tab.id},injectImmediately:true,files:['web-dark-auto.js']});
    const siteKey = 'webDisabled:' + site;
    const stored = await chrome.storage.local.get([siteKey,'webPaper','webDarkGlobal','webNormalSites','webThemeEnabled','webThemeMode']);
    siteDisabled = stored[siteKey] === true;
    ({webNormalSites = {}, webThemeEnabled = false, webThemeMode = 'normal'} = stored);
    showPower();
    showSiteChoice();
    await pageCommand('dark-settings', stored.webDarkGlobal);
    showState(await pageCommand('paper', stored.webPaper));
    await syncTheme();
    siteButton.disabled = power.disabled = false;
    controls.disabled = siteDisabled || !webThemeEnabled;
  } catch {
    if (site) offerRetry();
    else status.textContent = 'Open a regular webpage to use these controls.';
    return;
  }

  for (const button of modeButtons) {
    button.addEventListener('click', () => run(async () => {
      if (siteMode.value) return saveSiteChoice(button.dataset.mode);
      webThemeMode = button.dataset.mode;
      await chrome.storage.local.set({webThemeMode});
      await syncTheme();
    }));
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
  siteButton.addEventListener('click', () => run(async () => {
    const key = 'webDisabled:' + site;
    if (siteDisabled) await chrome.storage.local.remove(key);
    else await chrome.storage.local.set({[key]:true});
    siteDisabled = !siteDisabled;
    showSiteChoice();
    await syncTheme();
  }));
  siteMode.addEventListener('click', () => run(() => saveSiteChoice(siteMode.value ? '' : webThemeMode)));
  power.addEventListener('click', () => run(async () => {
    power.disabled = true;
    try {
      webThemeEnabled = !webThemeEnabled;
      await chrome.storage.local.set({webThemeEnabled});
      showPower();
      await syncTheme();
    } finally {
      power.disabled = false;
    }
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

}
