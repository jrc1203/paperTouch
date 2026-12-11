// SPDX-License-Identifier: MIT
// Author: JoyRC
// Runs in Chrome's isolated world on the current tab after the popup is opened.
(() => {
  if (globalThis.paperTouchPage) return;
  if (document.contentType === 'application/pdf' ||
      document.body?.matches(':has(> embed[type="application/pdf"]:only-child)')) return;
  let mode = 'normal';
  let laser = false;
  let active;
  let strokes = [];
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const tint = document.createElement('div');
  const host = document.createElement('div');
  for (const overlay of [tint, host]) {
    overlay.setAttribute('aria-hidden', 'true');
    // Important inline declarations keep page styles from intercepting the overlay.
    overlay.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;' +
      'pointer-events:none!important;z-index:2147483647!important';
  }
  const shadow = host.attachShadow({mode: 'closed'});
  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    svg { width:100%; height:100%; overflow:hidden; pointer-events:none }
    .input { position:absolute; inset:0; cursor:none; touch-action:none; }
    polyline { fill:none; stroke:#ff3038; stroke-width:2.5; stroke-linecap:round;
      stroke-linejoin:round; filter:drop-shadow(0 0 2px #ff3038) drop-shadow(0 0 5px #ff303890); }
    .dot { position:absolute; width:7px; height:7px; border-radius:50%;
      translate:-50% -50%; background:#ff3232; pointer-events:none;
      box-shadow:0 0 0 2px #ff3838b0, 0 0 9px 3px #ff383870; }
  `);
  shadow.adoptedStyleSheets = [styles];
  const trail = document.createElementNS(svgNamespace, 'svg');
  const input = document.createElement('div');
  const dot = document.createElement('div');
  input.className = 'input';
  dot.className = 'dot';
  dot.hidden = true;
  shadow.append(trail, input, dot);

  function setMode(next) {
    mode = next;
    if (mode === 'normal') {
      tint.remove();
      return;
    }
    const paper = mode === 'paper';
    const texture = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='150' height='150'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' opacity='.1' filter='url(%23n)'/%3E%3C/svg%3E\")";
    tint.style.setProperty('background', paper ? `#f5ecd8 ${texture}` : '#ededed', 'important');
    tint.style.setProperty('mix-blend-mode', paper ? 'multiply' : 'difference', 'important');
    document.documentElement.append(tint);
    if (laser) document.documentElement.append(host);
  }

  function setLaser(enabled) {
    laser = enabled;
    dot.hidden = true;
    input.style.pointerEvents = enabled ? 'auto' : 'none';
    if (enabled) document.documentElement.append(host);
    else {
      finishStroke();
      trail.replaceChildren();
      host.remove();
    }
  }

  function addPoint(event) {
    if (active.points.length >= 2000) return;
    const {clientX: x, clientY: y} = event;
    active.points.push([x + scrollX, y + scrollY]);
    const point = trail.createSVGPoint();
    point.x = x;
    point.y = y;
    active.line.points.appendItem(point);
  }

  function finishStroke() {
    if (!active) return;
    const {line, points} = active;
    active = null;
    if (points.length) strokes = [...strokes.slice(-49), points];
    const frames = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? [1, 0] : [1, .38, 1, .38, 1, .38, 1, 0];
    line.animate(frames.map(opacity => ({opacity})),
        {delay: 500, duration: 1200, fill: 'forwards'}).finished.then(() => line.remove()).catch(() => {});
  }

  input.addEventListener('pointerdown', event => {
    if (event.button !== 0 || active) return;
    event.preventDefault();
    input.setPointerCapture(event.pointerId);
    const line = document.createElementNS(svgNamespace, 'polyline');
    trail.append(line);
    active = {id: event.pointerId, line, points: []};
    addPoint(event);
  });
  input.addEventListener('pointermove', event => {
    dot.style.left = `${event.clientX}px`;
    dot.style.top = `${event.clientY}px`;
    dot.hidden = false;
    if (active?.id === event.pointerId) addPoint(event);
  });
  input.addEventListener('lostpointercapture', finishStroke);
  input.addEventListener('pointerleave', () => { dot.hidden = true; });
  window.addEventListener('scroll', () => {
    finishStroke();
    trail.replaceChildren();
  }, {passive: true});
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && laser) setLaser(false);
  });

  globalThis.paperTouchPage = (command, value) => {
    if (command === 'mode' && ['normal', 'paper', 'night'].includes(value)) setMode(value);
    if (command === 'laser') setLaser(value === true);
    if (command === 'capture') {
      // Hide transient marks so the snapshot can composite each retained stroke once.
      trail.replaceChildren();
      dot.hidden = true;
      return {x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, strokes};
    }
    return {mode, laser, hasMarks: strokes.length > 0};
  };
})();
