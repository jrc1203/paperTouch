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

// Store coordinates in the page's unrotated view, in fractions of the page.
function rotatePoint([x, y], angle) {
  if (angle === 90) return [1 - y, x];
  if (angle === 180) return [1 - x, 1 - y];
  if (angle === 270) return [y, 1 - x];
  return [x, y];
}

export function createAnnotations(list, panel, dialog, status) {
  let key;
  let marks = [];
  let mode = 'read';
  let pendingNote;
  const noteText = dialog.querySelector('textarea');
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
  const brush = {highlight: {color: '#ffd442', size: 3}, pen: {color: '#e24542', size: 2}};
  let needsExport = false;
  let rememberDrafts = false;

  function warnBeforeLeaving(event) {
    event.preventDefault();
    event.returnValue = '';
  }

  function setExportPending(pending) {
    needsExport = pending;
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
        mark.kind === 'highlight' ? 'polygon' : mark.kind === 'pen' ? 'polyline' : 'foreignObject');
    shape.classList.add('annotation-' + mark.kind);
    if (mark.kind === 'note') {
      const [x, y] = points[0].map(value => value * 100);
      shape.setAttribute('x', Math.min(x, 73));
      shape.setAttribute('y', Math.min(y, 87));
      shape.setAttribute('width', 27);
      shape.setAttribute('height', 13);
      const comment = document.createElement('button');
      comment.type = 'button';
      comment.className = 'annotation-comment';
      comment.textContent = mark.text;
      comment.title = 'Edit comment';
      comment.addEventListener('click', () => { if (mode !== 'delete') showNote(mark); });
      shape.append(comment);
    } else {
      shape.setAttribute('points', points.map(([x, y]) => [x * 100, y * 100].join(',')).join(' '));
      if (mark.color) shape.style[mark.kind === 'pen' ? 'stroke' : 'fill'] = mark.color;
      if (mark.kind === 'pen' && mark.width) shape.style.strokeWidth = mark.width;
    }
    function erase(event) {
      if (mode !== 'delete') return;
      event.preventDefault();
      event.stopPropagation();
      remember();
      marks = marks.filter(other => other !== mark && (!mark.group || other.group !== mark.group));
      save();
    }
    shape.addEventListener('click', erase);
    layer.append(shape);
    if (mark.kind === 'pen') {
      const hit = shape.cloneNode(false);
      hit.classList.add('annotation-erase-target');
      hit.addEventListener('click', erase);
      layer.append(hit);
    }
    return shape;
  }

  function refresh() {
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

  function showNote(mark) {
    pendingNote = mark;
    noteText.value = mark.text || '';
    dialog.querySelector('[value="delete"]').hidden = !marks.includes(mark);
    dialog.showModal();
    noteText.focus();
  }

  dialog.addEventListener('submit', event => {
    if (event.submitter?.value === 'cancel') return;
    event.preventDefault();
    if (event.submitter?.value === 'delete') {
      remember();
      marks = marks.filter(mark => mark !== pendingNote);
    } else {
      const text = noteText.value.trim();
      if (!text) return;
      remember();
      const updated = {...pendingNote, text};
      if (marks.includes(pendingNote)) marks = marks.map(mark => mark === pendingNote ? updated : mark);
      else marks.push(updated);
    }
    dialog.close();
    save();
  });

  function point(bounds, x, y, angle) {
    return rotatePoint([
      Math.max(0, Math.min(1, (x - bounds.left) / bounds.width)),
      Math.max(0, Math.min(1, (y - bounds.top) / bounds.height)),
    ], (360 - angle) % 360);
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
      const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!range.intersectsNode(node)) continue;
        const part = document.createRange();
        part.setStart(node, node === range.startContainer ? range.startOffset : 0);
        part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
        rects.push(...part.getClientRects());
      }
      for (const rect of rects) {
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
        groups.push({kind: 'highlight', page, points, color: brush.highlight.color});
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
      selectTool(button.dataset.tool === mode ? 'read' : button.dataset.tool);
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
    if (event.key === 'Escape' && !dialog.open) selectTool('read');
  });

  return {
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
        marks = stored;
        setExportPending(marks.length > 0);
        savePrompt.hidden = !needsExport;
      } else if (stored?.needsExport && Array.isArray(stored.marks)) {
        marks = stored.marks;
        setExportPending(stored.needsExport === true);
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
        if ((mode !== 'pen' && mode !== 'note') || event.button !== 0 || event.target !== layer) return;
        event.preventDefault();
        const bounds = layer.getBoundingClientRect();
        const location = e => point(bounds, e.clientX, e.clientY, angle);
        const mark = {kind: mode, page: pageNumber, points: [location(event)]};
        if (mode === 'note') {
          selectTool('read');
          showNote(mark);
          return;
        }
        mark.color = brush.pen.color;
        mark.width = PEN_WIDTHS[brush.pen.size - 1];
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
