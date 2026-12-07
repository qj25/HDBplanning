(function () {
  'use strict';

  const M = window.WardrobeModel;
  const Drawing = window.WardrobeDrawing;
  const Move = window.WardrobeMovement;
  const Outline = window.WardrobeOutline;
  let history = window.WardrobeHistory.createHistory();
  const $ = id => document.getElementById(id);
  const drawing = $('drawing');
  const storageKey = 'wardrobe-planner-v1';
  const planNameKey = storageKey + '-imported-name';
  const planPickerOptions = {
    id: 'wardrobe-plan-json',
    types: [{ description: 'Wardrobe plan', accept: { 'application/json': ['.json'] } }],
  };
  const pickerDatabase = new Promise((resolve, reject) => {
    const request = window.indexedDB.open('wardrobe-planner-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('picker');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve(null);
  }).catch(() => null);
  let lastPickerFile = pickerDatabase.then(db => db && new Promise(resolve => {
    const request = db.transaction('picker').objectStore('picker').get('last-file');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  })).catch(() => null);

  async function pickerOptions() {
    const file = await lastPickerFile;
    return file ? { ...planPickerOptions, startIn: file } : planPickerOptions;
  }

  async function rememberPickerFile(file) {
    lastPickerFile = Promise.resolve(file);
    const db = await pickerDatabase;
    if (!db) return;
    await new Promise(resolve => {
      const transaction = db.transaction('picker', 'readwrite');
      transaction.oncomplete = transaction.onabort = resolve;
      transaction.objectStore('picker').put(file, 'last-file');
    }).catch(() => {});
  }
  const viewNames = { front: 'Front elevation', side: 'Side elevation', iso: 'Isometric' };
  const ui = { view: 'front', side: 'left', selected: 'bay-0', bay: 0, travel: Object.create(null),
    full: false, snap: false, setup: false };
  let plan = M.createDocument();
  let storageAvailable = true;
  let drag = null;
  let pendingImport = 0;
  let importedName = '';
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        plan = M.parseDocument(saved);
        importedName = localStorage.getItem(planNameKey) ?? '';
      } catch {
        message('The browser draft could not be opened. A fresh template is shown.', true);
      }
    }
  } catch {
    storageAvailable = false;
  }
  let savedSnapshot = JSON.stringify(plan);
  const isDirty = () => JSON.stringify(plan) !== savedSnapshot;

  const current = () => drag?.preview ?? plan.layouts[plan.active];
  const esc = value => String(value).replace(/[&<>"']/g, match =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[match]);

  function save() {
    if (!storageAvailable) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(plan));
    } catch {
      storageAvailable = false;
      message('Browser draft saving is unavailable. Use Save As to save the plan.', true);
    }
  }

  function message(text = '', error = false) {
    const status = $('status');
    status.textContent = text;
    status.hidden = !text;
    status.classList.toggle('error', error);
  }

  function commit(layout, feedback = '') {
    const error = M.validateLayout(layout);
    if (error) {
      message(error, true);
      return false;
    }
    commitDocument({ ...plan, layouts: { ...plan.layouts, [plan.active]: layout } }, feedback);
    return true;
  }

  function commitDocument(next, feedback = '') {
    if (history.record(plan, next)) {
      plan = next;
      save();
    }
    if (feedback) message(feedback);
    else if (storageAvailable) message();
    renderHistory();
  }

  function renderHistory() {
    $('undo').disabled = !history.canUndo;
    $('redo').disabled = !history.canRedo;
  }

  function restore(action) {
    if (drag) cancelDrag();
    const restored = history[action](plan);
    if (restored === plan) return;
    plan = restored;
    ui.preview = null;
    const layout = current();
    const target = selection();
    if (target.kind === 'part' && !target.part || target.kind === 'bay' && !layout.bays[target.index] ||
        target.kind === 'main' && layout.dividers[target.index] === undefined ||
        target.kind === 'feature' && !target.feature || target.kind === 'radius' && !target.radius) {
      ui.selected = 'bay-0';
    }
    ui.bay = selection().part?.bay ?? Math.min(ui.bay, layout.bays.length - 1);
    ui.travel = Object.create(null);
    message(action === 'undo' ? 'Edit undone.' : 'Edit redone.');
    save();
    render();
  }

  function selection() {
    const id = ui.selected;
    const match = /^(bay|main)-(\d+)$/.exec(id);
    if (match) return { kind: match[1], index: Number(match[2]) };
    if (id === 'notch') return { kind: 'notch' };
    if (['cabinet', 'columns', 'outline', 'outline-new', 'radius-new'].includes(id)) return { kind: id };
    if (id.startsWith('dim-')) return { kind: 'callout', key: id.slice(4) };
    if (id.startsWith('outline-')) {
      return { kind: 'feature', feature: current().features?.find(item => 'outline-' + item.id === id) };
    }
    if (id.startsWith('radius-')) {
      return { kind: 'radius', radius: current().radii?.find(item => 'radius-' + item.id === id) };
    }
    return { kind: 'part', part: current().parts.find(item => item.id === id) };
  }

  function choose(id) {
    if (drag) cancelDrag();
    ui.preview = null;
    ui.selected = id;
    const target = selection();
    if (target.kind === 'bay') ui.bay = target.index;
    if (target.kind === 'part' && target.part) ui.bay = target.part.bay;
    message();
    render();
  }

  function numberField(name, caption, value, placeholder = '', fitWidth = false) {
    const label = '<label for="field-' + name + '">' + caption + '</label>';
    const heading = fitWidth ? '<div class="field-heading">' + label +
      '<button class="fit-width" type="button" data-action="fit-width" title="Fit to available bay width" aria-label="Fit to available bay width">' +
      '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 3v10m12-10v10M4 8h8M6 6 4 8l2 2m4-4 2 2-2 2"/></svg></button></div>' : label;
    return '<div class="field">' + heading +
      '<input type="number" step="1" name="' + name + '" id="field-' + name + '" value="' +
      (value ?? '') + '" placeholder="' + esc(placeholder) + '"' + (placeholder ? '' : ' required') + '></div>';
  }

  function selectField(name, caption, options, selected, wide = false) {
    return '<div class="field' + (wide ? ' wide' : '') + '"><label for="field-' + name + '">' + caption +
      '</label><select name="' + name + '" id="field-' + name + '">' + Object.entries(options).map(([id, text]) =>
      '<option value="' + esc(id) + '"' + (String(selected) === id ? ' selected' : '') + '>' +
      esc(text) + '</option>').join('') + '</select></div>';
  }

  function boxField(name, caption, checked) {
    return '<div class="field wide"><label class="check"><input type="checkbox" name="' +
      name + '"' + (checked ? ' checked' : '') + '> ' + caption + '</label></div>';
  }

  function inspector(title, subtitle, fields, note = '', part = false) {
    return '<div class="inspector-header"><h2>' + esc(title) + '</h2>' +
      (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' +
      '<form id="edit-form"><div class="fields">' + fields + '</div>' +
      (note ? '<p class="field-note">' + esc(note) + '</p>' : '') +
      '<div class="inspector-actions"><button class="primary" type="submit">Apply</button>' +
      (part ? '<button class="danger" type="button" data-remove>Remove part</button>' : '') +
      '</div></form>';
  }

  function partInspector(part) {
    const bayOptions = Object.fromEntries(current().bays.map((bay, i) => [i, bay.name || 'Bay ' + (i + 1)]));
    const num = (name, caption, placeholder) => numberField(name, caption, part[name], placeholder);
    let fields = '<div class="field wide"><label for="part-name">Name</label><input id="part-name" name="name" ' +
      'maxlength="40" value="' + esc(part.name ?? '') + '"></div>' +
      selectField('bay', 'Bay', bayOptions, part.bay, true);
    let note = '';
    if (M.isBox(part)) {
      const fraction = ui.travel[part.id] ?? 0;
      const distance = Math.round(fraction * part.travel);
      fields += num('x', 'Left edge X') + num('y', 'Bottom edge Y') + num('z', 'Front edge Z') +
        numberField('width', 'Width', part.width, '', part.type === 'drawer') +
        num('height', 'Height') + num('depth', part.type === 'rack' ? 'Sleeve depth' : 'Depth') +
        num('travel', 'Maximum travel') +
        '<div class="field wide"><label for="pull-travel">Pull out · <output id="travel-value" for="pull-travel">' +
        distance + ' mm</output></label><input id="pull-travel" type="range" min="0" max="' + part.travel +
        '" value="' + distance + '"></div>';
      note = part.type === 'drawer' ? 'Preview the drawer travel in Side or Isometric.' :
        'See the rail travel in Side or Isometric view. The mount stays at Z = ' + M.sizeOf(current()).depth + ' mm.';
    } else if (part.type === 'divider') {
      fields += num('x', 'X') + num('y1', 'Bottom Y') + num('y2', 'Top Y') +
        num('z1', 'Front Z') + num('z2', 'Back Z');
    } else {
      const [left, right] = M.partBounds(current(), { ...part, x1: null, x2: null });
      const endpoint = (key, caption, bound) => numberField(key, caption, part[key + 'Anchor'] ? null : part[key],
        Number(bound.toFixed(1)) + (part[key + 'Anchor'] ? ' (attached)' : ' (bay edge)'),
        part.type === 'shelf' && key === 'x2');
      fields += endpoint('x1', 'Start X', left) + endpoint('x2', 'End X', right) + num('y', 'Height Y');
      fields += part.type === 'shelf' ? num('z1', 'Front Z') + num('z2', 'Back Z') : num('z', 'Depth Z');
      note = part.x1Anchor || part.x2Anchor ? 'Type an X coordinate to release a rail attachment.' :
        'Leave an X endpoint blank to follow that bay edge.';
    }
    return inspector(M.TYPES[part.type], 'Positions and dimensions in mm', fields, note, true);
  }

  function renderInspector() {
    const { kind, index, part, feature, radius, key } = selection();
    const layout = current();
    const size = M.sizeOf(layout);
    $('cabinet-setup').hidden = !ui.setup;
    $('setup-button').setAttribute('aria-expanded', String(ui.setup));
    $('cabinet-button').setAttribute('aria-pressed', String(kind === 'cabinet'));
    $('columns-button').setAttribute('aria-pressed', String(kind === 'columns'));
    $('outline-button').setAttribute('aria-pressed', String(['outline', 'notch', 'feature', 'radius',
      'outline-new', 'radius-new'].includes(kind)));
    let markup;
    if (kind === 'bay') {
      const [left, right] = M.bayBounds(layout, index);
      const bay = layout.bays[index];
      markup = inspector('Bay ' + (index + 1), (right - left) + ' mm wide · X ' + left + '–' + right,
        '<div class="field wide"><label for="bay-name">Name</label><input id="bay-name" name="name" ' +
        'maxlength="40" value="' + esc(bay.name) + '" placeholder="e.g. Everyday clothes"></div>' +
        selectField('owner', 'Assigned to', M.OWNERS, bay.owner, true));
    } else if (kind === 'main') {
      markup = inspector('Main divider ' + (index + 1), 'Full height and depth',
        numberField('x', 'Position X (mm)', layout.dividers[index]));
    } else if (kind === 'notch') {
      const n = layout.notch;
      markup = inspector('Side notch', 'Open from the front and selected side',
        boxField('enabled', 'Enable notch', n.enabled) + selectField('side', 'Side from front',
          { left: 'Left', right: 'Right' }, n.side, true) +
        numberField('y', 'Surface Y', n.y) + numberField('height', 'Opening height', n.height) +
        numberField('width', 'Width in from side', n.width) + numberField('depth', 'Depth from front', n.depth),
        'All values are in mm. Use the surface height to line up with the bed.');
    } else if (kind === 'cabinet') {
      const thickness = layout.thickness ?? M.defaultThickness;
      markup = inspector('Cabinet dimensions', 'Nominal size in mm',
        numberField('width', 'Width', size.width) + numberField('height', 'Height', size.height) +
        numberField('depth', 'Depth', size.depth) +
        numberField('internalThickness', 'Internal boards', thickness.internal) +
        numberField('edgeThickness', 'Cabinet edge boards', thickness.edge),
        layout.thickness ? 'Thickness changes the drawing appearance only.' :
          'Apply to use the suggested 18 mm boards, or enter your own thicknesses.');
    } else if (kind === 'callout') {
      markup = inspector('Dimension callout', key.replace('-', ' '),
        numberField('offset', 'Drawing offset', layout.callouts?.[key] ?? Drawing.callouts[key]) +
        '<button type="button" data-action="reset-callout">Reset position</button>');
    } else if (kind === 'columns') {
      const count = layout.bays.length;
      const max = Math.floor(size.width / M.MIN_BAY);
      const widths = layout.bays.map((_, i) => {
        const [a, b] = M.bayBounds(layout, i);
        return b - a;
      });
      markup = inspector('Custom columns', '1–' + max + ' columns at this width',
        numberField('count', 'Column count', count) +
        '<div class="field"><label for="layout-name">Layout name</label><input id="layout-name" name="layoutName" ' +
        'maxlength="40" value="' + esc(layout.name || 'Custom ' + count) + '"></div>' +
        '<div class="field wide"><label for="column-positions">Divider X positions (optional)</label>' +
        '<input id="column-positions" name="positions" placeholder="' + esc(layout.dividers.join(', ')) + '"></div>' +
        boxField('accept', 'Accept changes to automatic shelf and rail spans', false) +
        '<button type="button" data-action="preview-columns">Preview columns</button>' +
        '<button type="button" data-action="update-columns">Set current divider positions</button>',
        'Leave positions empty for equal widths. Current widths are ' + widths.join(', ') + ' mm.' +
        (widths.some(width => width < 100) ? ' This imported layout has a column under 100 mm.' : ''));
    } else if (kind === 'outline') {
      markup = '<div class="inspector-header"><h2>Outline</h2><p>Add or select a cut, extension, or radius.</p></div>' +
        '<div class="inspector-actions"><button type="button" data-action="cut">Cut in</button>' +
        '<button type="button" data-action="extend">Extend out</button>' +
        '<button type="button" data-action="round">Round corner</button></div><div class="stack outline-list">' +
        row('notch', 'Side notch', layout.notch.enabled ? layout.notch.side : 'Off') +
        (layout.features ?? []).map((feature, i) => row('outline-' + feature.id,
          (feature.kind === 'cut' ? 'Cut in ' : 'Extension ') + (i + 1), feature.offset + ' mm')).join('') +
        (layout.radii ?? []).map(radius => row('radius-' + radius.id, 'Corner radius', 'R' + radius.radius)).join('') +
        '</div>';
    } else if (kind === 'feature' || kind === 'outline-new') {
      const item = feature ?? ui.outlineDraft;
      const edits = M.shapeEdits(layout);
      const existing = feature ? edits.slice(0, edits.findIndex(edit => edit.id === feature.id)) : edits;
      const outline = Outline.build(size, existing);
      const edgeChoices = (outline.sections ?? []).flatMap(section => section.points.map((a, i) => {
        const b = section.points[(i + 1) % section.points.length];
        const vertical = a[0] === b[0];
        const edge = vertical ? (b[1] > a[1] ? 'right' : 'left') : (b[0] > a[0] ? 'bottom' : 'top');
        const [start, end] = (vertical ? [a[1], b[1]] : [a[0], b[0]]).sort((x, y) => x - y);
        const at = vertical ? a[0] : a[1];
        return [[edge, at, start, end, section.z1, section.z2].join(','),
          edge[0].toUpperCase() + edge.slice(1) + ' · ' + (vertical ? 'X ' : 'Y ') + at + ' · ' + start +
          '–' + end + ' · Z ' + section.z1 + '–' + section.z2];
      }));
      markup = inspector(item.kind === 'cut' ? 'Cut in' : 'Extend out', 'All measurements in mm',
        selectField('edge-template', 'Use an exposed edge', Object.fromEntries([['', 'Choose an edge'], ...edgeChoices]), '', true) +
        selectField('edge', 'Edge faces', { left: 'Left', right: 'Right', top: 'Up', bottom: 'Down' }, item.edge, true) +
        numberField('at', 'Edge coordinate', item.at) + numberField('offset', 'Offset from edge', item.offset) +
        numberField('start', 'Span start', item.start) + numberField('end', 'Span end', item.end) +
        numberField('z1', 'Front Z', item.z1) + numberField('z2', 'Back Z', item.z2) +
        (kind === 'outline-new' ? '<p class="field wide">The drawing previews valid changes as you edit.</p>' :
          '<button type="button" data-action="preview-outline">Preview</button>') +
        (feature ? '<button type="button" data-action="remove-outline">Remove feature</button>' : ''),
        'On a left or right edge, enter X for the edge and Y for the span. On a top or bottom edge, enter Y for the edge and X for the span.');
    } else if (kind === 'radius' || kind === 'radius-new') {
      const item = radius ?? ui.outlineDraft;
      const outline = M.outlineGeometry(layout);
      const choices = outline.sections.flatMap(section => section.corners.map(corner => {
        const [x, y] = corner.point;
        return [x + ',' + y + ',' + section.z1,
          (corner.sweep < 0 ? 'Inside' : 'Outside') + ' · X ' + x + ' · Y ' + y + ' · Z ' + section.z1];
      }));
      const selected = choices.find(([id]) => id.startsWith(item.x + ',' + item.y + ',') &&
        Number(id.split(',')[2]) === outline.sections.find(section => item.z >= section.z1 && item.z < section.z2)?.z1)?.[0];
      markup = inspector('Round corner', 'Inside and outside corners',
        selectField('corner', 'Corner', Object.fromEntries(choices), selected, true) +
        numberField('radius', 'Radius (mm)', item.radius) +
        '<button type="button" data-action="preview-outline">Preview</button>' +
        (radius ? '<button type="button" data-action="remove-outline">Remove radius</button>' : ''),
        'Set the radius to zero for a square corner.');
    } else {
      markup = partInspector(part);
    }
    $('inspector').innerHTML = markup;
  }

  function row(id, title, detail) {
    return '<button type="button" class="row-button" data-row="' + esc(id) + '" aria-pressed="' +
      (ui.selected === id) + '"><span title="' + esc(title) + '">' + esc(title) + '</span><small>' +
      esc(detail) + '</small></button>';
  }

  function renderLists() {
    const layout = current();
    const openBays = new Set([...$('parts').querySelectorAll('details[open]')].map(el => el.dataset.group));
    $('bays').innerHTML = layout.bays.map((bay, i) =>
      row('bay-' + i, bay.name || 'Bay ' + (i + 1), M.OWNERS[bay.owner])).join('');
    $('parts').innerHTML = layout.bays.map((bay, i) => {
      const parts = layout.parts.filter(part => part.bay === i);
      if (!parts.length) return '';
      const open = i === ui.bay || openBays.has(String(i));
      return '<details data-group="' + i + '"' + (open ? ' open' : '') + '><summary>' +
        esc(bay.name || 'Bay ' + (i + 1)) + ' parts</summary><div>' +
        parts.map(part => row(part.id, part.name?.trim() || M.TYPES[part.type],
          part.type === 'divider' ? 'X ' + part.x : 'Y ' + part.y)).join('') + '</div></details>';
    }).join('');
    const labels = Object.entries(plan.layouts).map(([id, item]) =>
      [id, item.name || item.bays.length + ' columns']);
    const buttons = [...$('layouts').querySelectorAll('button')];
    if (labels.length !== buttons.length || labels.some(([id, name], i) =>
      buttons[i].dataset.layout !== id || buttons[i].textContent !== name)) {
      $('layouts').innerHTML = labels.map(([id, name]) => '<button type="button" data-layout="' + esc(id) +
        '">' + esc(name) + '</button>').join('');
    }
    for (const button of $('layouts').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', button.dataset.layout === String(plan.active));
    }
    const { width, height, depth } = M.sizeOf(layout);
    $('cabinet-summary').textContent = width + ' W × ' + height + ' H × ' + depth + ' D mm · ' +
      layout.bays.length + ' columns';
    const bayName = layout.bays[ui.bay].name || 'Bay ' + (ui.bay + 1);
    $('add-button').setAttribute('aria-label', 'Add part to ' + bayName);
    $('add-button').title = 'Add part to ' + bayName;
    $('parts-menu').setAttribute('aria-label', 'Add part to ' + bayName);
  }

  function renderDrawing() {
    const layout = drag?.preview ?? ui.preview ?? current();
    drawing.innerHTML = Drawing.render(layout, { ...ui, projection: drag?.frame, guide: drag?.guide });
    drawing.setAttribute('aria-label', viewNames[ui.view] + ', ' + layout.bays.length + '-column wardrobe');
    const side = ui.view === 'side';
    drawing.classList.toggle('side-drawing', side);
    drawing.style.setProperty('--side-width', side ? layout.bays.length * Drawing.SIDE_WIDTH + 'px' : '');
    drawing.style.setProperty('--side-min-width', side ? layout.bays.length * 275 + 'px' : '');
    const surface = drawing.parentElement;
    surface.classList.toggle('side-surface', side);
    drawing.setAttribute('viewBox', drag?.viewBox ?? drawingViewBox(layout, ui.view));
  }

  const zoomSlider = $('drawing-zoom');
  const drawingSurface = drawing.parentElement;

  function setZoom(value, clientX, clientY) {
    const zoom = Math.max(Number(zoomSlider.min), Math.min(Number(zoomSlider.max), value));
    const point = new DOMPoint(clientX, clientY).matrixTransform(drawing.getScreenCTM().inverse());
    zoomSlider.value = zoom;
    zoomSlider.setAttribute('aria-valuetext', zoom + '%');
    $('zoom-level').value = zoom + '%';
    drawingSurface.style.setProperty('--drawing-scale', zoom / 100);
    const next = point.matrixTransform(drawing.getScreenCTM());
    drawingSurface.scrollLeft += next.x - clientX;
    drawingSurface.scrollTop += next.y - clientY;
  }

  zoomSlider.addEventListener('input', () => {
    if (drag) cancelDrag();
    const viewport = drawingSurface.getBoundingClientRect();
    setZoom(zoomSlider.valueAsNumber, viewport.left + viewport.width / 2, viewport.top + viewport.height / 2);
  });

  drawingSurface.addEventListener('wheel', event => {
    if (!event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    if (drag) return;
    const zoom = zoomSlider.valueAsNumber - Math.sign(event.deltaY) * Number(zoomSlider.step);
    setZoom(zoom, event.clientX, event.clientY);
  }, { passive: false });

  function drawingViewBox(layout, view, count = layout.bays.length) {
    const offsets = layout.callouts ?? {};
    const used = view === 'front' ? ['front-width', 'front-height'] : view === 'side' ? ['side-depth', 'side-height'] : [];
    const largest = Math.max(0, ...used.map(id => Math.abs(offsets[id] ?? 0)));
    const padding = Math.max(0, largest - 40);
    const width = view === 'side' ? Drawing.SIDE_WIDTH * count : 720;
    return [-padding, -padding, width + padding * 2, 630 + padding * 2].join(' ');
  }

  function render() {
    renderHistory();
    renderLists();
    renderInspector();
    renderView();
  }

  function renderView() {
    renderDrawing();
    for (const button of $('views').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', button.dataset.view === ui.view);
    }
    $('side-control').hidden = ui.view !== 'side';
    $('side-view').value = ui.side;
    $('drawing-hint').textContent = {
      front: 'Select a part and drag its square handles to resize it.',
      side: 'Select a part to resize it. Preview pull-out travel in the inspector.',
      iso: 'Select a part to see its position and dimensions.',
    }[ui.view];
  }

  function outlineEdit(layout, data, target) {
    const numeric = name => Number(data.get(name));
    if (target.kind === 'feature' || target.kind === 'outline-new') {
      const feature = { ...(target.feature ?? ui.outlineDraft), edge: data.get('edge') };
      for (const field of ['at', 'offset', 'start', 'end', 'z1', 'z2']) feature[field] = numeric(field);
      layout.features = [...(layout.features ?? [])];
      const index = layout.features.findIndex(item => item.id === feature.id);
      if (index < 0) layout.features.push(feature);
      else layout.features[index] = feature;
      return 'outline-' + feature.id;
    }
    const item = target.radius ?? ui.outlineDraft;
    const [x, y, z] = data.get('corner').split(',').map(Number);
    const radius = { ...item, x, y, z, radius: numeric('radius') };
    layout.radii = [...(layout.radii ?? [])];
    const index = layout.radii.findIndex(other => other.id === radius.id);
    if (index < 0) layout.radii.push(radius);
    else layout.radii[index] = radius;
    return 'radius-' + radius.id;
  }

  function previewNewOutline(form) {
    const layout = structuredClone(current());
    outlineEdit(layout, new FormData(form), selection());
    M.resizeBayParts(layout, current());
    const error = M.validateLayout(layout);
    ui.preview = error ? null : layout;
    message(error || 'Live outline preview. Select Apply to keep it.', Boolean(error));
    renderDrawing();
  }

  function applyColumns(data, preview = false, update = false) {
    const count = Number(data.get('count'));
    const typed = data.get('positions').trim();
    const positions = typed ? typed.split(',').map(value => value.trim() ? Number(value) : NaN) : undefined;
    if (update) {
      const original = current();
      if (count !== original.bays.length || !positions || positions.length !== count - 1) {
        message('Enter an X position for each existing divider, or use Apply to create a new column layout.', true);
        return;
      }
      const layout = { ...original, dividers: positions };
      delete layout.legacyPartition;
      M.resizeBayParts(layout, original);
      ui.preview = null;
      if (commit(layout, 'Divider positions updated.')) render();
      else renderDrawing();
      return;
    }
    const result = M.repartition(current(), count, data.has('accept'), positions);
    ui.preview = null;
    if (preview && result.preview) {
      ui.preview = result.preview;
      ui.view = 'front';
      renderView();
    }
    if (result.error) {
      message(result.error, true);
      if (!ui.preview) renderDrawing();
      return;
    }
    if (preview) {
      ui.preview = result.layout;
      ui.view = 'front';
      const width = M.sizeOf(result.layout).width;
      const bounds = [0, ...result.layout.dividers, width];
      message('Proposed widths: ' + bounds.slice(1).map((x, i) => x - bounds[i]).join(', ') +
        ' mm. ' + result.review + ' Select Apply to create this layout.');
      renderView();
      return;
    }
    const id = 'custom-' + newId();
    result.layout.name = data.get('layoutName').trim() || 'Custom ' + count;
    commitDocument({ ...plan, active: id, layouts: { ...plan.layouts, [id]: result.layout } }, 'Custom layout created.');
    ui.selected = 'bay-0';
    ui.bay = 0;
    ui.travel = Object.create(null);
    render();
    $('layouts').querySelector('[aria-pressed="true"]')?.focus();
  }

  function applyForm(form, fitWidth = false) {
    const target = selection();
    const { kind, index, part, key } = target;
    const data = new FormData(form);
    if (kind === 'columns') return applyColumns(data);
    ui.preview = null;
    const numeric = name => data.get(name) === '' ? null : Number(data.get(name));
    const layout = structuredClone(current());
    let nextSelection = ui.selected;
    if (kind === 'bay') {
      layout.bays[index] = { name: data.get('name').trim(), owner: data.get('owner') };
    } else if (kind === 'main') {
      layout.dividers[index] = numeric('x');
      if (layout.dividers[index] !== current().dividers[index]) delete layout.legacyPartition;
    } else if (kind === 'notch') {
      layout.notch = { enabled: data.has('enabled'), side: data.get('side'), y: numeric('y'),
        height: numeric('height'), width: numeric('width'), depth: numeric('depth') };
    } else if (kind === 'cabinet') {
      layout.size = { width: numeric('width'), height: numeric('height'), depth: numeric('depth') };
      layout.thickness = { internal: numeric('internalThickness'), edge: numeric('edgeThickness') };
      if (layout.size.width !== M.sizeOf(current()).width) delete layout.legacyPartition;
    } else if (kind === 'callout') {
      layout.callouts = { ...layout.callouts, [key]: numeric('offset') };
    } else if (['feature', 'outline-new', 'radius', 'radius-new'].includes(kind)) {
      nextSelection = outlineEdit(layout, data, target);
    } else {
      const edited = { ...part, bay: numeric('bay') };
      for (const name of Object.keys(part)) {
        if (name !== 'id' && name !== 'type' && name !== 'bay' && name !== 'name' && data.has(name)) {
          edited[name] = numeric(name);
        }
      }
      const name = data.get('name').trim();
      if (name) edited.name = name;
      else delete edited.name;
      if (part.type === 'rail') {
        for (const endpoint of ['x1', 'x2']) {
          edited[endpoint] = numeric(endpoint);
          if (edited[endpoint] !== null || edited.bay !== part.bay) delete edited[endpoint + 'Anchor'];
        }
      }
      if (M.isBox(part) && edited.bay !== part.bay && edited.x === part.x) {
        const [oldLeft] = M.bayBounds(layout, part.bay);
        const [left, right] = M.bayBounds(layout, edited.bay);
        edited.x = Math.round(Math.max(left, Math.min(right - edited.width, left + part.x - oldLeft)));
      }
      const replacement = fitWidth ? M.fitPartWidth(layout, edited) : edited;
      if (!replacement) return message('No available width at this height and depth in the selected bay.', true);
      layout.parts[layout.parts.findIndex(item => item.id === part.id)] = replacement;
    }
    if (kind === 'main' || kind === 'cabinet' || kind === 'feature' || kind === 'outline-new') {
      M.resizeBayParts(layout, current());
    }
    M.releaseRailAnchors(layout, current());
    if (commit(layout, 'Layout updated.')) {
      if (kind === 'part') ui.bay = numeric('bay');
      if (kind === 'notch') ui.side = layout.notch.side;
      ui.selected = nextSelection;
      render();
      $('edit-form')?.querySelector(fitWidth ? '[data-action="fit-width"]' : '[type="submit"]')?.focus();
    } else renderDrawing();
  }

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);

  $('inspector').addEventListener('submit', event => {
    event.preventDefault();
    applyForm(event.target);
  });
  $('inspector').addEventListener('input', event => {
    if (selection().kind === 'outline-new' && event.target.form?.id === 'edit-form') {
      previewNewOutline(event.target.form);
      return;
    }
    if (ui.preview) {
      ui.preview = null;
      message();
      renderDrawing();
    }
    if (event.target.id !== 'pull-travel') return;
    const part = selection().part;
    const distance = Number(event.target.value);
    ui.travel[part.id] = distance / part.travel;
    $('travel-value').textContent = distance + ' mm';
    if (ui.view === 'front') {
      ui.view = 'side';
    }
    renderView();
  });
  $('inspector').addEventListener('change', event => {
    if (event.target.name === 'edge-template' && event.target.value) {
      const values = event.target.value.split(',');
      for (const [i, name] of ['edge', 'at', 'start', 'end', 'z1', 'z2'].entries()) {
        event.target.form.elements[name].value = values[i];
      }
    }
    if (selection().kind === 'outline-new' && event.target.form?.id === 'edit-form') {
      previewNewOutline(event.target.form);
    }
  });
  $('inspector').addEventListener('click', event => {
    const item = event.target.closest('[data-row]');
    if (item) {
      choose(item.dataset.row);
      return;
    }
    const actionButton = event.target.closest('[data-action]');
    const action = actionButton?.dataset.action;
    if (action === 'fit-width') {
      if (actionButton.form.reportValidity()) applyForm(actionButton.form, true);
      return;
    }
    if (action) {
      const layout = structuredClone(current());
      const { feature, radius, key } = selection();
      if (action === 'cut' || action === 'extend') {
        const { width, height, depth } = M.sizeOf(layout);
        ui.view = 'front';
        ui.outlineDraft = { id: 'feature-' + newId(), kind: action, edge: action === 'cut' ? 'left' : 'top',
          at: action === 'cut' ? 0 : height, start: Math.floor((action === 'cut' ? height : width) / 3),
          end: Math.floor((action === 'cut' ? height : width) * 2 / 3), offset: 100, z1: 0, z2: depth };
        choose('outline-new');
        previewNewOutline($('edit-form'));
      } else if (action === 'round') {
        ui.view = 'front';
        ui.outlineDraft = { id: 'arc-' + newId(), x: 0, y: 0, z: 0, radius: 50 };
        choose('radius-new');
      } else if (action === 'reset-callout') {
        if (layout.callouts) delete layout.callouts[key];
        if (commit(layout)) render();
      } else if (action === 'remove-outline') {
        if (feature) layout.features = layout.features.filter(item => item.id !== feature.id);
        if (radius) layout.radii = layout.radii.filter(item => item.id !== radius.id);
        if (commit(layout)) choose('outline');
      } else if (action === 'preview-outline') {
        const form = event.target.form;
        if (!form.reportValidity()) return;
        outlineEdit(layout, new FormData(form), selection());
        const error = M.validateLayout(layout);
        ui.preview = error ? null : layout;
        message(error || 'Outline preview. Select Apply to keep it.', Boolean(error));
        renderDrawing();
      } else if (['preview-columns', 'update-columns'].includes(action) && event.target.form.reportValidity()) {
        applyColumns(new FormData(event.target.form), action === 'preview-columns', action === 'update-columns');
      }
      return;
    }
    if (!event.target.matches('[data-remove]')) return;
    const layout = structuredClone(current());
    layout.parts = layout.parts.filter(part => part.id !== ui.selected);
    M.releaseRailAnchors(layout, current());
    if (commit(layout)) {
      choose('bay-' + ui.bay);
      $('bays').querySelector('[aria-pressed="true"]').focus();
    }
  });

  for (const container of [$('bays'), $('parts')]) {
    container.addEventListener('click', event => {
      const target = event.target.closest('[data-row]');
      if (!target) return;
      choose(target.dataset.row);
      [...container.querySelectorAll('[data-row]')].find(row => row.dataset.row === ui.selected)?.focus();
    });
  }
  $('layouts').addEventListener('click', event => {
    const id = event.target.dataset.layout;
    if (!id || id === String(plan.active)) return;
    if (drag) cancelDrag();
    plan = { ...plan, active: /^\d+$/.test(id) ? Number(id) : id };
    ui.bay = 0;
    ui.selected = 'bay-0';
    ui.preview = null;
    ui.travel = Object.create(null);
    message();
    save();
    render();
  });
  $('setup-button').addEventListener('click', () => {
    ui.setup = !ui.setup;
    choose(ui.setup ? 'cabinet' : 'bay-' + ui.bay);
    if (ui.setup && window.innerWidth <= 760) $('cabinet-setup').scrollIntoView({ block: 'nearest' });
  });
  $('cabinet-button').addEventListener('click', () => choose('cabinet'));
  $('columns-button').addEventListener('click', () => choose('columns'));
  $('outline-button').addEventListener('click', () => choose('outline'));
  $('undo').addEventListener('click', () => restore('undo'));
  $('redo').addEventListener('click', () => restore('redo'));
  $('full-measurements').addEventListener('change', event => {
    ui.full = event.target.checked;
    renderDrawing();
  });
  $('snap').addEventListener('change', event => { ui.snap = event.target.checked; });
  $('custom-pointer').addEventListener('change', event => {
    drawing.classList.toggle('custom-pointer', event.target.checked);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (drag) cancelDrag();
      else if (!$('parts-menu').hidden) closePartsMenu(true);
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || $('print-preview').open ||
        event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    restore(key === 'y' || event.shiftKey ? 'redo' : 'undo');
  });
  $('views').addEventListener('click', event => {
    if (!event.target.dataset.view) return;
    if (drag) cancelDrag();
    ui.view = event.target.dataset.view;
    renderView();
  });
  $('side-view').addEventListener('change', event => {
    ui.side = event.target.value;
    renderDrawing();
  });

  const partIcons = {
    shelf: '<path d="M3 9h14l3 3H6zM6 12v3h14v-3M3 9v3l3 3"/>',
    divider: '<path d="M8 4h6l3 3v13l-3-3H8zM14 4v13"/>',
    rail: '<path d="M4 7v6m16-6v6M4 10h16M9 10v6m6-6v6"/>',
    rack: '<path d="M3 5h18v13H3zM7 9h10m-8 0v6m3-6v6m3-6v6"/>',
    drawer: '<path d="M3 7l4-3h15l-4 3v13H3zM18 7l4-3v13l-4 3M8 12h5"/>',
  };
  $('parts-menu').innerHTML = Object.entries(M.TYPES).map(([type, name]) => '<button type="button" data-type="' +
    type + '"><svg aria-hidden="true" viewBox="0 0 24 24">' + partIcons[type] + '</svg>' + name + '</button>').join('');

  function closePartsMenu(focus = false) {
    $('parts-menu').hidden = true;
    $('add-button').setAttribute('aria-expanded', 'false');
    if (focus) $('add-button').focus();
  }

  $('add-button').addEventListener('click', event => {
    const menu = $('parts-menu');
    if (!menu.hidden) return closePartsMenu(true);
    const button = event.currentTarget.getBoundingClientRect();
    const x = event.detail ? event.clientX : button.left;
    const y = event.detail ? event.clientY : button.bottom;
    menu.hidden = false;
    event.currentTarget.setAttribute('aria-expanded', 'true');
    menu.style.left = Math.max(6, Math.min(x, window.innerWidth - menu.offsetWidth - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(y, window.innerHeight - menu.offsetHeight - 6)) + 'px';
    menu.querySelector('button').focus();
  });
  document.addEventListener('pointerdown', event => {
    if (!$('parts-menu').hidden && !event.target.closest('#parts-menu, #add-button')) closePartsMenu();
  });
  $('parts-menu').addEventListener('keydown', event => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement);
    buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
      (index + buttons.length + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length].focus();
  });
  $('parts-menu').addEventListener('click', event => {
    const type = event.target.closest('[data-type]')?.dataset.type;
    if (!type) return;
    closePartsMenu(true);
    if (drag) cancelDrag();
    const layout = structuredClone(current());
    const id = 'part-' + newId();
    const part = M.makePart(layout, type, ui.bay, id);
    layout.parts.push(part);
    if (layout.notch.enabled && M.validateLayout(layout)) {
      const [, , bottom, top] = M.partBounds(layout, part);
      const offsets = [layout.notch.y - top, layout.notch.y + layout.notch.height - bottom]
        .sort((a, b) => Math.abs(a) - Math.abs(b));
      for (const offset of offsets) {
        layout.parts[layout.parts.length - 1] = type === 'divider' ?
          { ...part, y1: part.y1 + offset, y2: part.y2 + offset } : { ...part, y: part.y + offset };
        if (!M.validateLayout(layout)) break;
      }
    }
    if (commit(layout)) {
      choose(id);
      $('inspector').querySelector('select').focus();
    }
  });

  function pointerPoint(event) {
    return new DOMPoint(event.clientX, event.clientY)
      .matrixTransform(drag?.inverse ?? drawing.getScreenCTM().inverse());
  }

  function resizePart(layout, part, axis, dx, dy, dz) {
    const edited = { ...part };
    const bounds = M.partBounds(layout, part);
    for (const handle of axis.slice(7).split('-')) {
      const index = ['x1', 'x2', 'y1', 'y2', 'z1', 'z2'].indexOf(handle);
      const direction = handle[0];
      const delta = { x: dx, y: dy, z: dz }[direction];
      if (!delta) continue;
      const coordinate = Math.round(bounds[index] + delta);
      if (M.isBox(part)) {
        const start = handle.endsWith('1');
        const dimension = { x: 'width', y: 'height', z: 'depth' }[direction];
        if (start) edited[direction] = coordinate;
        edited[dimension] = part[dimension] + (start ? -delta : delta);
      } else {
        edited[handle] = coordinate;
        delete edited[handle + 'Anchor'];
      }
    }
    return edited;
  }

  function movedLayout(original, target, axis, dx, dy, screenDelta, dz = 0) {
    const layout = structuredClone(original);
    const { kind, index, part, feature, key } = target;
    if (kind === 'main') {
      layout.dividers[index] += dx;
      if (dx) delete layout.legacyPartition;
    } else if (kind === 'notch') {
      layout.notch.y += dy;
    } else if (kind === 'callout') {
      const originalOffset = layout.callouts?.[key] ?? Drawing.callouts[key];
      const offset = Math.max(-340, Math.min(340, originalOffset + Math.round(screenDelta)));
      if (offset !== originalOffset) layout.callouts = { ...layout.callouts, [key]: offset };
    } else if (kind === 'feature') {
      const item = layout.features.find(item => item.id === feature.id);
      const vertical = feature.edge === 'left' || feature.edge === 'right';
      if (axis === 'feature-offset') {
        const sign = ['left', 'bottom'].includes(feature.edge) ? -1 : 1;
        item.offset += (vertical ? dx : dy) * sign * (feature.kind === 'cut' ? -1 : 1);
      } else {
        item[axis === 'feature-start' ? 'start' : 'end'] += vertical ? dy : dx;
      }
    } else if (part) {
      const resizing = axis.startsWith('resize-');
      const moved = resizing ? resizePart(original, part, axis, dx, dy, dz) :
        Move.movePart(part, axis === 'y' ? 0 : dx, axis === 'x' ? 0 : dy);
      if (!resizing && dx && (part.type === 'divider' || M.isBox(part))) {
        const center = moved.x + (moved.width ?? 0) / 2;
        const next = layout.dividers.findIndex(x => center < x);
        moved.bay = next < 0 ? layout.bays.length - 1 : next;
      }
      layout.parts[layout.parts.findIndex(item => item.id === part.id)] = moved;
    }
    if (kind === 'main') M.resizeBayParts(layout, original);
    M.releaseRailAnchors(layout, original);
    return layout;
  }

  function snapCandidates(layout, part) {
    const candidates = [];
    const [a, b, c, d, e, f] = M.partBounds(layout, part);
    const add = (axis, value, edge, id) => candidates.push({
      axis, value, delta: Math.round(value - edge), id,
    });
    if (M.isBox(part)) {
      const geometry = M.outlineGeometry(layout);
      for (const [i, [x1, x2]] of geometry.slices((c + d) / 2, e, f).entries()) {
        if (Number.isInteger(x1)) add('x', x1, a, 'wall-left-' + i);
        if (Number.isInteger(x2)) add('x', x2, b, 'wall-right-' + i);
      }
      for (const [i, wall] of layout.dividers.entries()) {
        add('x', wall, a, 'divider-' + i + '-left');
        add('x', wall, b, 'divider-' + i + '-right');
      }
      const walls = geometry.sections.filter(section => section.z1 < f && section.z2 > e)
        .flatMap(section => section.segments.filter(([start, end]) => start[1] === end[1] &&
          Math.min(start[0], end[0]) < b && Math.max(start[0], end[0]) > a));
      for (const [i, [start, end]] of walls.entries()) {
        add('y', start[1], end[0] > start[0] ? c : d, 'wall-y-' + i);
      }
    } else if (part.type === 'shelf' || part.type === 'rail') {
      for (const neighbour of layout.parts) {
        if (neighbour.id === part.id || neighbour.type === 'divider') continue;
        const [left, right, low, high] = M.partBounds(layout, neighbour);
        if (Math.abs(neighbour.bay - part.bay) > 1 && (right < a || left > b)) continue;
        add('y', low, c, neighbour.id + '-low');
        if (high !== low) add('y', high, c, neighbour.id + '-high');
      }
    }
    return candidates;
  }

  drawing.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag || ui.preview) return;
    const target = event.target.closest('[data-select]');
    if (!target) return;
    const axis = target.dataset.drag;
    const start = axis && pointerPoint(event);
    const frame = axis && Drawing.frame(current(), ui);
    const matrix = axis && drawing.getScreenCTM();
    const viewBox = drawing.getAttribute('viewBox');
    choose(target.dataset.select);
    if (!axis) return;
    const screenScale = Math.hypot(matrix.a, matrix.b);
    drag = { id: event.pointerId, axis, start, original: current(), frame, viewBox, inverse: matrix.inverse(),
      threshold: 3 / screenScale, tolerance: 10 / (screenScale * frame.scale), target: selection(), started: false };
    event.preventDefault();
    drawing.setPointerCapture(event.pointerId);
  });
  drawing.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const point = pointerPoint(event);
    const dx = Math.round((point.x - drag.start.x) / drag.frame.scale);
    const dy = Math.round((drag.start.y - point.y) / drag.frame.scale);
    const screenDelta = drag.axis === 'callout-x' ? point.x - drag.start.x : point.y - drag.start.y;
    if (!drag.started && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < drag.threshold) return;
    drag.started = true;
    const dz = ui.view === 'side' ? dx * drag.frame.depthDirection : 0;
    let layout = movedLayout(drag.original, drag.target, drag.axis, dx, dy, screenDelta, dz);
    drag.guide = null;
    const resizing = drag.axis.startsWith('resize-');
    if (resizing && drag.target.part?.type === 'rail' && dx) {
      const rail = layout.parts.find(part => part.id === drag.target.part.id);
      const endpoint = drag.axis.slice(7);
      const candidates = M.railSupports(layout, rail, endpoint).map(support => ({
        ...support, id: support.anchor, axis: 'x', value: support.x, delta: support.x - rail[endpoint],
      }));
      drag.guide = Move.nearestSnap(candidates, 'x', drag.tolerance, candidate => {
        rail[endpoint + 'Anchor'] = candidate.anchor;
        if (!M.validateLayout(layout)) return true;
        delete rail[endpoint + 'Anchor'];
        return false;
      });
    } else if (!resizing && ui.snap && drag.target.part && (dx || dy)) {
      const moved = layout.parts.find(part => part.id === drag.target.part.id);
      const snap = Move.nearestSnap(snapCandidates(layout, moved), drag.axis, drag.tolerance, candidate => {
        const snapped = movedLayout(drag.original, drag.target, drag.axis,
          dx + (candidate.axis === 'x' ? candidate.delta : 0), dy + (candidate.axis === 'y' ? candidate.delta : 0), 0);
        if (M.validateLayout(snapped)) return false;
        layout = snapped;
        return true;
      });
      if (snap) drag.guide = snap;
    }
    const error = M.validateLayout(layout);
    if (error) {
      message(error, true);
      renderDrawing();
      return;
    }
    drag.preview = layout;
    message();
    renderDrawing();
    renderInspector();
  });
  drawing.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const { preview } = drag;
    drag = null;
    if (preview) {
      commit(preview);
      if (selection().part) ui.bay = selection().part.bay;
    }
    render();
  });
  function cancelDrag(event) {
    if (!drag || event && event.pointerId !== drag.id) return;
    const id = drag.id;
    drag = null;
    if (drawing.hasPointerCapture(id)) drawing.releasePointerCapture(id);
    message();
    render();
  }
  drawing.addEventListener('pointercancel', cancelDrag);
  drawing.addEventListener('lostpointercapture', cancelDrag);

  async function saveAs() {
    if (typeof window.showSaveFilePicker !== 'function') {
      message('Save As needs a browser with a native file picker. Open the planner in Chrome or Edge.', true);
      return false;
    }
    const json = new Blob([JSON.stringify(plan, null, 2) + '\n'], { type: 'application/json' });
    try {
      const handle = await window.showSaveFilePicker({
        ...await pickerOptions(),
        suggestedName: importedName || 'wardrobe-plan.json',
      });
      const remembered = rememberPickerFile(handle);
      await json.stream().pipeTo(await handle.createWritable());
      await remembered;
      importedName = handle.name;
      savedSnapshot = JSON.stringify(plan);
      message('Saved ' + handle.name + '.');
      return true;
    } catch (error) {
      if (error.name !== 'AbortError') message('Save failed. ' + error.message, true);
      return false;
    }
  }

  $('export-button').addEventListener('click', saveAs);

  function startNewDesign() {
    plan = M.createDocument();
    history = window.WardrobeHistory.createHistory();
    savedSnapshot = JSON.stringify(plan);
    importedName = '';
    ui.preview = null;
    ui.selected = 'bay-0';
    ui.bay = 0;
    ui.travel = Object.create(null);
    ui.side = 'left';
    if (storageAvailable) {
      try { localStorage.removeItem(planNameKey); } catch {}
    }
    save();
    render();
    message('New design created.');
  }

  $('new-design-button').addEventListener('click', () => {
    if (!isDirty()) {
      startNewDesign();
      return;
    }
    $('unsaved-changes').showModal();
  });

  $('unsaved-changes').addEventListener('click', async event => {
    const action = event.target.closest('[data-unsaved-action]')?.dataset.unsavedAction;
    if (!action) return;
    if (action === 'cancel') {
      $('unsaved-changes').close();
      return;
    }
    if (action === 'save') {
      $('unsaved-changes').close();
      if (!await saveAs()) return;
    } else {
      $('unsaved-changes').close();
    }
    startNewDesign();
  });

  async function importPlan(file, request) {
    try {
      const imported = M.parseDocument(await file.text());
      if (request !== pendingImport) return;
      if (drag) cancelDrag();
      ui.preview = null;
      importedName = file.name;
      commitDocument(imported, 'Plan imported.');
      savedSnapshot = JSON.stringify(plan);
      if (storageAvailable) {
        // An identical plan can be imported under a new filename without creating a history entry.
        try {
          localStorage.setItem(planNameKey, importedName);
        } catch {
          message('Plan imported. The filename could not be remembered after reopening.', true);
        }
      }
      ui.selected = 'bay-0';
      ui.bay = 0;
      ui.travel = Object.create(null);
      ui.side = current().notch.side;
      render();
    } catch (error) {
      if (request === pendingImport) message('Import failed. ' + error.message, true);
    }
  }

  $('import-button').addEventListener('click', async () => {
    if (typeof window.showOpenFilePicker !== 'function') {
      $('import-file').click();
      return;
    }
    const request = ++pendingImport;
    try {
      const [handle] = await window.showOpenFilePicker(await pickerOptions());
      await rememberPickerFile(handle);
      await importPlan(await handle.getFile(), request);
    } catch (error) {
      if (request === pendingImport && error.name !== 'AbortError') message('Import failed. ' + error.message, true);
    }
  });
  $('import-file').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) void importPlan(file, ++pendingImport);
  });

  function preparePrint(full, target = 'print-sheet') {
    const layout = plan.layouts[plan.active];
    const side = ui.side;
    const description = layout.notch.enabled ? ' · ' + layout.notch.side + ' notch' : '';
    const { width, height, depth } = M.sizeOf(layout);
    function figure(view, title, sideBays) {
      const viewBox = drawingViewBox(layout, view, sideBays?.length);
      return '<figure><figcaption>' + esc(title) + '</figcaption><svg viewBox="' + viewBox +
        '" role="img" aria-label="' + esc(title) + '">' +
        Drawing.render(layout, { view, side, travel: ui.travel, interactive: false, full, sideBays, sheet: target }) + '</svg></figure>';
    }
    const sideRows = [];
    for (let i = 0; i < layout.bays.length; i += 3) {
      const bays = layout.bays.slice(i, i + 3).map((_, index) => i + index);
      sideRows.push(figure('side', viewNames.side + ' · ' + side + ' · ' +
        (bays.length === 1 ? 'Bay ' + (i + 1) : 'Bays ' + (i + 1) + '–' + (i + bays.length)),
        bays.length === 3 ? bays : [...bays, ...Array(3 - bays.length).fill(null)]));
    }
    $(target).innerHTML = '<h1>Wardrobe plan</h1><p>' + layout.bays.length +
      ' columns · ' + width + ' W × ' + height + ' H × ' + depth + ' D mm nominal' + description + '</p>' +
      '<div class="print-drawings' + (full ? ' full-print' : '') + '"><section class="print-view">' +
      figure('front', viewNames.front) + '</section><section class="print-view side-print">' +
      sideRows.join('') + '</section><section class="print-view">' + figure('iso', viewNames.iso) + '</section></div>';
  }
  function refreshPrintPreview() {
    preparePrint($('print-measurements').checked, 'print-preview-content');
  }
  $('print-button').addEventListener('click', () => {
    $('print-measurements').checked = ui.full;
    refreshPrintPreview();
    $('print-preview').showModal();
  });
  $('print-measurements').addEventListener('change', refreshPrintPreview);
  $('send-print').addEventListener('click', () => window.print());
  window.addEventListener('beforeprint', () => preparePrint($('print-preview').open ?
    $('print-measurements').checked : ui.full));
  render();
}());
