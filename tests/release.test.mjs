// SPDX-License-Identifier: MIT
// Run with Node 24 from the repository root: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {pdfFilename, suggestedFilename} from '../pdf-viewer-extension/pdf-filename.js';
import {validateEntryPoints} from '../pdf-viewer-extension/update-folder.js';
import {compareVersions, listUpdateFiles, downloadFile, gitBlobHash} from '../pdf-viewer-extension/update-source.js';

const root = new URL('../pdf-viewer-extension/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', root)));
const files = (await readdir(root, {recursive:true})).map(path => ({path:path.replaceAll('\\','/')}));
const name = (url, title, header) => suggestedFilename(url, pdfFilename(url), title, header);

test('Local names preserve spaces and Unicode instead of the document title', () => {
  assert.equal(name('file:///Books/Analog%20α.pdf','title'), 'Analog α.pdf');
});
test('Online names prefer the server filename, then the URL, then the title', () => {
  const url = 'https://example.test/Notes.pdf?token=unused';
  assert.equal(name(url,'Title',"inline; filename*=UTF-8''New%20Notes.pdf"), 'New Notes.pdf');
  assert.equal(name(url,'Title'), 'Notes.pdf');
  assert.equal(name('https://example.test/preview','Course'), 'Course.pdf');
});
test('Windows filenames stay readable and inside a single path component', () => {
  const url = 'https://example.test/preview';
  assert.equal(name(url,'Draft: A?'), 'Draft_ A_.pdf');
  assert.equal(name(url,'CON'), '_CON.pdf');
  assert.equal(name(url,'Report\u202e'), 'Report.pdf');
  assert.equal(name(url,'','inline; filename="folder/Final.pdf"'), 'Final.pdf');
});
test('Current package contains its declared entry points', () => {
  validateEntryPoints(manifest,files);
  assert.throws(()=>validateEntryPoints(manifest,files.filter(f=>f.path!=='viewer.html')), /missing/);
  assert.throws(()=>validateEntryPoints({...manifest,mime_types_handler:null},files), /registration/);
});
test('Versions sort numerically', () => {
  assert.ok(compareVersions('0.1.100','0.1.99') > 0);
  assert.equal(compareVersions('1.0','1.0.0'),0);
});

const update = {commit:'a'.repeat(40),version:'0.1.58'};
test('Incomplete repository responses stop the update before writing', async t => {
  const replies = [{sha:update.commit,tree:{sha:'b'.repeat(40)}},{tree:[],truncated:true}];
  t.mock.method(globalThis,'fetch',async()=>Response.json(replies.shift()));
  await assert.rejects(listUpdateFiles(update), /incomplete/);
});
test('Verified bytes are required before an update can be installed', async t => {
  const original = new TextEncoder().encode('abc');
  const file = {path:'viewer.html',size:3,sha:await gitBlobHash(original.buffer)};
  const replies = ['abc','def','longer'];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    return new Response(replies.shift());
  });
  assert.deepEqual(new Uint8Array(await downloadFile(update,file)),original);
  await assert.rejects(downloadFile(update,file),/verification failed/);
  await assert.rejects(downloadFile(update,file),/Unexpected size/);
});
