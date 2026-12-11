// SPDX-License-Identifier: MIT
// Author: JoyRC

const controls = document.querySelector('#controls');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const toolbar = document.querySelector('#toolbar');
const paperInputs = ['tint','grain'].map(name => document.getElementById(name));
const status = document.querySelector('#status');
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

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
  for (const input of paperInputs) {
    input.value = state.paper[input.id];
    document.querySelector(`#${input.id}-value`).textContent = `${input.value}%`;
  }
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
  await chrome.scripting.executeScript({target: {tabId:tab.id}, files:['web-page.js']});
  const source = new DOMParser().parseFromString(await (await fetch('viewer.html')).text(), 'text/html');
  await pageCommand('init', {
    tray:serialize(source.querySelector('#annotation-panel-template').content.firstElementChild),
    history:[...source.querySelector('#annotation-history').children].map(serialize),
    note:serialize(source.querySelector('#annotation-note-dialog')),
    laser:serialize(source.querySelector('#laser-toggle')),
  });
  const {webPaper} = await chrome.storage.local.get('webPaper');
  showState(await pageCommand('paper', webPaper));
  controls.disabled = false;
} catch {
  status.textContent = 'Webpage controls are unavailable here. Use the viewer toolbar for PDFs.';
}

for (const button of modeButtons) {
  button.addEventListener('click', () => run(async () => showState(await pageCommand('mode', button.dataset.mode))));
}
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
