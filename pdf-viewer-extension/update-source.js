// SPDX-License-Identifier: MIT
// Author: JoyRC
export const repository = 'https://github.com/jrc1203/paperTouch';
const api = 'https://api.github.com/repos/jrc1203/paperTouch';
const raw = 'https://raw.githubusercontent.com/jrc1203/paperTouch';
const folder = 'pdf-viewer-extension/';
const shaPattern = /^[0-9a-f]{40}$/;
const versionPattern = /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/;
const maximumFileSize = 16 * 1024 * 1024;
const maximumTotalSize = 64 * 1024 * 1024;

export function compareVersions(a,b) {
  const aa = a.split('.').map(Number);
  const bb = b.split('.').map(Number);
  for (let index = 0; index < Math.max(aa.length,bb.length); index++) {
    const difference = (aa[index] ?? 0) - (bb[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

async function request(url) {
  const response = await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
    cache:'no-store',signal:AbortSignal.timeout(30_000)});
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}. Try again later.`);
  return response;
}

export async function checkForUpdate(current) {
  const tags = await (await request(api + '/tags?per_page=100')).json();
  if (!Array.isArray(tags)) throw new Error('GitHub returned an unexpected tag list.');
  const versions = tags.map(tag => ({version: tag.name?.slice(1), commit: tag.commit?.sha, name:tag.name}))
    .filter(tag => tag.name?.startsWith('v') && versionPattern.test(tag.version) &&
      shaPattern.test(tag.commit) && tag.version.split('.').every(part => Number(part) <= 65535));
  versions.sort((a,b) => compareVersions(b.version,a.version));
  return versions[0] && compareVersions(versions[0].version,current) > 0 ? versions[0] : null;
}

function safePath(path) {
  return path.length <= 200 && path.split('/').every(part =>
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(part) && !part.endsWith('.') &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}

export async function listUpdateFiles(update) {
  if (!update || !shaPattern.test(update.commit) || !versionPattern.test(update.version)) {
    throw new Error('Check GitHub again to select an update.');
  }
  const commit = await (await request(`${api}/git/commits/${update.commit}`)).json();
  if (commit.sha !== update.commit || !shaPattern.test(commit.tree?.sha)) {
    throw new Error('GitHub did not return the pinned update commit.');
  }
  const data = await (await request(`${api}/git/trees/${commit.tree.sha}?recursive=1`)).json();
  if (!Array.isArray(data.tree) || data.truncated !== false) throw new Error('GitHub returned an incomplete file list.');
  const files = data.tree.filter(item => item.path?.startsWith(folder) && item.type !== 'tree')
    .map(item => ({...item,path:item.path.slice(folder.length)}));
  const seen = new Set();
  let size = 0;
  for (const file of files) {
    const key = file.path.toLowerCase();
    if (!safePath(file.path) || seen.has(key) || file.type !== 'blob' ||
        !['100644','100755'].includes(file.mode) || !shaPattern.test(file.sha) ||
        !Number.isInteger(file.size) || file.size < 0 || file.size > maximumFileSize) {
      throw new Error('The update contains an unsupported file entry.');
    }
    seen.add(key);
    size += file.size;
  }
  if (!files.some(file => file.path === 'manifest.json') || size > maximumTotalSize || files.length > 3000) {
    throw new Error('The update is incomplete or exceeds the download limit.');
  }
  return files;
}

export async function gitBlobHash(bytes) {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const blob = new Uint8Array(header.length + bytes.byteLength);
  blob.set(header);
  blob.set(new Uint8Array(bytes),header.length);
  const digest = await crypto.subtle.digest('SHA-1',blob);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2,'0')).join('');
}

export async function downloadFile(update,file) {
  const path = file.path.split('/').map(encodeURIComponent).join('/');
  const response = await request(`${raw}/${update.commit}/${folder}${path}`);
  const reader = response.body.getReader();
  const data = new Uint8Array(file.size);
  let length = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (length + value.length > data.length) throw new Error(`Unexpected size for ${file.path}.`);
      data.set(value,length);
      length += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (length !== file.size || await gitBlobHash(data.buffer) !== file.sha) {
    throw new Error(`GitHub verification failed for ${file.path}.`);
  }
  return data.buffer;
}
