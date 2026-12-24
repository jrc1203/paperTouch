// SPDX-License-Identifier: MIT
// Author: JoyRC
import './laser-trail.js';

export function initLaser(list, annotations) {
  const laserButton = document.querySelector('#laser-toggle');
  const laserDot = document.querySelector('#laser-dot');
  let laserStroke;
  const laserOn = () => list.classList.contains('laser-active');

  function endLaserStroke() {
    if (!laserStroke) return;
    finishSegment();
    laserStroke = undefined;
    laserDot.hidden = true;
  }

  // Each segment belongs to its page and scales with it during zoom and scroll.
  function finishSegment() {
    if (!laserStroke?.layer) return;
    const {layer} = laserStroke;
    laserStroke.layer = undefined;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fade = layer.animate(reducedMotion ? [{opacity: 1}, {opacity: 0}] :
      [1, .62, 1, .62, 1, .62, 1, 0].map(opacity => ({opacity, easing: 'ease-in-out'})), {
      delay: 350, duration: 2450, fill: 'forwards',
    });
    fade.finished.then(() => layer.remove()).catch(() => layer.remove());
  }

  function addPoint(event) {
    const page = document.elementFromPoint(event.clientX, event.clientY)?.closest('.page');
    if (page !== laserStroke.page) {
      finishSegment();
      laserStroke.page = page;
    }
    if (!page) return;
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (!laserStroke.layer) {
      const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      layer.classList.add('page-laser');
      layer.setAttribute('viewBox', '0 0 1000 1000');
      layer.setAttribute('preserveAspectRatio', 'none');
      layer.setAttribute('aria-hidden', 'true');
      const line = globalThis.paperTouchLaser();
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      layer.append(line);
      page.append(layer);
      Object.assign(laserStroke, {layer, line});
    }
    laserStroke.line.addPoint((event.clientX - rect.left) / rect.width * 1000,
      (event.clientY - rect.top) / rect.height * 1000);
  }

  function setLaser(enabled) {
    if (enabled) annotations.clearTool();
    laserButton.setAttribute('aria-pressed', String(enabled));
    list.classList.toggle('laser-active', enabled);
    laserDot.hidden = true;
    if (!enabled) {
      endLaserStroke();

    }
  }

  laserButton.addEventListener('click', () => setLaser(!laserOn()));
  list.addEventListener('pointerdown', event => {
    if (!laserOn() || event.button !== 0 || laserStroke) return;
    event.preventDefault();
    event.stopPropagation();
    window.getSelection()?.removeAllRanges();
    list.setPointerCapture(event.pointerId);
    laserStroke = {id: event.pointerId};
    addPoint(event);
  }, true);
  list.addEventListener('pointermove', event => {
    if (!laserOn()) return;
    laserDot.style.left = `${event.clientX}px`;
    laserDot.style.top = `${event.clientY}px`;
    laserDot.hidden = false;
    if (laserStroke?.id === event.pointerId) {
      addPoint(event);
    }
  });
  list.addEventListener('lostpointercapture', event => {
    if (laserStroke?.id === event.pointerId) endLaserStroke();
  });
  list.addEventListener('click', event => {
    if (!laserOn()) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  list.addEventListener('pointerleave', () => { laserDot.hidden = true; });

  return {laserOn, setLaser};
}
