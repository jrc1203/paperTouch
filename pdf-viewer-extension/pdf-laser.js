// SPDX-License-Identifier: MIT
// Author: JoyRC
import './laser-trail.js';

export function initLaser(list, annotations) {
  const laserButton = document.querySelector('#laser-toggle');
  const laserDot = document.querySelector('#laser-dot');
  const laserTrail = document.querySelector('#laser-trail');
  let laserStroke;
  const laserOn = () => list.classList.contains('laser-active');

  function endLaserStroke() {
    if (!laserStroke) return;
    const {line} = laserStroke;
    laserStroke = undefined;
    laserDot.hidden = true;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fade = line.animate(reducedMotion ? [{opacity: 1}, {opacity: 0}] :
      [1, .62, 1, .62, 1, .62, 1, 0].map(opacity => ({opacity, easing: 'ease-in-out'})), {
      delay: 350, duration: 2450, fill: 'forwards',
    });
    fade.finished.then(() => line.remove()).catch(() => {});
  }

  function setLaser(enabled) {
    if (enabled) annotations.clearTool();
    laserButton.setAttribute('aria-pressed', String(enabled));
    list.classList.toggle('laser-active', enabled);
    laserDot.hidden = true;
    if (!enabled) {
      endLaserStroke();
      laserTrail.replaceChildren();
    }
  }

  laserButton.addEventListener('click', () => setLaser(!laserOn()));
  list.addEventListener('pointerdown', event => {
    if (!laserOn() || event.button !== 0 || laserStroke) return;
    event.preventDefault();
    event.stopPropagation();
    window.getSelection()?.removeAllRanges();
    list.setPointerCapture(event.pointerId);
    const line = globalThis.paperTouchLaser();
    laserTrail.replaceChildren(line);
    line.addPoint(event.clientX, event.clientY);
    laserStroke = {id: event.pointerId, line};
  }, true);
  list.addEventListener('pointermove', event => {
    if (!laserOn()) return;
    laserDot.style.left = `${event.clientX}px`;
    laserDot.style.top = `${event.clientY}px`;
    laserDot.hidden = false;
    if (laserStroke?.id === event.pointerId) {
      laserStroke.line.addPoint(event.clientX, event.clientY);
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
