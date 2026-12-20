// SPDX-License-Identifier: MIT
// Offline regression checks with a fake Chrome API. No real screenshots are taken.
import test from 'node:test';
import assert from 'node:assert/strict';

const ignore = {addListener() {}};
const tab = {id:4,windowId:8,url:'https://example.test/'};
let connect;
globalThis.chrome = {
  runtime:{id:'test', getManifest:()=>({version:'0.1.58'}), onMessage:ignore,
    onInstalled:ignore,onStartup:ignore,onConnect:{addListener(fn){connect=fn;}}},
  notifications:{onClicked:ignore}, alarms:{onAlarm:ignore}, storage:{onChanged:ignore},
  tabs:{}, scripting:{},
};
await import('../pdf-viewer-extension/web-capture.js');

async function capture(sender) {
  let send,reply;
  connect({name:'paperTouch-web-export',sender,
    onMessage:{addListener(fn){send=fn;}},postMessage(value){reply=value;}});
  await send({format:'png'});
  return reply;
}
const sender = {id:'test',frameId:0,documentId:'first',tab};

test('Capture requires the original top-level document',async()=>{
  for (const change of [{frameId:2},{documentId:undefined},{id:'other'}]) {
    const result = await capture({...sender,...change});
    assert.match(result.error,/regular webpage/);
  }
});

test('Changing tabs stops capture before a screenshot is taken', async()=>{
  chrome.tabs.query=async()=>[{...tab,id:6}];
  const result=await capture(sender);
  assert.match(result.error,/original webpage/);
});

test('Reloading at the same URL discards the frame and attempts cleanup',async()=>{
  const calls=[];
  chrome.tabs.query=async()=>[tab];
  chrome.tabs.captureVisibleTab=async()=> 'unused';
  chrome.scripting.executeScript=async({target,args:[command]})=>{
    assert.deepEqual(target,{tabId:4,documentIds:['first']});
    calls.push(command);
    if(command==='status') throw new Error('Original document closed');
    return [{result:{width:100,height:100,x:0,y:0,strokes:[]}}];
  };
  const result=await capture(sender);
  assert.match(result.error,/Original document closed/);
  assert.deepEqual(calls,['beginCapture','tile','status','endCapture']);
});
