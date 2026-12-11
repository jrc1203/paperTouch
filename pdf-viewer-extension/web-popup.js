// SPDX-License-Identifier: MIT
// Author: JoyRC
import {drawMarks, imagePdf} from './web-export.js';

const controls = document.querySelector('#controls');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const toolbar = document.querySelector('#toolbar');
const paperInputs = ['tint','grain'].map(name => document.getElementById(name));
const status = document.querySelector('#status');
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
let lastCapture = -Infinity;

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

async function verifyActiveTab() {
  const [active] = await chrome.tabs.query({active: true, windowId: tab.windowId});
  if (active?.id !== tab.id || active.url !== tab.url) throw new Error('Return to the original webpage and try again.');
}

async function screenshot() {
  // Chrome allows at most two captures per second.
  const wait = 550 - (performance.now() - lastCapture);
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  await verifyActiveTab();
  lastCapture = performance.now();
  const data = await chrome.tabs.captureVisibleTab(tab.windowId, {format:'png'});
  await verifyActiveTab();
  const image = new Image();
  image.src = data;
  await image.decode();
  return image;
}

function composite(image, viewport, area, marks) {
  const scaleX = image.naturalWidth / viewport.width;
  const scaleY = image.naturalHeight / viewport.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.width * scaleX));
  canvas.height = Math.max(1, Math.round(area.height * scaleY));
  const context = canvas.getContext('2d', {alpha:false});
  context.drawImage(image, (area.x - viewport.x) * scaleX, (area.y - viewport.y) * scaleY,
      canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  context.scale(scaleX, scaleY);
  context.translate(-area.x, -area.y);
  drawMarks(context, marks);
  return canvas;
}

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the page.')), type, quality);
  });
}

async function wholePage(snapshot) {
  const columns = Math.ceil(snapshot.pageWidth / snapshot.contentWidth);
  const rows = Math.ceil(snapshot.pageHeight / snapshot.contentHeight);
  const total = columns * rows;
  if (!Number.isFinite(total) || total < 1 || total > 60) {
    throw new Error('This page exceeds the 60-screen PDF limit. Save a visible PNG instead.');
  }
  const images = [];
  let bytes = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      status.textContent = `Capturing ${images.length + 1} of ${total} screens…`;
      const x = column * snapshot.contentWidth;
      const y = row * snapshot.contentHeight;
      const width = Math.min(snapshot.contentWidth, snapshot.pageWidth - x);
      const height = Math.min(snapshot.contentHeight, snapshot.pageHeight - y);
      const viewport = await pageCommand('tile', {x, y});
      if (viewport.pageWidth !== snapshot.pageWidth || viewport.pageHeight !== snapshot.pageHeight ||
          viewport.width !== snapshot.width || viewport.height !== snapshot.height ||
          viewport.x > x + 1 || viewport.y > y + 1 || viewport.x + viewport.contentWidth < x + width - 1 ||
          viewport.y + viewport.contentHeight < y + height - 1) {
        throw new Error('The page changed or prevented scrolling during capture. Try a visible PNG.');
      }
      const canvas = composite(await screenshot(), viewport, {x,y,width,height}, snapshot.strokes);
      const blob = await encode(canvas, 'image/jpeg', .9);
      bytes += blob.size;
      if (bytes > 48 * 1024 * 1024) throw new Error('The PDF exceeds the 48 MB capture limit.');
      images.push({width:canvas.width, height:canvas.height, cssWidth:width, cssHeight:height,
        bytes:new Uint8Array(await blob.arrayBuffer())});
      canvas.width = canvas.height = 1;
    }
  }
  return imagePdf(images);
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function save(format) {
  const snapshot = await pageCommand('beginCapture');
  let blob;
  try {
    if (format === 'pdf') blob = await wholePage(snapshot);
    else {
      // Give Chrome a frame to paint the capture without the floating toolbar.
      await pageCommand('tile', {x:snapshot.x, y:snapshot.y});
      const area = {x:snapshot.x, y:snapshot.y, width:snapshot.width, height:snapshot.height};
      blob = await encode(composite(await screenshot(), snapshot, area, snapshot.strokes), 'image/png');
    }
  } finally {
    await pageCommand('endCapture').catch(() => {});
  }
  const filename = (tab.title || 'webpage').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .trim().slice(0, 100) + ` - annotated.${format}`;
  await chrome.downloads.download({url:await dataUrl(blob), filename, saveAs:true});
  status.textContent = 'Save dialog opened.';
}

try {
  const url = new URL(tab.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Open a regular webpage to use these controls.');
  await chrome.scripting.executeScript({target: {tabId:tab.id}, files:['web-page.js']});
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
document.querySelector('#save-png').addEventListener('click', () => run(() => save('png')));
document.querySelector('#save-pdf').addEventListener('click', () => run(() => save('pdf')));
