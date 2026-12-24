// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  if (globalThis.paperTouchPage || document.contentType === 'application/pdf' ||
      document.body?.matches(':has(> embed[type="application/pdf"]:only-child)')) return;
  const svgNS = 'http://www.w3.org/2000/svg';
  let root = document.documentElement;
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
    .surface[data-tool="pen"] { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M3 21l2-6L16 4q2-2 4 0t0 4L9 19z' fill='%23fff' stroke='%23252a30' stroke-width='1.8' stroke-linejoin='round'/%3E%3Cpath d='m13 7 4 4' stroke='%23252a30' stroke-width='1.5'/%3E%3C/svg%3E") 3 21, crosshair; }
    .surface[data-tool="delete"] { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24'%3E%3Cpath d='m3 15 10-11q1-1 2 0l6 6q1 1 0 2l-8 8H7z' fill='%23f7d7e2' stroke='%23252a30' stroke-width='1.7' stroke-linejoin='round'/%3E%3Cpath d='m7 11 9 8' stroke='%23252a30' stroke-width='1.5'/%3E%3C/svg%3E") 2 10, crosshair; }
    .surface[data-tool="note"] { cursor:text; }
    .surface[data-tool="laser"] { cursor:none; }
    .dot { position:absolute; width:7px; height:7px; border-radius:50%; translate:-50% -50%;
      background:#ff3232; box-shadow:0 0 0 2px #ff3838b0,0 0 9px 3px #ff383870; }
    .handle { position:absolute; bottom:0; left:50%; translate:-50% 0; pointer-events:auto;
      background:#27292d; color:white; width:64px; height:24px; padding:0; border-radius:10px 10px 0 0; }
    .handle[aria-expanded=true] { bottom:6px; border-radius:0 0 10px 10px; }
    .handle::before { content:''; display:inline-block; width:9px; height:9px;
      border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:translateY(2px) rotate(225deg); }
    .handle[aria-expanded=true]::before { transform:translateY(-3px) rotate(45deg); }
    .tray { position:absolute; bottom:30px; left:50%; translate:-50% 0; pointer-events:auto;
      display:flex; align-items:center; gap:4px; padding:6px; border:1px solid #4a505a;
      border-radius:16px; background:#27292df5; box-shadow:0 6px 22px #0007;
      color:#eef2f6; font:13px system-ui,sans-serif; max-width:calc(100% - 16px); }
    button { color:inherit; border:0; background:transparent; border-radius:10px;
      padding:6px; font:inherit; cursor:pointer; }
    button:hover, button[aria-pressed="true"], button[aria-expanded="true"] { background:#49566a; }
    button:disabled { opacity:.45; cursor:default; }
    .icon-button { display:grid; place-items:center; width:32px; height:32px; padding:0; }
    button svg { position:static; width:18px; height:18px; fill:none; stroke:currentColor;
      stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
    .highlighter-body { fill:var(--highlight-color,#ffd442); stroke:#27292d; }
    #annotation-style { display:flex; gap:4px; padding-inline-start:5px; margin-inline-start:2px;
      border-inline-start:1px solid #ffffff38; }
    .annotation-picker { position:absolute; inset:auto 0 calc(100% + 8px) auto;
      background:#27292d; border:1px solid #4a505a; border-radius:12px;
      padding:9px; box-shadow:0 6px 24px #0008; white-space:nowrap; }
    #annotation-sizes { display:flex; gap:5px; }
    #annotation-colors { display:grid; grid-template-columns:repeat(5,28px); gap:9px; }
    .annotation-swatch, #annotation-color-toggle span { width:22px; height:22px; padding:0;
      background:var(--swatch); border:1px solid #ffffff80; border-radius:50%; }
    #annotation-color-toggle span { width:17px; height:17px; }
    .annotation-swatch[aria-pressed="true"] { outline:2px solid #acc3ff; outline-offset:2px; }
    #annotation-size-toggle span, .annotation-preset span { width:13px;
      height:calc(1px + var(--preset,2) * .85px); border-radius:5px;
      background:currentColor; transform:rotate(-45deg); }
    #annotation-export[data-unsaved] { color:#ffc4cd; background:#682f40; }
    #web-save-menu button, #web-save-menu label { display:block; }
    #web-save-menu p { margin:4px; white-space:normal; }
    .notes { position:absolute; inset:0; pointer-events:none; }
    .note { position:absolute; max-width:200px; max-height:96px; overflow:hidden; white-space:pre-wrap;
      overflow-wrap:anywhere; text-align:left; color:#122237; background:#e8f2ffdf;
      border:1px solid #ffffffd9; backdrop-filter:blur(4px); box-shadow:0 2px 6px #22364a44;
      pointer-events:auto; font:13px system-ui,sans-serif; }
    dialog { pointer-events:auto; color:#eef2f6; background:#27292d; border:1px solid #4a505a; border-radius:12px;
      font:13px system-ui,sans-serif; }
    dialog label, dialog textarea { display:block; margin-bottom:8px; }
    dialog textarea { max-width:70vw; width:260px; }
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
  const notes = document.createElement('div');
  notes.className = 'notes';
  shadow.append(drawing, notes, surface, dot);
  root.append(host);

  // Some sites replace the document or remove unfamiliar children. Reuse the
  // original shadow tree so the user's strokes and listeners survive.
  function reconnectLayers() {
    root = document.documentElement;
    if (host.parentNode !== root) root.append(host);
    if ((mode === 'paper' || mode === 'inverted') && tint.nextSibling !== host) {
      root.insertBefore(tint, host);
    }
  }

  const palette = {
    highlight:['#ffa1c6','#fff1a8','#a2e3be','#a9c4ff','#ffc395','#dcc3ff','#ff857f','#ffd442','#cdf480','#76df98','#83b2ff','#c4a3ff'],
    pen:['#202124','#565d66','#989fa8','#d4d8df','#ffffff','#f19791','#ffda57','#7bd5a0','#9baafb','#eed3b3','#e24542','#f08a24','#21834b','#3266d6','#8646bd','#8c2632','#815945','#007f8a','#233c81','#ad327c'],
  };
  const presets = {pen:[1,2,3,5,8], highlight:[4,7,10,14,18]};
  const brush = {pen:{color:'#e24542', size:2}, highlight:{color:'#ffd442', size:3}};
  let strokes = [];
  let laserMarks = [];
  const undo = [];
  const redo = [];
  let active;
  let tool = '';
  let mode = 'normal';
  let toolbar = false;
  const paperDefaults = {tint:60, grain:20};
  let paper = {...paperDefaults};
  let dark = globalThis.paperTouchDark?.defaults;
  let capture;
  let captureTimer;
  let tray;
  let handle;

  let disabled = false;

  function showToolbar(open, keepHandle = false) {
    toolbar = open;

    if (!open) selectTool('');
    if (!tray) return;
    tray.hidden = !open;
    handle.hidden = !open && !keepHandle;
    handle.title = open ? 'Collapse markup toolbar' : 'Show markup toolbar';
    handle.setAttribute('aria-label', handle.title);
    handle.setAttribute('aria-expanded', String(open));
  }
  let dialog;
  let picker;
  let eraserMode = 'whole';
  let editingNote;
  let exporting = false;
  let dirty = false;
  const get = id => shadow.getElementById(id);

  function warnUnsaved(event) {
    if (!strokes.length) return;
    event.preventDefault();
    event.returnValue = true;
  }

  function setDirty(value) {
    dirty = value;
    if (value) window.addEventListener('beforeunload',warnUnsaved);
    else window.removeEventListener('beforeunload',warnUnsaved);
  }

  function build(node) {
    if (typeof node === 'string') return document.createTextNode(node);
    const element = document.createElementNS(node.namespace, node.name);
    for (const [name, value] of node.attributes) element.setAttribute(name, value);
    element.append(...node.children.map(build));
    return element;
  }

  function init(parts) {
    if (tray) return;
    tray = build(parts.tray);
    tray.classList.add('tray');
    dialog = build(parts.note);
    const laser = build(parts.laser);
    laser.dataset.tool = 'laser';
    tray.prepend(laser);
    tray.append(...parts.history.map(build));
    handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'handle';
    handle.hidden = true;
    handle.addEventListener('click', () => showToolbar(!toolbar, true));
    shadow.append(tray, handle, dialog);
    const save = get('annotation-export');
    save.setAttribute('aria-label','Save annotated webpage');
    save.title = 'Save annotated webpage';
    save.setAttribute('aria-expanded','false');
    const menu = document.createElement('div');
    menu.id = 'web-save-menu';
    menu.className = 'annotation-picker';
    menu.hidden = true;
    const choice = document.createElement('label');
    const include = document.createElement('input');
    include.type = 'checkbox';
    choice.append(include, ' Include laser marks');
    menu.append(choice);
    for (const [format, label] of [['pdf','Save full-page PDF'], ['png','Save visible PNG']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', async () => {
        if (exporting) return;
        // Save As can stay open while the user adds more marks.
        const submitted = strokes;
        exporting = true;
        status.textContent = 'Capturing…';
        try {
          const result = await new Promise((resolve, reject) => {
            const port = chrome.runtime.connect({name:'paperTouch-web-export'});
            port.onDisconnect.addListener(() => reject(new Error(
                chrome.runtime.lastError?.message || 'The webpage export connection closed.')));
            port.onMessage.addListener(reply => {
              resolve(reply);
              port.disconnect();
            });
            port.postMessage({format, includeLaser:include.checked});
          });
          if (result?.error || !result?.ok) throw new Error(result?.error || 'Could not save the webpage.');
          if (format === 'pdf' && strokes === submitted) setDirty(false);
          include.checked = false;
          status.textContent = strokes === submitted ? 'Webpage saved.' : 'Saved. Newer edits are still unsaved.';
        } catch (error) {
          status.textContent = error.message;
        } finally {
          exporting = false;
          refreshControls();
        }
      });
      menu.append(button);
    }
    const status = document.createElement('p');
    status.setAttribute('role','status');
    menu.append(status);
    tray.append(menu);
    save.addEventListener('click', () => showPicker(picker === menu ? null : menu));

    for (const button of tray.querySelectorAll('[data-tool]')) {
      button.addEventListener('click', () => {
        const next = button.dataset.tool;
        if (next === 'delete') {
          if (tool !== next) selectTool(next);
          const options = get('annotation-erasers');
          showPicker(picker === options ? null : options);
        } else selectTool(tool === next ? '' : next);
      });
    }
    for (const button of get('annotation-erasers').children) {
      button.addEventListener('click', () => {
        eraserMode = button.dataset.erase;
        for (const item of button.parentElement.children) item.setAttribute('aria-pressed', String(item === button));
        showPicker(null);
      });
    }
    for (const [toggle,panel] of [['annotation-size-toggle','annotation-sizes'],['annotation-color-toggle','annotation-colors']]) {
      get(toggle).addEventListener('click', () => showPicker(picker === get(panel) ? null : get(panel)));
    }
    get('annotation-undo').addEventListener('click', () => restore(undo, redo));
    get('annotation-redo').addEventListener('click', () => restore(redo, undo));
    dialog.addEventListener('submit', event => {
      if (event.submitter?.value === 'cancel') return;
      event.preventDefault();
      const text = dialog.querySelector('textarea').value.trim();
      if (event.submitter?.value === 'delete') {
        remember();
        strokes = strokes.filter(mark => mark !== editingNote);
      } else {
        if (!text) return;
        remember();
        const note = {...editingNote, text};
        strokes = strokes.includes(editingNote) ? strokes.map(mark => mark === editingNote ? note : mark)
          : [...strokes, note];
      }
      dialog.close();
      redraw();
    });
    selectTool('');
  }

  function showPicker(panel) {
    picker = panel;
    for (const item of tray.querySelectorAll('.annotation-picker')) item.hidden = item !== panel;
    for (const [control, target] of [['annotation-export','web-save-menu'],
      ['annotation-size-toggle','annotation-sizes'],['annotation-color-toggle','annotation-colors']]) {
      get(control).setAttribute('aria-expanded',String(panel === get(target)));
    }
  }

  function refreshControls() {
    if (!tray) return;
    get('annotation-undo').disabled = !undo.length;
    get('annotation-redo').disabled = !redo.length;
    get('annotation-export').toggleAttribute('data-unsaved', dirty);
    tray.style.setProperty('--highlight-color',brush.highlight.color);
  }

  function remember() {
    undo.push(strokes);
    if (undo.length > 50) undo.shift();
    redo.length = 0;
    setDirty(true);
  }

  function restore(from, to) {
    if (!from.length) return;
    to.push(strokes);
    strokes = from.pop();
    setDirty(true);
    redraw();
  }

  function openNote(mark) {
    editingNote = mark;
    dialog.querySelector('textarea').value = mark.text || '';
    dialog.querySelector('[value="delete"]').hidden = !strokes.includes(mark);
    dialog.showModal();
  }

  function refreshBrush() {
    surface.style.removeProperty('cursor');
    const selected = brush[tool];
    if (tool === 'highlight') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26"><path d="M2 23l4-7 5 5-9 2M5 15L17 3l6 6-12 12z" fill="'+selected.color+'" stroke="#20242b" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 6l6 6" stroke="#333"/></svg>';
      surface.style.cursor = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") 2 23, crosshair';
    }
    get('annotation-style').hidden = !selected;
    if (!selected) return;
    const sizeToggle = get('annotation-size-toggle');
    const colorToggle = get('annotation-color-toggle');
    sizeToggle.style.setProperty('--preset', selected.size);
    colorToggle.style.setProperty('--swatch', selected.color);
    function choices(id, values, key) {
      const panel = get(id);
      panel.replaceChildren();
      for (const [index, value] of values.entries()) {
        const button = document.createElement('button');
        button.type = 'button';
        const size = key === 'size';
        button.className = size ? 'icon-button annotation-preset' : 'annotation-swatch';
        button.title = size ? ['Extra fine','Fine','Medium','Broad','Extra broad'][index] : value;
        button.setAttribute('aria-label',button.title);
        button.setAttribute('aria-pressed',String(selected[key] === value));
        button.style.setProperty(size ? '--preset' : '--swatch', value);
        if (size) button.append(document.createElement('span'));
        button.addEventListener('click', () => {
          selected[key] = value;
          refreshBrush();
          refreshControls();
          showPicker(null);
          (size ? sizeToggle : colorToggle).focus();
        });
        panel.append(button);
      }
    }
    choices('annotation-sizes',[1,2,3,4,5],'size');
    choices('annotation-colors',palette[tool],'color');
  }

  function setMode(next) {
    if (next === 'dark') {
      globalThis.paperTouchDark.apply(dark);
      tint.remove();
      mode = next;
      return;
    }
    globalThis.paperTouchDark?.stop();
    mode = next;
    if (mode === 'normal') {
      tint.remove();
      return;
    }
    const warmth = paper.tint / 100;
    const cream = `rgb(${255 - 17 * warmth} ${255 - 34 * warmth} ${255 - 64 * warmth})`;
    const density = .47 + paper.grain * .009;
    const noise = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="${density}" numOctaves="3" stitchTiles="stitch"/></filter><rect width="100%" height="100%" opacity="${Math.min(1, paper.grain / 145)}" filter="url(#n)"/></svg>`;
    tint.style.setProperty('background', mode === 'paper'
      ? `url("data:image/svg+xml,${encodeURIComponent(noise)}") ${cream}` : '#ededed', 'important');
    tint.style.setProperty('mix-blend-mode', mode === 'paper' ? 'multiply' : 'difference', 'important');
    root.insertBefore(tint, host);
  }

  function selectTool(next) {
    finishStroke();
    tool = next;
    if (tray) {
      tray.hidden = !toolbar;
      showPicker(null);
      refreshBrush();
      refreshControls();
    }
    surface.hidden = !tool || Boolean(capture);
    surface.style.pointerEvents = surface.hidden ? 'none' : 'auto';
    surface.dataset.tool = tool;
    dot.hidden = true;
    for (const button of tray?.querySelectorAll('[data-tool]') ?? []) button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
  }

  function shape(mark, points = mark.points) {
    const line = document.createElementNS(svgNS, 'polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', mark.color);
    line.setAttribute('stroke-width', mark.width);
    line.setAttribute('stroke-linecap', mark.textLine ? 'butt' : 'round');
    line.setAttribute('stroke-linejoin', 'round');
    line.setAttribute('opacity', mark.opacity);
    line.setAttribute('points', points.map(point => point.join(',')).join(' '));
    return line;
  }

  function positionInk() {
    const transform = `translate(${-scrollX} ${-scrollY})`;
    ink.setAttribute('transform', transform);
    laserInk.setAttribute('transform', transform);
    notes.style.transform = `translate(${-scrollX}px,${-scrollY}px)`;
  }

  function redraw() {
    positionInk();
    ink.replaceChildren(...strokes.filter(mark => mark.tool !== 'note').map(mark => shape(mark)));
    notes.replaceChildren(...strokes.filter(mark => mark.tool === 'note').map(mark => {
      const note = document.createElement('button');
      note.className = 'note';
      note.textContent = mark.text;
      note.style.left = `${mark.points[0][0]}px`;
      note.style.top = `${mark.points[0][1]}px`;
      note.addEventListener('click', () => openNote(mark));
      return note;
    }));
    refreshControls();
  }

  function location(event) { return [event.clientX + scrollX, event.clientY + scrollY]; }

  function touches(mark, [x, y]) {
    if (mark.tool === 'note') {
      const [left, top] = mark.points[0];
      return x >= left && x <= left + 200 && y >= top && y <= top + 24;
    }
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

  function eraseArea(mark, [x,y]) {
    const radius = 6 + mark.width / 2;
    const pieces = [];
    let piece = [mark.points[0]];
    for (let i = 1; i < mark.points.length; i++) {
      const from = mark.points[i - 1];
      const to = mark.points[i];
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const ox = from[0] - x, oy = from[1] - y;
      const a = dx * dx + dy * dy;
      const b = ox * dx + oy * dy;
      const d = b * b - a * (ox * ox + oy * oy - radius * radius);
      const start = a && d > 0 ? Math.max(0, (-b - Math.sqrt(d)) / a) : 0;
      const end = a && d > 0 ? Math.min(1, (-b + Math.sqrt(d)) / a) : 0;
      if (end <= start) {
        if (!piece.length) piece.push(from);
        piece.push(to);
        continue;
      }
      if (start > 0) piece.push([from[0] + start * dx, from[1] + start * dy]);
      if (piece.length > 1) pieces.push(piece);
      piece = end < 1 ? [[from[0] + end * dx, from[1] + end * dy], to] : [];
    }
    if (piece.length > 1) pieces.push(piece);
    return pieces.map(points => ({...mark,points}));
  }

  function caret(event) {
    surface.style.pointerEvents = 'none';
    let range;
    try { range = document.caretRangeFromPoint(event.clientX,event.clientY); }
    finally { surface.style.pointerEvents = 'auto'; }
    if (range?.startContainer.nodeType !== Node.TEXT_NODE) return null;
    const test = range.cloneRange();
    const length = test.startContainer.length;
    if (!length) return null;
    const offset = Math.min(length - 1,test.startOffset);
    test.setStart(test.startContainer,offset);
    test.setEnd(test.startContainer,offset + 1);
    const rect = test.getBoundingClientRect();
    return event.clientY >= rect.top && event.clientY <= rect.bottom &&
      event.clientX >= rect.left - 4 && event.clientX <= rect.right + 4 ? range : null;
  }

  function textMarks(mark) {
    const {startCaret, endCaret} = mark;
    if (!startCaret || !endCaret) return [];
    const range = startCaret.cloneRange();
    if (startCaret.compareBoundaryPoints(Range.START_TO_START, endCaret) <= 0) {
      range.setEnd(endCaret.startContainer,endCaret.startOffset);
    } else range.setStart(endCaret.startContainer,endCaret.startOffset);
    const group = crypto.randomUUID();
    return [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0)
      .slice(0,100).map(rect => {
        const y = rect.top + scrollY + rect.height / 2;
        return {tool:'highlight', textLine:true, group,color:mark.color,opacity:mark.opacity,
          width:rect.height * [.55,.8,1,1.25,1.55][brush.highlight.size - 1],
          points:[[rect.left + scrollX,y],[rect.right + scrollX,y]]};
      });
  }

  function sample(event) {
    const point = location(event);
    if (active.tool === 'delete') {
      const from = active.previous ?? point;
      const steps = Math.max(1, Math.ceil(Math.hypot(point[0] - from[0], point[1] - from[1]) / 6));
      for (let i = 1; i <= steps; i++) {
        const samplePoint = from.map((n, axis) => n + (point[axis] - n) * i / steps);
        const hits = strokes.filter(mark => touches(mark,samplePoint) &&
          (eraserMode === 'whole' || mark.tool !== 'note'));
        if (!hits.length) continue;
        if (!active.changed) remember();
        active.changed = true;
        const groups = new Set(hits.map(mark => mark.group).filter(Boolean));
        strokes = eraserMode === 'whole'
          ? strokes.filter(mark => !hits.includes(mark) && !groups.has(mark.group))
          : strokes.flatMap(mark => hits.includes(mark) ? eraseArea(mark,samplePoint) : [mark]);
      }
      active.previous = point;
      redraw();
    } else if (active.points.length < 4000) {
      if (active.startCaret) active.endCaret = caret(event);
      active.points.push(point);
      if (active.line?.addPoint) return active.line.addPoint(...point);
      const next = drawing.createSVGPoint();
      [next.x, next.y] = point;
      active.line.points.appendItem(next);
    }
  }

  function finishStroke() {
    if (!active) return;
    const {line, id, startCaret, endCaret, ...mark} = active;
    active = undefined;
    if (!line || !mark.points.length) return;
    if (mark.tool !== 'laser' && mark.points.length === 1) {
      const extra = drawing.createSVGPoint();
      [extra.x, extra.y] = [mark.points[0][0] + .01, mark.points[0][1]];
      line.points.appendItem(extra);
    }
    if (mark.tool !== 'laser') {
      const text = textMarks({...mark,startCaret,endCaret});
      remember();
      strokes = [...strokes, ...(text.length ? text : [mark])];
      redraw();
      return;
    }
    laserMarks = [...laserMarks.slice(-49),mark];
    dot.hidden = true;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frames = reduced ? [{opacity:1},{opacity:0}] :
      [1, .62, 1, .62, 1, .62, 1, 0].map(opacity => ({opacity,easing:'ease-in-out'}));
    line.animate(frames,{delay:350,duration:2450,fill:'forwards'})
      .finished.then(() => line.remove()).catch(() => {});
  }

  surface.addEventListener('pointerdown', event => {
    if (!tool || event.button !== 0 || active) return;
    event.preventDefault();
    if (picker) showPicker(null);
    if (tool === 'note') {
      openNote({tool:'note',points:[location(event)]});
      return;
    }
    surface.setPointerCapture(event.pointerId);
    positionInk();
    if (brush[tool] && strokes.length >= 250) return;
    const selected = brush[tool];
    active = {id:event.pointerId,tool,points:[],color:selected?.color ?? '#ff3038',
      width:selected ? presets[tool][selected.size - 1] : 3, opacity:tool === 'highlight' ? .42 : 1};
    if (tool === 'highlight') active.startCaret = caret(event);
    if (tool === 'laser') laserInk.replaceChildren();
    if (tool !== 'delete') {
      active.line = tool === 'laser' && typeof globalThis.paperTouchLaser === 'function'
        ? globalThis.paperTouchLaser() : shape(active);
      (tool === 'laser' ? laserInk : ink).append(active.line);
    }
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
    if (disabled || !toolbar || dialog?.open || event.target.matches?.('input, textarea, [contenteditable]')) return;
    if (event.key === 'Escape' && (tool || picker)) selectTool('');
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      (event.shiftKey || key === 'y' ? get('annotation-redo') : get('annotation-undo')).click();
    }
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
    surface.hidden = !tool;
    surface.style.pointerEvents = surface.hidden ? 'none' : 'auto';
  }

  globalThis.paperTouchPage = async (command, value) => {
    reconnectLayers();
    if (command === 'init') init(value);
    if (command === 'dark-settings') {
      dark = globalThis.paperTouchDark?.sanitize(value) ?? value;
      if (mode === 'dark') globalThis.paperTouchDark?.apply(dark);
    }
    if (command === 'global-mode') {
      disabled = Boolean(value.disabled);
      if (disabled) {
        if (dialog?.open) dialog.close();
        selectTool('');
        host.style.setProperty('display','none','important');
      } else {
        host.style.removeProperty('display');
      }
      dark = globalThis.paperTouchDark?.sanitize(value.dark) ?? value.dark;
    }
    if (command === 'paper' || command === 'global-mode') {
      const settings = command === 'paper' ? value : value.paper ?? null;
      if (settings === null) paper = {...paperDefaults};
      for (const key of ['tint', 'grain']) {
        if (Number.isFinite(settings?.[key])) paper[key] = Math.max(0, Math.min(150, settings[key]));
      }
      if (command === 'global-mode') setMode(value.mode);
      else if (mode === 'paper') setMode(mode);
    }
    if (command === 'toolbar' && !disabled) showToolbar(value === true);
    if (command === 'beginCapture') {
      if (capture) endCapture();
      finishStroke();
      capture = captureState();
      host.style.setProperty('visibility', 'hidden', 'important');
      captureTimer = setTimeout(endCapture, 5000);
      return {...capture, strokes:value === true ? [...strokes, ...laserMarks] : strokes};
    }
    if (command === 'tile' && capture) {
      clearTimeout(captureTimer);
      captureTimer = setTimeout(endCapture, 5000);
      window.scrollTo({left:value.x, top:value.y, behavior:'instant'});
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return captureState();
    }
    if (command === 'endCapture') endCapture();
    return {mode, toolbar, paper:{...paper}, dark};
  };
})();
