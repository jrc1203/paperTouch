// SPDX-License-Identifier: MIT
// Author: JoyRC
import {compareVersions, downloadFile, gitBlobHash, listUpdateFiles} from './update-source.js';

const writeAccess = {mode:'readwrite'};

function database() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('paperTouch-update',1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function stored(key,value,write = false) {
  const db = await database();
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('state',write ? 'readwrite' : 'readonly');
      const state = tx.objectStore('state');
      const request = !write ? state.get(key) : value === undefined ? state.delete(key) : state.put(value,key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Could not save update state.'));
    });
  } finally {
    db.close();
  }
}

export function selectedFolder() { return stored('folder'); }
export function pendingInstallation() { return stored('journal'); }

async function fileLocation(root,path,create = false) {
  const parts = path.split('/');
  const name = parts.pop();
  let directory = root;
  for (const item of parts) directory = await directory.getDirectoryHandle(item,{create});
  return {directory,name};
}

async function readFile(root,path) {
  try {
    const {directory,name} = await fileLocation(root,path);
    return await (await (await directory.getFileHandle(name)).getFile()).arrayBuffer();
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
    return null;
  }
}

async function putFile(root,path,data) {
  const {directory,name} = await fileLocation(root,path,true);
  const file = await directory.getFileHandle(name,{create:true});
  const writer = await file.createWritable();
  try {
    await writer.write(data);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

async function removeFile(root,path) {
  try {
    const {directory,name} = await fileLocation(root,path);
    await directory.removeEntry(name);
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
  }
}

async function verifyFolder(root) {
  if (!await readFile(root,'manifest.json')) {
    throw new Error('Choose the folder you loaded in Chrome, the one containing manifest.json.');
  }
  // A second copy can have the same manifest. Only the loaded folder serves this local probe.
  const marker = 'rho-update-' + crypto.randomUUID() + '.txt';
  const text = crypto.randomUUID();
  try {
    await putFile(root,marker,text);
    const response = await fetch(chrome.runtime.getURL(marker),{cache:'no-store'}).catch(() => null);
    if (!response?.ok || await response.text() !== text) {
      throw new Error('This is a different copy. Select the folder Chrome has loaded.');
    }
  } finally {
    await removeFile(root,marker);
  }
}

export async function chooseFolder() {
  if (typeof showDirectoryPicker !== 'function') throw new Error('This Chrome setup cannot grant folder access.');
  const root = await showDirectoryPicker({...writeAccess,id:'paperTouch-update-folder'});
  await verifyFolder(root);
  await stored('folder',root,true);
  return root;
}

export async function ensureFolderAccess(root) {
  if (await root.queryPermission(writeAccess) !== 'granted' &&
      await root.requestPermission(writeAccess) !== 'granted') {
    throw new Error('Chrome needs permission to write to the selected folder.');
  }
}

async function rollback(root,journal) {
  for (const {path,original} of journal.files) {
    if (original === null) await removeFile(root,path);
    else await putFile(root,path,original);
  }
  await stored('journal',undefined,true);
}

export async function recoverInstallation(root) {
  await verifyFolder(root);
  const journal = await pendingInstallation();
  if (journal?.status === 'writing') await rollback(root,journal);
}

export async function installUpdate(root,update,progress) {
  await verifyFolder(root);
  const previous = await pendingInstallation();
  if (previous?.status === 'writing') throw new Error('Restore the interrupted update first.');
  const running = chrome.runtime.getManifest();
  const onDisk = JSON.parse(new TextDecoder().decode(await readFile(root,'manifest.json')));
  if (onDisk.version !== running.version) throw new Error('Reload Chrome’s extension before installing another update.');
  if (compareVersions(update.version,running.version) <= 0) throw new Error('This version is already installed.');
  const files = await listUpdateFiles(update);
  const changes = [];
  let checked = 0;
  // Validate every changed file before writing any of them.
  for (let offset = 0; offset < files.length; offset += 6) {
    const batch = await Promise.all(files.slice(offset,offset + 6).map(async file => {
      const original = await readFile(root,file.path);
      if (original && await gitBlobHash(original) === file.sha) return null;
      return {path:file.path,original,updated:await downloadFile(update,file)};
    }));
    changes.push(...batch.filter(Boolean));
    checked += batch.length;
    progress(`Checking and downloading files · ${checked} / ${files.length}`);
  }
  const manifestChange = changes.find(file => file.path === 'manifest.json');
  if (!manifestChange) throw new Error('The update did not contain a new manifest.');
  const next = JSON.parse(new TextDecoder().decode(manifestChange.updated));
  if (next.version !== update.version || next.manifest_version !== running.manifest_version || next.key !== running.key) {
    throw new Error('The update version or extension identity did not match.');
  }
  const chromeVersion = navigator.userAgent.match(/Chrome\/(\d+)/)?.[1];
  if (next.minimum_chrome_version && chromeVersion &&
      Number(next.minimum_chrome_version.split('.')[0]) > Number(chromeVersion)) {
    throw new Error(`This update requires Chrome ${next.minimum_chrome_version} or newer.`);
  }
  validateEntryPoints(next,files);
  // Commit the manifest last so Chrome sees the new version after the other files are ready.
  const writes = [...changes.filter(file => file !== manifestChange),manifestChange];
  const journal = {status:'writing',version:update.version,
    files:writes.map(({path,original}) => ({path,original}))};
  await stored('journal',journal,true);
  try {
    for (const [index,file] of writes.entries()) {
      progress(`Installing · ${index + 1} / ${writes.length}`);
      await putFile(root,file.path,file.updated);
    }
    await stored('journal',{status:'ready',version:update.version},true);
  } catch (error) {
    try { await rollback(root,journal); }
    catch { throw new Error('The update was interrupted. Open Settings to restore the previous files.'); }
    throw new Error(`The previous files were restored. ${error.message}`);
  }
}

export function validateEntryPoints(next,files) {
  const paths = new Set(files.map(file => file.path));
  const viewer = next.mime_types_handler?.['application/pdf']?.handler_url;
  if (!viewer) throw new Error('The update is missing the PDF viewer registration.');
  const required = [viewer,next.action?.default_popup,next.options_ui?.page,next.background?.service_worker,
    ...Object.values(next.icons ?? {}), ...(next.content_scripts ?? []).flatMap(script =>
      [...(script.js ?? []), ...(script.css ?? [])])].filter(Boolean);
  if (required.some(path => !paths.has(path))) {
    throw new Error('The update is missing a file referenced in its manifest.');
  }
}
