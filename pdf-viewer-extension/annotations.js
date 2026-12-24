// SPDX-License-Identifier: MIT
// Author: JoyRC
const SVG = 'http://www.w3.org/2000/svg';
const PALETTES = {
  highlight: [['Pink', '#ffa1c6'], ['Cream', '#fff1a8'], ['Mint', '#a2e3be'],
    ['Sky', '#a9c4ff'], ['Peach', '#ffc395'], ['Lilac', '#dcc3ff'],
    ['Coral', '#ff857f'], ['Yellow', '#ffd442'], ['Lime', '#cdf480'],
    ['Green', '#76df98'], ['Blue', '#83b2ff'], ['Purple', '#c4a3ff']],
  pen: [['Black', '#202124'], ['Charcoal', '#565d66'], ['Gray', '#989fa8'],
    ['Silver', '#d4d8df'], ['White', '#ffffff'], ['Rose', '#f19791'],
    ['Yellow', '#ffda57'], ['Mint', '#7bd5a0'], ['Periwinkle', '#9baafb'],
    ['Cream', '#eed3b3'], ['Red', '#e24542'], ['Orange', '#f08a24'],
    ['Green', '#21834b'], ['Blue', '#3266d6'], ['Purple', '#8646bd'],
    ['Burgundy', '#8c2632'], ['Brown', '#815945'], ['Teal', '#007f8a'],
    ['Navy', '#233c81'], ['Magenta', '#ad327c']],
};
const PEN_WIDTHS = [1, 2, 3, 5, 8];
const HIGHLIGHT_HEIGHTS = [.55, .8, 1, 1.25, 1.55];
const FREE_HIGHLIGHT_WIDTHS = [4, 7, 10, 14, 18];

// Store coordinates in the page's unrotated view, in fractions of the page.
function rotatePoint([x, y], angle) {
  if (angle === 90) return [1 - y, x];
  if (angle === 180) return [1 - x, 1 - y];
  if (angle === 270) return [y, 1 - x];
  return [x, y];
}

// Return the part of the segment inside the eraser, as a range from 0 to 1.
function segmentCut(start, end, box) {
  let enter = 0;
  let exit = 1;
  for (let axis = 0; axis < 2; axis++) {
    const delta = end[axis] - start[axis];
    if (!delta) {
      if (start[axis] < box[axis] || start[axis] > box[axis + 2]) return null;
      continue;
    }
    const a = (box[axis] - start[axis]) / delta;
    const b = (box[axis + 2] - start[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter >= exit) return null;
  }
  return [enter, exit];
}

function erasePortion(mark, box) {
  if (mark.kind === 'highlight') {
    const xs = mark.points.map(([x]) => x);
    const ys = mark.points.map(([, y]) => y);
    const [l, t, r, b] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const [x, y, right, bottom] = [Math.max(l, box[0]), Math.max(t, box[1]),
      Math.min(r, box[2]), Math.min(b, box[3])];
    if (x >= right || y >= bottom) return null;
    return [[l, t, r, y], [l, bottom, r, b], [l, y, x, bottom], [right, y, r, bottom]]
        .filter(([a, c, d, e]) => a < d && c < e)
        .map(([a, c, d, e]) => ({...mark, points: [[a, c], [d, c], [d, e], [a, e]]}));
  }
  const pieces = [];
  let piece = [mark.points[0]];
  let changed = false;
  for (let i = 1; i < mark.points.length; i++) {
    const start = mark.points[i - 1];
    const end = mark.points[i];
    const cut = segmentCut(start, end, box);
    if (!cut) {
      if (!piece.length) piece.push(start);
      piece.push(end);
      continue;
    }
    changed = true;
    const at = fraction => start.map((value, axis) => value + fraction * (end[axis] - value));
    if (cut[0] > 0) piece.push(at(cut[0]));
    if (piece.length > 1) pieces.push(piece);
    piece = cut[1] < 1 ? [at(cut[1]), end] : [];
  }
  if (piece.length > 1) pieces.push(piece);
  return changed ? pieces.map(points => ({...mark, points})) : null;
}

export function createAnnotations(list, panel, status, onChange) {
  let key;
  let marks = [];
  let mode = 'read';
  const undo = document.querySelector('#annotation-undo');
  const redo = document.querySelector('#annotation-redo');
  const undoHistory = [];
  const redoHistory = [];
  const savePrompt = document.querySelector('#annotation-save');
  const recovery = document.querySelector('#annotation-recovery');
  const stylePanel = panel.querySelector('#annotation-style');
  const sizeToggle = panel.querySelector('#annotation-size-toggle');
  const colorToggle = panel.querySelector('#annotation-color-toggle');
  const sizes = panel.querySelector('#annotation-sizes');
  const colors = panel.querySelector('#annotation-colors');
  const erasers = panel.querySelector('#annotation-erasers');
  const saveButton = panel.querySelector('#annotation-export');
  const pen = panel.querySelector('button[data-tool=pen]');
  const highlighter = panel.querySelector('[data-tool="highlight"]');
  let eraserMode = 'whole';
  let eraserRadius = 6;
  const brush = {highlight: {color: '#ffd442', size: 3}, pen: {color: '#000000', size: 2}};
  let needsExport = false;
  let rememberDrafts = false;
  let brushEdited = false;
  function saveBrushes() {
    brushEdited = true;
    chrome.storage.local.set({pdfBrushPreferences: brush}).catch(console.warn);
  }
  // Accept only values offered by the current tool palettes.
  chrome.storage.local.get('pdfBrushPreferences').then(({pdfBrushPreferences}) => {
    if (brushEdited || !pdfBrushPreferences) return;
    for (const tool of ['pen', 'highlight']) {
      const saved = pdfBrushPreferences[tool];
      if (PALETTES[tool].some(([, color]) => color === saved?.color)) brush[tool].color = saved.color;
      if (Number.isInteger(saved?.size) && saved.size >= 1 && saved.size <= 5) brush[tool].size = saved.size;
    }
    pen.style.setProperty('--pen-color', brush.pen.color);
    updateHighlighter();
    if (brush[mode]) selectTool(mode);
  }).catch(console.warn);

  function warnBeforeLeaving(event) {
    event.preventDefault();
    event.returnValue = '';
  }

  function setExportPending(pending) {
    needsExport = pending;
    saveButton.toggleAttribute('data-unsaved', pending);
    saveButton.title = pending ? 'Save PDF — unsaved changes' : 'Save annotated PDF';
    saveButton.setAttribute('aria-label', saveButton.title);
    if (pending) window.addEventListener('beforeunload', warnBeforeLeaving);
    else window.removeEventListener('beforeunload', warnBeforeLeaving);
  }

  function persist() {
    if (key && rememberDrafts) chrome.storage.local.set({[key]: {marks, needsExport}}).catch(error => {
      status.textContent = 'Could not save annotations';
      console.warn(error);
    });
  }

  recovery.addEventListener('change', () => {
    rememberDrafts = recovery.checked;
    chrome.storage.local.set({recoverAnnotationDrafts: rememberDrafts}).catch(console.warn);
    if (rememberDrafts && needsExport) persist();
    if (!rememberDrafts && key) chrome.storage.local.remove(key).catch(console.warn);
  });
  chrome.storage?.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.recoverAnnotationDrafts) {
      rememberDrafts = changes.recoverAnnotationDrafts.newValue === true;
      recovery.checked = rememberDrafts;
    }
  });

  function draw(layer, mark) {
    const angle = Number(layer.dataset.rotation);
    const points = mark.points.map(point => rotatePoint(point, angle));
    const shape = document.createElementNS(SVG,
        mark.kind === 'highlight' ? 'polygon' : 'polyline');
    shape.classList.add('annotation-' + mark.kind);
    shape.setAttribute('points', points.map(([x, y]) => [x * 100, y * 100].join(',')).join(' '));
    if (mark.color) shape.style[mark.kind === 'pen' ? 'stroke' : 'fill'] = mark.color;
    if (mark.kind === 'pen' && mark.width) shape.style.strokeWidth = mark.width;
    if (mark.freeHighlight) shape.style.opacity = '.38';
    layer.append(shape);
    return shape;
  }

  function refresh() {
    onChange?.(marks);
    undo.disabled = !undoHistory.length;
    redo.disabled = !redoHistory.length;
    for (const layer of list.querySelectorAll('.annotation-layer')) {
      layer.replaceChildren();
      for (const mark of marks) {
        if (mark.page === Number(layer.dataset.page)) draw(layer, mark);
      }
    }
  }

  function remember() {
    undoHistory.push(marks.slice());
    if (undoHistory.length > 50) undoHistory.shift();
    redoHistory.length = 0;
  }

  function save() {
    refresh();
    setExportPending(true);
    savePrompt.hidden = false;
    persist();
  }

  function point(bounds, x, y, angle) {
    return rotatePoint([
      Math.max(0, Math.min(1, (x - bounds.left) / bounds.width)),
      Math.max(0, Math.min(1, (y - bounds.top) / bounds.height)),
    ], (360 - angle) % 360);
  }

  function eraseGesture(layer, event, page, angle) {
    const bounds = layer.getBoundingClientRect();
    let previous = [event.clientX, event.clientY];
    let changed = false;
    const controller = new AbortController();
    const options = {signal: controller.signal};

    function eraseAt(x, y) {
      const a = point(bounds, x - eraserRadius, y - eraserRadius, angle);
      const b = point(bounds, x + eraserRadius, y + eraserRadius, angle);
      const box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]),
        Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      const hits = new Map();
      const groups = new Set();
      for (const mark of marks) {
        if (mark.page !== page) continue;
        const parts = erasePortion(mark, box);
        if (!parts) continue;
        hits.set(mark, parts);
        if (mark.group) groups.add(mark.group);
      }
      if (!hits.size) return;
      if (!changed) remember();
      changed = true;
      marks = eraserMode === 'whole'
        ? marks.filter(mark => !hits.has(mark) && !groups.has(mark.group))
        : marks.flatMap(mark => hits.get(mark) ?? [mark]);
    }

    layer.setPointerCapture(event.pointerId);
    eraseAt(...previous);
    if (changed) refresh();
    layer.addEventListener('pointermove', move => {
      if (move.pointerId !== event.pointerId) return;
      const dx = move.clientX - previous[0];
      const dy = move.clientY - previous[1];
      const steps = Math.ceil(Math.hypot(dx, dy) / 6);
      const before = marks;
      for (let i = 1; i <= steps; i++) eraseAt(previous[0] + dx * i / steps, previous[1] + dy * i / steps);
      previous = [move.clientX, move.clientY];
      if (marks !== before) refresh();
    }, options);
    layer.addEventListener('lostpointercapture', () => {
      controller.abort();
      if (changed) save();
    }, {...options, once: true});
  }

  function highlight() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) {
      status.textContent = 'Select PDF text to highlight';
      return;
    }
    const range = selection.getRangeAt(0);
    if (!list.contains(range.startContainer) || !list.contains(range.endContainer)) return;
    const groups = [];
    for (const layer of list.querySelectorAll('.annotation-layer')) {
      const bounds = layer.getBoundingClientRect();
      const angle = Number(layer.dataset.rotation);
      const page = Number(layer.dataset.page);
      const textLayer = layer.parentElement.querySelector('.textLayer');
      if (!textLayer || !range.intersectsNode(textLayer)) continue;
      const rects = [];
      const preview = [];
      const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!range.intersectsNode(node)) continue;
        const part = document.createRange();
        part.setStart(node, node === range.startContainer ? range.startOffset : 0);
        part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
        rects.push(...part.getClientRects());
        preview.push(part.toString());
      }
      const text = preview.join(' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
      let firstLine = true;
      // PDF text spans can return overlapping boxes on the same line.
      const lines = [];
      for (const rect of rects.sort((a, b) => a.left - b.left)) {
        if (!rect.width || !rect.height) continue;
        const line = lines.find(other => {
          const overlap = Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top);
          return overlap >= .7 * Math.min(rect.height, other.height) &&
            rect.left <= other.right + 2 && rect.right >= other.left - 2;
        });
        if (line) {
          line.left = Math.min(line.left, rect.left);
          line.right = Math.max(line.right, rect.right);
        } else {
          lines.push({left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom,
            height:rect.height});
        }
      }
      for (const rect of lines) {
        const left = Math.max(rect.left, bounds.left);
        const right = Math.min(rect.right, bounds.right);
        const top = Math.max(rect.top, bounds.top);
        const bottom = Math.min(rect.bottom, bounds.bottom);
        if (right <= left || bottom <= top) continue;
        const middle = (top + bottom) / 2;
        const half = (bottom - top) / 2 * HIGHLIGHT_HEIGHTS[brush.highlight.size - 1];
        const points = [[left, middle - half], [right, middle - half],
          [right, middle + half], [left, middle + half]]
          .map(([x, y]) => point(bounds, x, y, angle));
        groups.push({kind: 'highlight', page, points, text:firstLine ? text : '', color: brush.highlight.color});
        firstLine = false;
      }
    }
    if (!groups.length) return;
    const group = crypto.randomUUID();
    remember();
    marks.push(...groups.map(mark => ({...mark, group})));
    selection.removeAllRanges();
    status.textContent = '';
    save();
  }

  function updateHighlighter() {
    const {color} = brush.highlight;
    highlighter.style.setProperty('--highlight-color', color);
    const icon = highlighter.querySelector('svg').cloneNode(true);
    icon.setAttribute('xmlns', SVG);
    icon.setAttribute('width', 24);
    icon.setAttribute('height', 24);
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', '#252a30');
    icon.setAttribute('stroke-width', '1.6');
    icon.setAttribute('stroke-linejoin', 'round');
    icon.querySelector('path').setAttribute('fill', color);
    // Keep the text caret visible over text, with the selected highlighter beside it.
    const textIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="24" viewBox="0 0 34 24">' +
      '<path d="M3 3h8M7 3v18m-4 0h8" fill="none" stroke="#20242b" stroke-width="2"/>' +
      '<g transform="translate(13 6) scale(.7)" fill="none" stroke="#252a30" stroke-width="1.6">' +
      icon.innerHTML + '</g></svg>';
    list.style.setProperty('--highlight-text-cursor',
        `url("data:image/svg+xml,${encodeURIComponent(textIcon)}") 7 12, text`);
    list.style.setProperty('--highlight-cursor',
        `url("data:image/svg+xml,${encodeURIComponent(icon.outerHTML)}") 4 21, crosshair`);
  }
  updateHighlighter();
  pen.style.setProperty("--pen-color", brush.pen.color);

  function selectTool(next) {
    mode = next;
    list.dataset.annotationTool = mode;
    for (const button of panel.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === mode));
    }
    stylePanel.hidden = !brush[mode];
    showPicker(null);
    if (!brush[mode]) return;
    const tool = mode;
    sizeToggle.dataset.toolPreview = tool;
    sizeToggle.style.setProperty('--preset', brush[tool].size);
    colorToggle.style.setProperty('--swatch', brush[tool].color);
    sizes.replaceChildren();
    for (let size = 1; size <= 5; size++) {
      const preset = document.createElement('button');
      preset.type = 'button';
      preset.className = 'icon-button annotation-preset';
      preset.dataset.toolPreview = tool;
      preset.style.setProperty('--preset', size);
      preset.append(document.createElement('span'));
      const label = ['Extra fine', 'Fine', 'Medium', 'Broad', 'Extra broad'][size - 1];
      preset.title = label;
      preset.setAttribute('aria-label', label);
      preset.setAttribute('aria-pressed', String(size === brush[tool].size));
      preset.addEventListener('click', () => {
        brush[tool].size = size;
        saveBrushes();
        sizeToggle.style.setProperty('--preset', size);
        for (const option of sizes.children) option.setAttribute('aria-pressed', String(option === preset));
        showPicker(null);
        sizeToggle.focus();
      });
      sizes.append(preset);
    }
    colors.replaceChildren();
    for (const [label, color] of PALETTES[tool]) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'annotation-swatch';
      swatch.title = label;
      swatch.setAttribute('aria-label', label);
      swatch.setAttribute('aria-pressed', String(color === brush[tool].color));
      swatch.style.setProperty('--swatch', color);
      swatch.addEventListener('click', () => {
        brush[tool].color = color;
        saveBrushes();
        if (tool === 'highlight') updateHighlighter();
        if (tool === 'pen') pen.style.setProperty('--pen-color', brush.pen.color);
        colorToggle.style.setProperty('--swatch', color);
        for (const option of colors.children) option.setAttribute('aria-pressed', String(option === swatch));
        showPicker(null);
        colorToggle.focus();
      });
      colors.append(swatch);
    }
  }
  function showPicker(picker) {
    sizes.hidden = picker !== sizes;
    colors.hidden = picker !== colors;
    erasers.hidden = picker !== erasers;
    sizeToggle.setAttribute('aria-expanded', String(!sizes.hidden));
    colorToggle.setAttribute('aria-expanded', String(!colors.hidden));
  }

  sizeToggle.addEventListener('click', () => showPicker(sizes.hidden ? sizes : null));
  colorToggle.addEventListener('click', () => showPicker(colors.hidden ? colors : null));
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target)) showPicker(null);
  });

  list.addEventListener('pointerup', () => {
    if (mode === 'highlight' && !window.getSelection()?.isCollapsed) highlight();
  });
  for (const button of panel.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      if (button.dataset.tool === 'delete') {
        if (mode !== 'delete') {
          selectTool('delete');
          showPicker(erasers);
        } else {
          showPicker(erasers.hidden ? erasers : null);
        }
        return;
      }
      selectTool(button.dataset.tool === mode ? 'read' : button.dataset.tool);
    });
  }
  const eraserSizes = erasers.querySelector('#eraser-sizes');
  const radii = [2, 4, 6, 9, 12];
  function updateEraserCursor() {
    const diameter = eraserRadius * 2 + 4;
    const center = diameter / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${diameter}" height="${diameter}"><circle cx="${center}" cy="${center}" r="${eraserRadius}" fill="white" fill-opacity=".18" stroke="#20242b" stroke-width="1.5"/></svg>`;
    list.style.setProperty('--eraser-area-cursor',
        `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${center} ${center}, crosshair`);
  }
  for (const radius of radii) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-button eraser-preset';
    button.title = `Eraser radius ${radius}px`;
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(radius === eraserRadius));
    const circle = document.createElement('span');
    circle.style.setProperty('--radius', radius);
    button.append(circle);
    button.addEventListener('click', () => {
      eraserRadius = radius;
      updateEraserCursor();
      for (const item of eraserSizes.children) item.setAttribute('aria-pressed', String(item === button));
    });
    eraserSizes.append(button);
  }
  updateEraserCursor();
  for (const option of erasers.querySelectorAll('[data-erase]')) {
    option.addEventListener('click', () => {
      eraserMode = option.dataset.erase;
      for (const button of erasers.querySelectorAll('[data-erase]')) button.setAttribute('aria-pressed', String(button === option));
      showPicker(null);
    });
  }
  undo.addEventListener('click', () => {
    if (!undoHistory.length) return;
    redoHistory.push(marks);
    marks = undoHistory.pop();
    save();
  });
  redo.addEventListener('click', () => {
    if (!redoHistory.length) return;
    undoHistory.push(marks);
    marks = redoHistory.pop();
    save();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') selectTool('read');
    if (panel.hidden || document.querySelector('dialog[open]') || event.target.closest('input, textarea, [contenteditable]') ||
        !(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    (key === 'y' || event.shiftKey ? redo : undo).click();
  });

  return {
    selectPen() { selectTool('pen'); },
    clearTool() { selectTool('read'); },
    getMarks() { return structuredClone(marks); },
    acknowledgeExport(exportedMarks) {
      if (JSON.stringify(exportedMarks) !== JSON.stringify(marks)) return;
      setExportPending(false);
      savePrompt.hidden = true;
      if (key && rememberDrafts) chrome.storage.local.remove(key).catch(console.warn);
    },
    async load(progressKey) {
      key = 'annotations:' + progressKey;
      const values = await chrome.storage.local.get([key, 'recoverAnnotationDrafts']);
      rememberDrafts = recovery.checked = values.recoverAnnotationDrafts === true;
      if (!rememberDrafts) return;
      const stored = values[key];
      if (Array.isArray(stored)) {
        marks = stored.filter(mark => ['pen', 'highlight'].includes(mark.kind));
        setExportPending(marks.length > 0);
        savePrompt.hidden = !needsExport;
      } else if (stored?.needsExport && Array.isArray(stored.marks)) {
        marks = stored.marks.filter(mark => ['pen', 'highlight'].includes(mark.kind));
        setExportPending(marks.length > 0);
        savePrompt.hidden = !needsExport;
      }
      refresh();
    },
    attach(page, pageNumber, angle) {
      const layer = document.createElementNS(SVG, 'svg');
      layer.classList.add('annotation-layer');
      layer.dataset.page = pageNumber;
      layer.dataset.rotation = angle;
      layer.setAttribute('viewBox', '0 0 100 100');
      layer.setAttribute('preserveAspectRatio', 'none');
      page.append(layer);
      for (const mark of marks) if (mark.page === pageNumber) draw(layer, mark);
      layer.addEventListener('pointerdown', event => {
        if (mode === 'delete' && event.button === 0) {
          event.preventDefault();
          eraseGesture(layer, event, pageNumber, angle);
          return;
        }
        if (!['pen', 'highlight'].includes(mode) || event.button !== 0 || event.target !== layer) return;
        event.preventDefault();
        if (mode === 'highlight') window.getSelection()?.removeAllRanges();
        const bounds = layer.getBoundingClientRect();
        const location = e => point(bounds, e.clientX, e.clientY, angle);
        const mark = {kind: 'pen', page: pageNumber, points: [location(event)]};
        mark.color = brush[mode].color;
        mark.freeHighlight = mode === 'highlight';
        mark.width = (mark.freeHighlight ? FREE_HIGHLIGHT_WIDTHS : PEN_WIDTHS)[brush[mode].size - 1];
        mark.group = crypto.randomUUID();
        layer.setPointerCapture(event.pointerId);
        const preview = draw(layer, mark);
        const controller = new AbortController();
        const options = {signal: controller.signal};
        layer.addEventListener('pointermove', move => {
          if (move.pointerId !== event.pointerId) return;
          mark.points.push(location(move));
          preview.setAttribute('points', mark.points.map(p =>
            rotatePoint(p, angle).map(n => n * 100).join(',')).join(' '));
        }, options);
        layer.addEventListener('lostpointercapture', () => {
          controller.abort();
          if (mark.points.length > 1) {
            remember();
            marks.push(mark);
            save();
          } else {
            refresh();
          }
        }, {...options, once: true});
      });
      return layer;
    },
  };
}
