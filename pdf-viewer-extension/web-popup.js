// SPDX-License-Identifier: MIT
// Author: JoyRC
const controls = document.querySelector('#controls');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const laserToggle = document.querySelector('#laser');
const saveButton = document.querySelector('#save');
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
  for (const button of modeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
  }
  laserToggle.checked = state.laser;
  saveButton.disabled = !state.hasMarks;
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
  if (active?.id !== tab.id) throw new Error('Return to the marked webpage to save it.');
}

async function saveCapture() {
  const snapshot = await pageCommand('capture');
  await verifyActiveTab();
  const screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, {format: 'png'});
  await verifyActiveTab();
  const image = new Image();
  image.src = screenshot;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  context.scale(canvas.width / snapshot.width, canvas.height / snapshot.height);
  context.translate(-snapshot.x, -snapshot.y);
  context.strokeStyle = '#ff3038';
  context.fillStyle = '#ff3038';
  context.lineWidth = 3;
  context.lineCap = context.lineJoin = 'round';
  for (const points of snapshot.strokes) {
    const [[x, y]] = points;
    context.beginPath();
    if (points.length === 1) {
      context.arc(x, y, 1.5, 0, 2 * Math.PI);
      context.fill();
      continue;
    }
    context.moveTo(x, y);
    for (const [px, py] of points.slice(1)) context.lineTo(px, py);
    context.stroke();
  }
  const filename = (tab.title || 'webpage').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .trim().slice(0, 100) + ' - annotated.png';
  await chrome.downloads.download({url: canvas.toDataURL('image/png'), filename, saveAs: true});
  status.textContent = 'Save dialog opened.';
}

try {
  const url = new URL(tab.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Open a regular webpage to use these controls.');
  await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['web-page.js']});
  showState(await pageCommand('status'));
  controls.disabled = false;
} catch {
  status.textContent = 'Webpage controls are unavailable here. Use the viewer toolbar for PDFs.';
}

for (const button of modeButtons) {
  button.addEventListener('click', () => run(async () => showState(await pageCommand('mode', button.dataset.mode))));
}
laserToggle.addEventListener('change', () => run(async () =>
  showState(await pageCommand('laser', laserToggle.checked))));
saveButton.addEventListener('click', () => run(saveCapture));
