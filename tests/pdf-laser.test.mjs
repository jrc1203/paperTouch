import test from 'node:test';
import assert from 'node:assert/strict';
import {initLaser} from '../pdf-viewer-extension/pdf-laser.js';

test('PDF laser keeps separate page layers and independent fades', () => {
  const handlers = {};
  const makeLayer = () => ({
    children: [], classList: {add() {}}, setAttribute() {},
    append(child) { this.children.push(child); },
    remove() { this.removed = true; },
    animate() { return {finished: new Promise(() => {})}; },
  });
  const pages = [0, 1].map(() => ({
    children: [], closest() { return this; },
    append(child) { this.children.push(child); },
    getBoundingClientRect() { return {left: 0, top: 0, width: 100, height: 100}; },
  }));
  let page = pages[0];
  const button = {addEventListener() {}, setAttribute() {}};
  const dot = {style: {}};
  globalThis.document = {
    querySelector: selector => selector === '#laser-toggle' ? button : dot,
    elementFromPoint: () => page,
    createElementNS: (_, tag) => tag === 'svg' ? makeLayer() : {
      style: {}, setAttribute() {}, addPoint() {},
    },
  };
  globalThis.window = {getSelection: () => null};
  globalThis.matchMedia = () => ({matches: false});
  const list = {
    classList: {contains: () => true},
    addEventListener: (name, fn) => { handlers[name] = fn; },
    setPointerCapture() {},
  };
  initLaser(list, {});
  const event = {button: 0, pointerId: 1, clientX: 20, clientY: 30,
    preventDefault() {}, stopPropagation() {}};
  handlers.pointerdown(event);
  handlers.lostpointercapture(event);
  handlers.pointerdown(event);
  assert.equal(pages[0].children.length, 2);
  page = pages[1];
  handlers.pointermove(event);
  assert.equal(pages[1].children.length, 1);
  assert.equal(pages[0].children[0].removed, undefined);
  handlers.lostpointercapture(event);
});
