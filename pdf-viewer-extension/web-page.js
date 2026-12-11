// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  if (globalThis.paperTouchPage || document.contentType === 'application/pdf' ||
      document.body?.matches(':has(> embed[type="application/pdf"]:only-child)')) return;
  const svgNS = 'http://www.w3.org/2000/svg';
  const root = document.documentElement;
  const tint = document.createElement('div');
  const host = document.createElement('div');
  for (const overlay of [tint, host]) {
    overlay.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;' +
      'pointer-events:none!important;z-index:2147483647!important';
  }
  tint.setAttribute('aria-hidden', 'true');
  const shadow = host.attachShadow({mode: 'closed'});
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    svg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
    .surface { position:absolute; inset:0; touch-action:none; cursor:crosshair; }
    .surface[data-tool="laser"] { cursor:none; }
    .dot { position:absolute; width:7px; height:7px; border-radius:50%; translate:-50% -50%;
      background:#ff3232; box-shadow:0 0 0 2px #ff3838b0,0 0 9px 3px #ff383870; }
    .tray { position:absolute; bottom:14px; left:50%; translate:-50% 0; pointer-events:auto;
      display:flex; gap:4px; padding:5px; border:1px solid #ffffff38; border-radius:14px;
      background:#27292df5; box-shadow:0 6px 22px #0007; }
    button { display:grid; place-items:center; width:34px; height:34px; padding:0;
      border:0; border-radius:9px; color:#fff;
      background:transparent; font:13px system-ui,sans-serif; }
    button svg { position:static; width:18px; height:18px; fill:none; stroke:currentColor;
      stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
    button:hover, button[aria-pressed="true"] { background:#49566a; }
    [hidden] { display:none!important; }
  `);
  shadow.adoptedStyleSheets = [sheet];
  const drawing = document.createElementNS(svgNS, 'svg');
  drawing.setAttribute('aria-hidden', 'true');
  const ink = document.createElementNS(svgNS, 'g');
  const laserInk = document.createElementNS(svgNS, 'g');
  drawing.append(ink, laserInk);
  const surface = document.createElement('div');
  surface.className = 'surface';
  const dot = document.createElement('div');
  dot.className = 'dot';
  dot.hidden = true;
  const tray = document.createElement('div');
  tray.className = 'tray';
  tray.setAttribute('role', 'group');
  tray.setAttribute('aria-label', 'paperTouch markup tools');
  shadow.append(drawing, surface, dot, tray);

  const brushes = {
    pen: {color:'#205bcc', width:3, opacity:1},
    highlight: {color:'#ffda42', width:17, opacity:.42},
    laser: {color:'#ff3038', width:3, opacity:1},
  };
  let strokes = [];
  let active;
  let tool = '';
  let mode = 'normal';
  let toolbar = false;
  let paper = {tint:60, grain:20};
  let capture;
  let captureTimer;

  const tools = [
    ['laser','Laser', 'm4 19 8-8 3 3-8 8H4zM16 8l3-3m0 6h3M13 6V3'],
    ['pen','Pen', 'm4 20 2-7L16 3l5 5L11 18zM4 20l5-5m5-10 5 5'],
    ['highlight','Highlighter', 'M6 15 16 4q1-1 2 0l3 3q1 1 0 2L11 20z m0 0-2 4 3 2 4-1'],
    ['eraser','Eraser', 'm4 13 9-9q1-1 2 0l5 5q1 1 0 2l-9 9H8l-4-4q-1-1 0-3zm4-4 8 8m-5 3h9'],
  ];
  for (const [name, label, pathData] of tools) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tool = name;
    button.title = label;
    button.setAttribute('aria-label', label);
    const icon = document.createElementNS(svgNS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', pathData);
    icon.append(path);
    button.append(icon);
    button.addEventListener('click', () => selectTool(tool === name ? '' : name));
    tray.append(button);
  }
  root.append(host);
  selectTool('');

  function setMode(next) {
    mode = next;
    if (mode === 'normal') {
      tint.remove();
      return;
    }
    const warmth = paper.tint / 100;
    const cream = `rgb(${255 - 17 * warmth} ${255 - 34 * warmth} ${255 - 64 * warmth})`;
    const noise = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".82" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100%" height="100%" opacity="${paper.grain / 250}" filter="url(#n)"/></svg>`;
    tint.style.setProperty('background', mode === 'paper'
      ? `url("data:image/svg+xml,${encodeURIComponent(noise)}") ${cream}` : '#ededed', 'important');
    tint.style.setProperty('mix-blend-mode', mode === 'paper' ? 'multiply' : 'difference', 'important');
    root.insertBefore(tint, host);
  }

  function selectTool(next) {
    finishStroke();
    tool = next;
    tray.hidden = !toolbar;
    surface.hidden = !tool || Boolean(capture);
    surface.style.pointerEvents = surface.hidden ? 'none' : 'auto';
    surface.dataset.tool = tool;
    dot.hidden = true;
    for (const button of tray.children) button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
  }

  function shape(mark, points = mark.points) {
    const line = document.createElementNS(svgNS, 'polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', mark.color);
    line.setAttribute('stroke-width', mark.width);
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    line.setAttribute('opacity', mark.opacity);
    line.setAttribute('points', points.map(point => point.join(',')).join(' '));
    return line;
  }

  function positionInk() {
    const transform = `translate(${-scrollX} ${-scrollY})`;
    ink.setAttribute('transform', transform);
    laserInk.setAttribute('transform', transform);
  }

  function redraw() {
    positionInk();
    ink.replaceChildren(...strokes.filter(mark => mark.tool !== 'laser').map(mark => shape(mark)));
  }

  function location(event) { return [event.clientX + scrollX, event.clientY + scrollY]; }

  function touches(mark, [x, y]) {
    let last = mark.points[0];
    return mark.points.some(point => {
      const [dx, dy] = point.map((n, axis) => n - last[axis]);
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, ((x - last[0]) * dx + (y - last[1]) * dy) / length)) : 0;
      const hit = Math.hypot(x - last[0] - t * dx, y - last[1] - t * dy) <= 6 + mark.width / 2;
      last = point;
      return hit;
    });
  }

  function sample(event) {
    const point = location(event);
    if (active.tool === 'eraser') {
      const from = active.previous ?? point;
      const steps = Math.max(1, Math.ceil(Math.hypot(point[0] - from[0], point[1] - from[1]) / 6));
      for (let i = 1; i <= steps; i++) {
        const samplePoint = from.map((n, axis) => n + (point[axis] - n) * i / steps);
        strokes = strokes.filter(mark => !touches(mark, samplePoint));
      }
      active.previous = point;
      redraw();
    } else if (active.points.length < 4000) {
      active.points.push(point);
      const next = drawing.createSVGPoint();
      [next.x, next.y] = point;
      active.line.points.appendItem(next);
    }
  }

  function finishStroke() {
    if (!active) return;
    const {line, id, ...mark} = active;
    active = undefined;
    if (!line || !mark.points.length) return;
    if (mark.points.length === 1) {
      const extra = drawing.createSVGPoint();
      [extra.x, extra.y] = [mark.points[0][0] + .01, mark.points[0][1]];
      line.points.appendItem(extra);
    }
    strokes.push(mark);
    if (mark.tool !== 'laser') return;
    const frames = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? [1, 0] : [1, .38, 1, .38, 1, .38, 1, 0];
    line.animate(frames.map(opacity => ({opacity})),
        {delay:500, duration:1200, fill:'forwards'}).finished.then(() => line.remove()).catch(() => {});
  }

  surface.addEventListener('pointerdown', event => {
    if (!tool || event.button !== 0 || active) return;
    event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    positionInk();
    if (tool !== 'eraser' && strokes.length >= 250) return;
    active = {id:event.pointerId, tool, ...brushes[tool], points:[]};
    if (tool !== 'eraser') {
      active.line = shape(active);
      (tool === 'laser' ? laserInk : ink).append(active.line);
    } else laserInk.replaceChildren();
    sample(event);
  });
  surface.addEventListener('pointermove', event => {
    if (tool === 'laser') {
      dot.style.left = `${event.clientX}px`;
      dot.style.top = `${event.clientY}px`;
      dot.hidden = false;
    }
    if (active?.id === event.pointerId) sample(event);
  });
  surface.addEventListener('lostpointercapture', finishStroke);
  surface.addEventListener('pointerleave', () => { dot.hidden = true; });
  window.addEventListener('scroll', positionInk, {passive:true});
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && tool) selectTool('');
  });

  function captureState() {
    const scroller = document.scrollingElement;
    const viewport = document.compatMode === 'BackCompat' ? document.body : root;
    return {x:scrollX, y:scrollY, width:innerWidth, height:innerHeight,
      contentWidth:viewport.clientWidth, contentHeight:viewport.clientHeight,
      pageWidth: Math.max(viewport.clientWidth, scroller.scrollWidth),
      pageHeight: Math.max(viewport.clientHeight, scroller.scrollHeight)};
  }

  function endCapture() {
    if (!capture) return;
    clearTimeout(captureTimer);
    window.scrollTo({left:capture.x, top:capture.y, behavior:'instant'});
    capture = undefined;
    host.style.removeProperty('visibility');
    selectTool(tool);
  }

  globalThis.paperTouchPage = async (command, value) => {
    if (command === 'mode' && ['normal','paper','night'].includes(value)) setMode(value);
    if (command === 'paper') {
      for (const key of ['tint', 'grain']) {
        if (Number.isFinite(value?.[key])) paper[key] = Math.max(0, Math.min(100, value[key]));
      }
      if (mode === 'paper') setMode(mode);
    }
    if (command === 'toolbar') {
      toolbar = value === true;
      if (!toolbar) selectTool('');
      tray.hidden = !toolbar;
    }
    if (command === 'beginCapture') {
      if (capture) endCapture();
      finishStroke();
      capture = captureState();
      host.style.setProperty('visibility', 'hidden', 'important');
      captureTimer = setTimeout(endCapture, 5000);
      return {...capture, strokes};
    }
    if (command === 'tile' && capture) {
      clearTimeout(captureTimer);
      captureTimer = setTimeout(endCapture, 5000);
      window.scrollTo({left:value.x, top:value.y, behavior:'instant'});
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return captureState();
    }
    if (command === 'endCapture') endCapture();
    return {mode, toolbar, paper:{...paper}};
  };
})();
