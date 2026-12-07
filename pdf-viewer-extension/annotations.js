const SVG = 'http://www.w3.org/2000/svg';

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
  const undo = panel.querySelector('#annotation-undo');

  function draw(layer, mark) {
    const angle = Number(layer.dataset.rotation);
    const points = mark.points.map(point => rotatePoint(point, angle));
    const shape = document.createElementNS(SVG,
        mark.kind === 'highlight' ? 'polygon' : mark.kind === 'pen' ? 'polyline' : 'circle');
    shape.classList.add('annotation-' + mark.kind);
    if (mark.kind === 'note') {
      shape.setAttribute('cx', points[0][0] * 100);
      shape.setAttribute('cy', points[0][1] * 100);
      shape.setAttribute('r', '1.1');
      shape.setAttribute('role', 'button');
      shape.setAttribute('tabindex', '0');
      shape.setAttribute('aria-label', 'Read or edit note');
      const open = () => showNote(mark);
      shape.addEventListener('click', open);
      shape.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      });
    } else {
      shape.setAttribute('points', points.map(([x, y]) => [x * 100, y * 100].join(',')).join(' '));
    }
    layer.append(shape);
    return shape;
  }

  function refresh() {
    undo.disabled = marks.length === 0;
    for (const layer of list.querySelectorAll('.annotation-layer')) {
      layer.replaceChildren();
      for (const mark of marks) {
        if (mark.page === Number(layer.dataset.page)) draw(layer, mark);
      }
    }
  }

  function save() {
    refresh();
    if (key) chrome.storage.local.set({[key]: marks}).catch(error => {
      status.textContent = 'Could not save annotations';
      console.warn(error);
    });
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
      marks = marks.filter(mark => mark !== pendingNote);
    } else {
      const text = noteText.value.trim();
      if (!text) return;
      pendingNote.text = text;
      if (!marks.includes(pendingNote)) marks.push(pendingNote);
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
        const points = [[left, top], [right, top], [right, bottom], [left, bottom]]
          .map(([x, y]) => point(bounds, x, y, angle));
        groups.push({kind: 'highlight', page, points});
      }
    }
    if (!groups.length) return;
    const group = crypto.randomUUID();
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
  }

  // Keep an existing text selection when the user opens the tools popover.
  document.querySelector('[popovertarget="annotation-tools"]')
      .addEventListener('mousedown', event => event.preventDefault());
  panel.querySelector('#annotation-highlight').addEventListener('mousedown', event => event.preventDefault());
  panel.querySelector('#annotation-highlight').addEventListener('click', highlight);
  for (const button of panel.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      selectTool(button.dataset.tool === mode ? 'read' : button.dataset.tool);
      panel.hidePopover();
    });
  }
  undo.addEventListener('click', () => {
    const mark = marks.pop();
    if (mark?.group) marks = marks.filter(other => other.group !== mark.group);
    save();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !dialog.open) selectTool('read');
  });

  return {
    async load(progressKey) {
      key = 'annotations:' + progressKey;
      const stored = (await chrome.storage.local.get(key))[key];
      if (Array.isArray(stored)) marks = stored;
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
        if (mode === 'read' || event.button !== 0 || event.target !== layer) return;
        event.preventDefault();
        const bounds = layer.getBoundingClientRect();
        const location = e => point(bounds, e.clientX, e.clientY, angle);
        const mark = {kind: mode, page: pageNumber, points: [location(event)]};
        if (mode === 'note') {
          selectTool('read');
          showNote(mark);
          return;
        }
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
          if (mark.points.length > 1) marks.push(mark);
          save();
        }, {...options, once: true});
      });
      return layer;
    },
  };
}
