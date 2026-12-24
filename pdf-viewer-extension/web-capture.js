// SPDX-License-Identifier: MIT
// Author: JoyRC
import {drawMarks, imagePdf} from './web-export.js';
import {loadWebTools} from './web-loader.js';
import './update-reminders.js';
import {waitForDownload} from './download-status.js';

let exporting = false;
let lastCapture = -Infinity;

chrome.runtime.onInstalled.addListener(async () => {
  // Version 0.1.38 registered a separate script for each opted-in site.
  const scripts = await chrome.scripting.getRegisteredContentScripts();
  const ids = scripts.map(script => script.id).filter(id => id.startsWith('paperTouch-dark-'));
  if (ids.length) await chrome.scripting.unregisterContentScripts({ids});
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === 'paperTouch-top-level-pdf' && sender.url === chrome.runtime.getURL('viewer.html')
      && Number.isInteger(message.tabId)) {
    chrome.tabs.sendMessage(message.tabId, {type:'paperTouch-suspend-web-theme'}, {frameId:0}).catch(() => {});
    return false;
  }
  if (message?.type === 'paperTouch-web-context' && sender.tab && sender.frameId === 0) {
    chrome.runtime.sendMessage({type:'paperTouch-is-pdf', tabId:sender.tab.id})
      .then(result => reply(result === true), () => reply(false));
    return true;
  }
  if (message?.type === 'paperTouch-load-web-tools' && sender.id === chrome.runtime.id &&
      sender.frameId === 0 && sender.tab && sender.documentId && /^https?:\/\//.test(sender.url ?? '')) {
    loadWebTools({tabId:sender.tab.id, documentIds:[sender.documentId]}, {dark:message.dark === true})
      .then(() => reply({ok:true}), error => reply({error:error.message}));
    return true;
  }
  return false;
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'paperTouch-web-export') return;
  const sender = port.sender;
  port.onMessage.addListener(async message => {
    const respond = result => {
      try { port.postMessage(result); } catch { /* The page closed. */ }
    };
    if (sender?.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab || !sender.documentId ||
        !/^https?:\/\//.test(sender.url || sender.tab.url || '') ||
        !['pdf', 'png'].includes(message?.format)) {
      respond({error:'Open the markup toolbar on a regular webpage before saving.'});
      return;
    }
    if (exporting) {
      respond({error:'An export is already running.'});
      return;
    }
    exporting = true;
    try {
      await exportTab({...sender.tab, url:sender.tab.url || sender.url}, sender.documentId, message.format,
          message.includeLaser === true);
      respond({ok:true});
    } catch (error) {
      respond({error:error?.message || String(error)});
    } finally {
      exporting = false;
    }
  });
});

async function exportTab(tab, documentId, format, includeLaser) {
  // A reload can keep both the URL and tab ID while replacing the document.
  const target = {tabId: tab.id, documentIds: [documentId]};
  async function pageCommand(command, value = null) {
    const [{result}] = await chrome.scripting.executeScript({
      target,
      func: (name, argument) => globalThis.paperTouchPage?.(name, argument),
      args: [command, value],
    });
    if (!result) throw new Error('This page does not support webpage controls.');
    return result;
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
    await pageCommand('status');
    return createImageBitmap(await (await fetch(data)).blob());
  }

  function composite(image, viewport, area, marks) {
    const scaleX = image.width / viewport.width;
    const scaleY = image.height / viewport.height;
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(area.width * scaleX)),
        Math.max(1, Math.round(area.height * scaleY)));
    const context = canvas.getContext('2d', {alpha:false});
    context.drawImage(image, (area.x - viewport.x) * scaleX, (area.y - viewport.y) * scaleY,
        canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    image.close();
    context.scale(scaleX, scaleY);
    context.translate(-area.x, -area.y);
    drawMarks(context, marks);
    return canvas;
  }

  function encode(canvas, type, quality) {
    return canvas.convertToBlob({type, quality});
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

  async function dataUrl(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunks = [];
    // A multiple of three keeps adjacent base64 chunks joinable.
    for (let i = 0; i < bytes.length; i += 24_576) {
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24_576))));
    }
    return `data:${blob.type};base64,${chunks.join('')}`;
  }

  async function save(format, includeLaser) {
    const snapshot = await pageCommand('beginCapture', includeLaser);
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
    const id = await chrome.downloads.download({url:await dataUrl(blob), filename, saveAs:true});
    if (!await waitForDownload(id)) throw new Error('The webpage download did not complete.');
  }
  await verifyActiveTab();
  await save(format, includeLaser);
}
