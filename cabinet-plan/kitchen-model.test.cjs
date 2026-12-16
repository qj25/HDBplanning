const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('./kitchen-model.js');

test('the 810 mm fronts and joined 70 mm end keep the peninsula length', () => {
  const plan = model.validate(model.starter());
  const bases = plan.items.filter(item => item.run === 'peninsula' && item.kind === 'base');
  const [, storage] = bases;
  assert.deepEqual(bases.map(item => [item.id, item.x, item.width]), [['B05', 670, 810], ['B06', 1480, 880]]);
  assert.equal(storage.x + storage.width, 2360);
  assert.equal(storage.endExtension, 70);
  assert.equal(storage.cornerRadius, 50);

  const { endExtension, cornerRadius, ...oldStorage } = storage;
  oldStorage.width -= endExtension;
  const doors = storage.parts.filter(part => part.kind === 'door');
  assert.equal(doors.length, 2);
  assert.equal(storage.parts.some(part => part.kind === 'slider'), false);
  for (const door of doors) {
    assert.deepEqual(model.partBounds(plan, storage, door), model.partBounds(plan, oldStorage, door));
    assert.deepEqual(model.motion(plan, storage, door), model.motion(plan, oldStorage, door));
  }
  const shelf = model.partBounds(plan, storage, storage.parts.find(part => part.kind === 'shelf'));
  assert.ok(shelf.x < oldStorage.x + oldStorage.width);
  assert.ok(shelf.x + shelf.w > oldStorage.x + oldStorage.width);
  assert.ok(shelf.y + shelf.d <= storage.depth - cornerRadius);
});

test('older peninsula layouts update to the requested widths and preserve custom storage notes', () => {
  const saved = model.starter();
  const storage = saved.items.find(item => item.id === 'B06');
  const drawers = saved.items.find(item => item.id === 'B05');
  delete storage.endExtension;
  delete storage.cornerRadius;
  drawers.width = 770;
  Object.assign(storage, { x: 1440, width: 770, notes: 'Keep my storage notes' });
  saved.items.push(model.make('B07', 'base', 'peninsula', 2210, {
    width: 150, cornerRadius: 150, parts: [
      model.part('rear-panel', 'slider', 'Rear sliding panel', .085, .96, '', { right: .51 }),
      model.part('front-panel', 'slider', 'Front sliding panel', .085, .96, '', { left: .49, hinge: 'right' })
    ]
  }));
  const revised = model.validate(model.revisePeninsulaStorage(model.validate(saved)));
  const joined = revised.items.find(item => item.id === 'B06');
  assert.deepEqual(joined, { ...storage, x: 1480, width: 880, endExtension: 70, cornerRadius: 50 });
  assert.equal(revised.items.some(item => item.id === 'B07'), false);
  assert.deepEqual(revised.items.find(item => item.id === 'B05'), { ...drawers, width: 810 });
  assert.equal(model.revisePeninsulaStorage(revised), revised);
  assert.equal(storage.width, 770);

  const unsplit = structuredClone(saved);
  unsplit.items = unsplit.items.filter(item => item.id !== 'B07');
  const previousJoined = structuredClone(unsplit);
  Object.assign(previousJoined.items.find(item => item.id === 'B06'), { width: 920, endExtension: 150, cornerRadius: 50 });
  assert.deepEqual(model.revisePeninsulaStorage(previousJoined), revised);

  Object.assign(unsplit.items.find(item => item.id === 'B05'), { width: 845 });
  Object.assign(unsplit.items.find(item => item.id === 'B06'), { x: 1515, width: 845 });
  assert.deepEqual(model.revisePeninsulaStorage(unsplit,{includeUnsplit:true}), revised);
});

test('a fridge panel aligns with the cabinet front and stops beneath the beam', () => {
  const plan = model.starter();
  const drawers = plan.items.find(item => item.id === 'B05');
  const cabinet = model.make('U06', 'upper', 'peninsula', 20, { depth: 273, z: 1930, height: 298 });
  const beam = model.make('E01', 'beam', 'peninsula', 0, { width: plan.room.width });
  const panel = model.part('guard', 'guard', 'Fridge-side panel', .975, 1, '', { frontAlignedWith: cabinet.id });
  drawers.parts.push(panel);
  plan.items.push(cabinet, beam);
  model.validate(plan);

  const b = model.partBounds(plan, drawers, panel);
  const fridgeTop = model.bounds(plan, cabinet);
  assert.equal(b.y + b.d, fridgeTop.y + fridgeTop.d);
  assert.equal(b.y, model.bounds(plan, drawers).y);
  assert.equal(b.z + b.h, beam.z);
  assert.equal(beam.z + beam.height, plan.room.height);
});

test('a rear notch clears the beam while retaining the upper cabinet front and lower depth', () => {
  const plan = { ...model.starter(), items: [] };
  const cabinet = model.make('U06', 'upper', 'peninsula', 20, {
    width: 650, depth: 600, height: 670, offset: 197, z: 1930,
    parts: [model.part('shelf', 'shelf', 'Shelf', .5, .512, '')]
  });
  plan.items.push(cabinet, model.make('E01', 'beam', 'peninsula', 0, { width: plan.room.width }));
  assert.ok(model.warnings(plan).some(issue => issue.level === 'conflict'));
  cabinet.beamNotch = 'E01';
  model.validate(plan);

  const b = model.bounds(plan, cabinet);
  const notch = model.beamCutout(plan, cabinet);
  assert.deepEqual([notch.y, notch.d, notch.z, notch.h], [197, 76, 2228, 372]);
  assert.deepEqual(model.cutBeam(b, notch).map(box => [box.y, box.d, box.z, box.h]), [
    [197, 600, 1930, 298], [273, 524, 2228, 372]
  ]);
  assert.equal(model.partBounds(plan, cabinet, cabinet.parts[0]).y, 273);
  assert.ok(!model.warnings(plan).some(issue => issue.level === 'conflict'));
});
