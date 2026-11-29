const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('./model.js');
const { createDocument, bayBounds, notchBox, rackGeometry, validateLayout, parseDocument, partBounds } = model;

test('resizing existing bays scales their parts and preserves rail attachments', () => {
  const original = createDocument().layouts[3];
  original.dividers = [600, 1200];
  original.parts = [
    { ...model.makePart(original, 'drawer', 0, 'drawer'), x: 0, width: 600, name: 'Shoes' },
    { ...model.makePart(original, 'rack', 1, 'rack'), x: 750, width: 300 },
    { ...model.makePart(original, 'divider', 1, 'support'), x: 900 },
    { ...model.makePart(original, 'rail', 1, 'rail'), y: 1200, x1Anchor: 'main-0', x2Anchor: 'support' },
    { ...model.makePart(original, 'shelf', 0, 'shelf'), x1: 150 },
    model.makePart(original, 'shelf', 2, 'other'),
  ];
  const layout = { ...original, dividers: [800, 1200] };
  model.resizeBayParts(layout, original);
  const [drawer, rack, divider, rail, shelf, other] = layout.parts;
  assert.deepEqual(drawer, { ...original.parts[0], width: 800 });
  assert.deepEqual(rack, { ...original.parts[1], x: 900, width: 200 });
  assert.equal(divider.x, 1000);
  assert.deepEqual(rail, original.parts[3]);
  assert.deepEqual(partBounds(layout, rail).slice(0, 2), [800, 1000]);
  assert.deepEqual(shelf, { ...original.parts[4], x1: 200 });
  assert.deepEqual(other, original.parts[5]);
  assert.equal(original.parts[0].width, 600);
  assert.equal(validateLayout(layout), '');
});

test('a drawer fitted against a notch follows the new clear opening', () => {
  const original = createDocument().layouts[3];
  original.notch.enabled = true;
  original.parts = [{ ...model.makePart(original, 'drawer', 0, 'drawer'), y: 650, x: 300, width: 307 }];
  const layout = { ...original, dividers: [500, original.dividers[1]] };
  model.resizeBayParts(layout, original);
  assert.deepEqual(partBounds(layout, layout.parts[0]).slice(0, 2), [300, 500]);
  assert.equal(validateLayout(layout), '');
});

test('presets have the specified widths, separate edits and valid geometry', () => {
  const { layouts } = createDocument();
  assert.deepEqual(layouts[3].dividers, [607, 1214]);
  assert.deepEqual(layouts[4].dividers, [455, 910, 1366]);
  for (const layout of Object.values(layouts)) {
    assert.equal(validateLayout(layout), '');
    assert.equal(bayBounds(layout, 0)[0], 0);
    assert.equal(bayBounds(layout, layout.bays.length - 1)[1], 1821);
  }
  layouts[3].bays[0].name = 'Linen';
  assert.equal(layouts[4].bays[0].name, '');
});

test('left and right notches mirror, allow full depth and enforce the outer bay', () => {
  const layout = createDocument().layouts[4];
  layout.notch.enabled = true;
  assert.deepEqual(notchBox(layout.notch), [0, 300, 600, 900, 0, 350]);
  assert.equal(validateLayout(layout), '');
  Object.assign(layout.notch, { side: 'right', depth: 600 });
  assert.deepEqual(notchBox(layout.notch), [1521, 1821, 600, 900, 0, 600]);
  assert.equal(validateLayout(layout), '');
  layout.notch.width = 456;
  assert.match(validateLayout(layout), /outer bay/i);
});

test('boundary contact is allowed, occupied notch volume is rejected, and Z matters', () => {
  const layout = createDocument().layouts[3];
  layout.notch.enabled = true;
  delete layout.thickness; // A stored layout from before board thickness was added.
  const shelf = { id: 'edge', type: 'shelf', bay: 0, x1: 0, x2: null, y: 600, z1: 0, z2: 600 };
  layout.parts.push(shelf);
  assert.equal(validateLayout(layout), '');
  shelf.y = 700;
  assert.match(validateLayout(layout), /notch.*shelf/i);
  shelf.z1 = 350;
  assert.equal(validateLayout(layout), '');
  shelf.z1 = 349;
  assert.match(validateLayout(layout), /notch.*shelf/i);
});

test('automatic spans follow bay changes, custom spans constrain divider movement', () => {
  const layout = createDocument().layouts[3];
  const part = layout.parts.find(p => p.bay === 0 && p.type === 'shelf');
  layout.dividers[0] = 650;
  assert.deepEqual(partBounds(layout, part).slice(0, 2), [0, 650]);
  part.x2 = 630;
  layout.dividers[0] = 610;
  assert.match(validateLayout(layout), /shelf.*bay 1/i);
});

test('rack travel leaves its mounting point fixed and brings the entire usable segment forward', () => {
  const layout = createDocument().layouts[3];
  const rack = layout.parts.find(p => p.type === 'rack');
  const parked = rackGeometry(rack, 0);
  const extended = rackGeometry(rack, 1);
  assert.equal(parked.mountZ, 600);
  assert.equal(extended.mountZ, parked.mountZ);
  assert.ok(parked.endZ > parked.startZ);
  assert.ok(extended.endZ < 0);
  assert.equal(parked.endZ - extended.endZ, rack.travel);
});

test('import round trips both templates and rejects malformed stored geometry', () => {
  const document = createDocument();
  document.layouts[4].notch.enabled = true;
  document.active = 4;
  assert.deepEqual(parseDocument(JSON.stringify(document)), document);
  document.layouts[4].notch.depth = 601;
  assert.throws(() => parseDocument(JSON.stringify(document)), /depth/i);
  assert.throws(() => parseDocument('{"version":2}'), /version/i);
  assert.throws(() => parseDocument('{"version":1,"active":3,"layouts":{"3":null}}'), /layout/i);
});

test('import rejects part IDs reserved for built-in drawing selections', () => {
  const document = createDocument();
  for (const id of ['notch', 'bay-0', 'main-0']) {
    document.layouts[3].parts[0].id = id;
    assert.throws(() => parseDocument(JSON.stringify(document)), /invalid or duplicate part/i);
  }
});


test('changing thickness leaves the nominal outline and part bounds unchanged', () => {
  const layout = createDocument().layouts[3];
  const shelf = layout.parts.find(p => p.type === 'shelf' && p.bay === 0);
  shelf.y = 720;
  layout.features = [
    { id: 'cut', kind: 'cut', edge: 'left', at: 0, start: 600, end: 900, offset: 300, z1: 0, z2: 350 },
    { id: 'extended', kind: 'extend', edge: 'right', at: 1821, start: 600, end: 900, offset: 100, z1: 0, z2: 600 },
  ];
  assert.equal(validateLayout(layout), '');
  const envelope = model.outlineGeometry(layout).bounds;
  assert.deepEqual(partBounds(layout, shelf), [300, 607, 720, 720, 0, 600]);
  Object.assign(layout.thickness, { edge: 25, internal: 20 });
  assert.deepEqual(model.outlineGeometry(layout).bounds, envelope);
  assert.deepEqual(partBounds(layout, shelf), [300, 607, 720, 720, 0, 600]);

  shelf.y = 20;
  assert.equal(validateLayout(layout), '');
});

test('older v2 files retain thin panels and unchanged spans across export and import', () => {
  const document = createDocument();
  for (const layout of Object.values(document.layouts)) delete layout.thickness;
  const original = JSON.stringify(document);
  const roundTrip = parseDocument(original);
  assert.equal(JSON.stringify(roundTrip), original);
  const first = roundTrip.layouts[3];
  assert.deepEqual(partBounds(first, first.parts[0]), [0, 607, 2110, 2110, 0, 600]);
  assert.deepEqual(model.thicknessOf(first), { internal: 0, edge: 0 });
  const derived = model.repartition(first, 3, true);
  assert.deepEqual(derived.layout.thickness, { internal: 18, edge: 18 });
  assert.equal(first.thickness, undefined);
  derived.layout.thickness.internal = 19;
  assert.equal(partBounds(derived.layout, derived.layout.parts[0])[1], 607);
});

test('visual thickness may overlap between shelves and cabinet edges', () => {
  const layout = createDocument().layouts[3];
  const shelf = model.makePart(layout, 'shelf', 0, 'low');
  layout.parts = [{ ...shelf, y: 0 }, { ...shelf, id: 'next', y: 10 }];
  const before = layout.parts.map(part => partBounds(layout, part));
  layout.thickness = { internal: 200, edge: 1290 };
  assert.equal(validateLayout(layout), '');
  assert.deepEqual(layout.parts.map(part => partBounds(layout, part)), before);
});

test('fit width uses the widest opening clear of a notch and a short divider', () => {
  const layout = createDocument().layouts[3];
  layout.notch.enabled = true;
  const shelf = { ...model.makePart(layout, 'shelf', 0, 'fit-shelf'), y: 750, x1: 310, x2: 350 };
  const divider = { ...model.makePart(layout, 'divider', 0, 'obstacle'), x: 400, y1: 650, y2: 800 };
  layout.parts = [shelf, divider];
  const fitted = model.fitPartWidth(layout, shelf);
  assert.deepEqual(fitted, { ...shelf, x1: 400, x2: 607 });
  assert.equal(validateLayout({ ...layout, parts: [fitted, divider] }), '');

  const drawer = { ...model.makePart(layout, 'drawer', 0, 'fit-drawer'), y: 550, x: 320, width: 50 };
  layout.parts = [drawer, divider];
  const fittedDrawer = model.fitPartWidth(layout, drawer);
  assert.deepEqual(fittedDrawer, { ...drawer, x: 400, width: 207 });
  assert.equal(validateLayout({ ...layout, parts: [fittedDrawer, divider] }), '');
});

test('rails stay attached to a divider across edits and export, and detach if it is removed', () => {
  const document = createDocument();
  const layout = document.layouts[3];
  const rail = layout.parts.find(p => p.type === 'rail' && p.bay === 0);
  layout.parts.push({ ...model.makePart(layout, 'divider', 0, 'support'), x: 395, y2: rail.y + 100 });
  rail.x2Anchor = 'support';
  assert.equal(validateLayout(layout), '');
  assert.equal(partBounds(layout, rail)[1], 395);
  const restored = parseDocument(JSON.stringify(document)).layouts[3];
  const attached = restored.parts.find(p => p.id === rail.id);
  restored.parts.find(p => p.id === 'support').x += 50;
  assert.equal(partBounds(restored, attached)[1], 445);
  const previous = structuredClone(restored);
  restored.parts = restored.parts.filter(p => p.id !== 'support');
  model.releaseRailAnchors(restored, previous);
  assert.equal(attached.x2Anchor, undefined);
  assert.equal(partBounds(restored, attached)[1], 445);
  assert.equal(validateLayout(restored), '');
  attached.x2Anchor = 'main-0';
  restored.dividers[0] += 10;
  assert.equal(partBounds(restored, attached)[1], 617);
});

test('the drawer saves closed geometry and projects the configured travel', () => {
  const document = createDocument();
  const layout = document.layouts[3];
  const drawer = model.makePart(layout, 'drawer', 0, 'first-drawer');
  layout.parts.push(drawer);
  const restored = parseDocument(JSON.stringify(document)).layouts[3];
  const closed = model.drawerBounds(restored, drawer, 0);
  const extended = model.drawerBounds(restored, drawer, 1);
  assert.deepEqual(extended.slice(0, 4), closed.slice(0, 4));
  assert.deepEqual(extended.slice(4), closed.slice(4).map(z => z - drawer.travel));
  drawer.height = 18;
  assert.equal(validateLayout(layout), '');
});
