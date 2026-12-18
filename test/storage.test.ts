import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import {
  columnName,
  describePlacement,
  overPlaced,
  parseStorage,
  placesOfWine,
  removeBottles,
  locationsByWine,
  bondTotals,
  clearEnPrimeur,
  moveBottle,
  moveInRack,
  onlyInBond,
  saveBond,
  setEnPrimeur,
  saveFridge,
  saveRack,
  CASE_SIZES,
  splitCase,
  standingProblems,
  unassignedBottles,
  addToBond,
  StorageError,
  type Rack,
  type Storage,
} from '../src/storage.ts';

const rack: Rack = {
  id: 'rack-a',
  name: 'Wine rack',
  columns: 3,
  rows: 4,
  columnLabels: ['France 1', '', 'Spain'],
};

const storage = (placements: Storage['placements'] = []): Storage => ({
  racks: [rack],
  placements,
  fridges: [],
  fridgePlacements: [],
  bonds: [],
  bondPlacements: [],
  enPrimeur: [],
});

const fridgeInput = {
  name: 'Left fridge',
  shelves: [
    { label: 'Top', capacity: 2, zone: 'Upper' },
    { label: '', capacity: 3, zone: 'Lower' },
  ],
  zones: [
    { name: 'Upper', temperature: 16 },
    { name: 'Lower', temperature: 11.5 },
  ],
  humidity: 65,
};

/** Storage with the fridge above and these bottles on its shelves. */
const withFridge = (...shelves: number[]): Storage => ({
  ...storage(),
  fridges: [{ id: 'fridge-l', ...fridgeInput }],
  fridgePlacements: shelves.map((shelf, i) => ({ wineId: String(100 + i), fridge: 'fridge-l', shelf })),
});

const json = (value: unknown) => JSON.stringify(value);

describe('parseStorage', () => {
  test('reads racks and placements', () => {
    const read = parseStorage(json(storage([{ wineId: '100', rack: 'rack-a', column: 1, position: 2 }])));
    assert.equal(read.racks[0]!.name, 'Wine rack');
    assert.deepEqual(read.placements, [{ wineId: '100', rack: 'rack-a', column: 1, position: 2 }]);
  });

  test('treats a missing list as empty', () => {
    assert.deepEqual(parseStorage('{}'), { racks: [], placements: [], fridges: [], fridgePlacements: [], bonds: [], bondPlacements: [], enPrimeur: [] });
  });

  test('refuses two bottles in one slot, naming the slot', () => {
    const twice = storage([
      { wineId: '100', rack: 'rack-a', column: 1, position: 2 },
      { wineId: '200', rack: 'rack-a', column: 1, position: 2 },
    ]);
    assert.throws(() => parseStorage(json(twice)), /both in Wine rack, column 1, position 2/);
  });

  test('refuses a slot outside the rack', () => {
    const outside = storage([{ wineId: '100', rack: 'rack-a', column: 4, position: 1 }]);
    assert.throws(() => parseStorage(json(outside)), /column should be 1 to 3 in Wine rack/);
  });

  test('refuses a placement in a rack that does not exist', () => {
    const lost = storage([{ wineId: '100', rack: 'rack-z', column: 1, position: 1 }]);
    assert.throws(() => parseStorage(json(lost)), /rack that doesn't exist: "rack-z"/);
  });

  test('names the file when the JSON is broken', () => {
    assert.throws(() => parseStorage('{'), /data\/storage\.json is not valid JSON/);
  });
});

describe('saveRack', () => {
  test('adds a new rack', () => {
    const saved = saveRack(storage(), 'rack-b', { name: 'Garage', columns: 2, rows: 2, columnLabels: [] });
    assert.deepEqual(saved.racks.map((r) => r.id), ['rack-a', 'rack-b']);
  });

  test('renames and relabels an existing rack in place', () => {
    const saved = saveRack(storage(), 'rack-a', { ...rack, name: ' Cellar rack ', columnLabels: ['A', 'B'] });
    assert.equal(saved.racks.length, 1);
    assert.equal(saved.racks[0]!.name, 'Cellar rack');
    assert.deepEqual(saved.racks[0]!.columnLabels, ['A', 'B']);
  });

  test('keeps the flags setting when on, and leaves it out when off', () => {
    const on = saveRack(storage(), 'rack-a', { ...rack, flagLabels: true });
    assert.equal(on.racks[0]!.flagLabels, true);
    const off = saveRack(on, 'rack-a', { ...rack, flagLabels: false });
    assert.equal('flagLabels' in off.racks[0]!, false);
    assert.throws(() => saveRack(storage(), 'rack-a', { ...rack, flagLabels: 'yes' }), /flagLabels/);
  });

  test("won't shrink past a bottle", () => {
    const full = storage([{ wineId: '100', rack: 'rack-a', column: 3, position: 4 }]);
    assert.throws(() => saveRack(full, 'rack-a', { ...rack, rows: 3 }), StorageError);
    assert.throws(
      () => saveRack(full, 'rack-a', { ...rack, columns: 2, columnLabels: ['France 1', ''] }),
      /column 3, position 4/,
    );
  });

  test('refuses a rack with no name, or a silly size', () => {
    assert.throws(() => saveRack(storage(), 'rack-a', { ...rack, name: ' ' }), /needs a name/);
    assert.throws(() => saveRack(storage(), 'rack-a', { ...rack, rows: 0 }), /rows should be/);
    assert.throws(() => saveRack(storage(), 'rack-a', 'nonsense'), StorageError);
  });
});

describe('describing a place', () => {
  test('uses the column label, or its number when it has none', () => {
    assert.equal(columnName(rack, 1), 'France 1');
    assert.equal(columnName(rack, 2), 'Column 2');
    assert.equal(
      describePlacement(rack, { wineId: '1', rack: 'rack-a', column: 3, position: 4 }),
      'Wine rack · Spain · pos 4',
    );
  });
});

describe('locationsByWine', () => {
  test("lists each wine's bottles in column and position order", () => {
    const byWine = locationsByWine(
      storage([
        { wineId: '100', rack: 'rack-a', column: 2, position: 1 },
        { wineId: '100', rack: 'rack-a', column: 1, position: 3 },
        { wineId: '200', rack: 'rack-a', column: 1, position: 1 },
      ]),
    );
    assert.deepEqual(byWine.get('100')!.map((p) => p.text), ['Wine rack · France 1 · pos 3', 'Wine rack · Column 2 · pos 1']);
    assert.equal(byWine.get('200')!.length, 1);
  });

  test('lists fridge bottles by shelf, after the racks', () => {
    const both = { ...withFridge(2), placements: [{ wineId: '100', rack: 'rack-a', column: 1, position: 1 }] };
    assert.deepEqual(locationsByWine(both).get('100')!.map((p) => p.text), [
      'Wine rack · France 1 · pos 1',
      'Left fridge · Shelf 2',
    ]);
  });
});

describe('fridges', () => {
  test('reads shelves, zones and humidity', () => {
    const read = parseStorage(json(withFridge(1, 2, 2)));
    assert.deepEqual(read.fridges[0]!.zones, fridgeInput.zones);
    assert.equal(read.fridges[0]!.humidity, 65);
    assert.equal(read.fridgePlacements.length, 3);
  });

  test('refuses a shelf with more bottles than it holds', () => {
    assert.throws(() => parseStorage(json(withFridge(1, 1, 1))), /Left fridge, Top holds 2, but 3 bottles are on it/);
  });

  test('refuses a shelf in a zone the fridge does not have', () => {
    const input = { ...fridgeInput, shelves: [{ label: '', capacity: 2, zone: 'Middle' }] };
    assert.throws(() => saveFridge(storage(), 'fridge-l', input), /zone that doesn't exist: "Middle"/);
  });

  test('refuses an unlikely temperature or humidity', () => {
    const hot = { ...fridgeInput, zones: [{ name: 'Upper', temperature: 45 }, { name: 'Lower', temperature: 12 }] };
    assert.throws(() => saveFridge(storage(), 'fridge-l', hot), /temperature should be in °C/);
    assert.throws(() => saveFridge(storage(), 'fridge-l', { ...fridgeInput, humidity: 120 }), /humidity/);
  });

  test('allows no zones, and blank temperature and humidity', () => {
    const plain = { name: 'Upstairs', shelves: [{ label: '', capacity: 6, zone: null }], zones: [], humidity: null };
    const saved = saveFridge(storage(), 'fridge-u', plain);
    assert.deepEqual(saved.fridges[0], { id: 'fridge-u', ...plain });
  });

  test("won't remove a shelf with bottles, or cut its capacity below them", () => {
    const loaded = withFridge(2, 2, 2);
    assert.throws(
      () => saveFridge(loaded, 'fridge-l', { ...fridgeInput, shelves: [fridgeInput.shelves[0]] }),
      /still has bottles on shelf 2/,
    );
    const cut = { ...fridgeInput, shelves: [fridgeInput.shelves[0], { label: '', capacity: 2, zone: 'Lower' }] };
    assert.throws(() => saveFridge(loaded, 'fridge-l', cut), /Shelf 2 holds 2, but 3 bottles are on it/);
  });

  test('keeps rack and fridge ids apart', () => {
    assert.throws(() => saveFridge(storage(), 'rack-a', fridgeInput), /"rack-a" is already a rack/);
  });
});

describe('overPlaced', () => {
  test('flags wines with more bottles placed than in stock', () => {
    const placed = storage([
      { wineId: '100', rack: 'rack-a', column: 1, position: 1 },
      { wineId: '100', rack: 'rack-a', column: 1, position: 2 },
      { wineId: '200', rack: 'rack-a', column: 1, position: 3 },
    ]);
    assert.deepEqual(overPlaced(placed, new Map([['100', 1], ['200', 3]])), [
      { wineId: '100', placed: 2, held: 1, drunk: null },
    ]);
  });
});

describe('moveInRack', () => {
  const two = storage([
    { wineId: '100', rack: 'rack-a', column: 1, position: 1 },
    { wineId: '200', rack: 'rack-a', column: 2, position: 3 },
  ]);
  const where = (s: Storage, wineId: string) => {
    const p = s.placements.find((x) => x.wineId === wineId)!;
    return [p.column, p.position];
  };

  test('moves a bottle into an empty slot', () => {
    const moved = moveInRack(two, 'rack-a', { from: { column: 1, position: 1 }, to: { column: 3, position: 4 } });
    assert.deepEqual(where(moved, '100'), [3, 4]);
    assert.deepEqual(where(moved, '200'), [2, 3]);
  });

  test('swaps with the bottle already in the destination', () => {
    const moved = moveInRack(two, 'rack-a', { from: { column: 1, position: 1 }, to: { column: 2, position: 3 } });
    assert.deepEqual(where(moved, '100'), [2, 3]);
    assert.deepEqual(where(moved, '200'), [1, 1]);
    // Still valid: no slot doubled up.
    assert.doesNotThrow(() => parseStorage(JSON.stringify(moved)));
  });

  test('changes nothing when dropped back on its own slot', () => {
    const same = moveInRack(two, 'rack-a', { from: { column: 1, position: 1 }, to: { column: 1, position: 1 } });
    assert.equal(same, two);
  });

  test('refuses to move from an empty slot, or off the rack', () => {
    assert.throws(
      () => moveInRack(two, 'rack-a', { from: { column: 3, position: 1 }, to: { column: 1, position: 2 } }),
      /no bottle to move at Wine rack · Spain · pos 1/,
    );
    assert.throws(
      () => moveInRack(two, 'rack-a', { from: { column: 1, position: 1 }, to: { column: 9, position: 1 } }),
      /slot it's moving to isn't in Wine rack/,
    );
    assert.throws(() => moveInRack(two, 'rack-z', { from: {}, to: {} }), /no rack "rack-z"/);
    assert.throws(() => moveInRack(two, 'rack-a', 'nonsense'), StorageError);
  });
});

describe('bond accounts', () => {
  const withBond = (...wineIds: string[]): Storage => ({
    ...storage(),
    bonds: [{ id: 'bond-lw', name: 'L&W' }],
    bondPlacements: wineIds.map((wineId) => ({ wineId, bond: 'bond-lw' })),
  });

  test('reads accounts and the bottles in them, with no limit on how many', () => {
    const read = parseStorage(json(withBond(...Array.from({ length: 50 }, () => '100'))));
    assert.equal(read.bonds[0]!.name, 'L&W');
    assert.equal(read.bondPlacements.length, 50);
  });

  test('refuses a bottle in an account that does not exist', () => {
    const lost = { ...withBond(), bondPlacements: [{ wineId: '100', bond: 'bond-zz' }] };
    assert.throws(() => parseStorage(json(lost)), /bond account that doesn't exist: "bond-zz"/);
  });

  test('adds and renames an account', () => {
    const added = saveBond(storage(), 'bond-bbr', { name: 'BBR' });
    assert.deepEqual(added.bonds, [{ id: 'bond-bbr', name: 'BBR' }]);
    const renamed = saveBond(added, 'bond-bbr', { name: 'Berry Bros' });
    assert.deepEqual(renamed.bonds, [{ id: 'bond-bbr', name: 'Berry Bros' }]);
    assert.throws(() => saveBond(storage(), 'bond-x', { name: '' }), /needs a name/);
  });

  test("can't reuse a rack's id", () => {
    assert.throws(() => saveBond(storage(), 'rack-a', { name: 'L&W' }), /"rack-a" is already a rack/);
  });

  test('lists bond bottles after the racks and fridges', () => {
    const both = { ...withBond('100'), placements: [{ wineId: '100', rack: 'rack-a', column: 1, position: 1 }] };
    assert.deepEqual(locationsByWine(both).get('100')!.map((p) => p.text), [
      'Wine rack · France 1 · pos 1',
      'L&W · In bond',
    ]);
  });
});

describe('en primeur', () => {
  const lw: Storage = {
    ...storage(),
    bonds: [{ id: 'bond-lw', name: 'L&W' }],
    bondPlacements: [
      { wineId: '100', bond: 'bond-lw' },
      { wineId: '100', bond: 'bond-lw' },
      { wineId: '200', bond: 'bond-lw' },
    ],
  };

  test('marks a wine in an account, with its expected release', () => {
    const marked = setEnPrimeur(lw, 'bond-lw', '100', { expected: ' Spring 2027 ' });
    assert.deepEqual(marked.enPrimeur, [{ bond: 'bond-lw', wineId: '100', expected: 'Spring 2027' }]);
    assert.equal(locationsByWine(marked).get('100')![0]!.text, 'L&W · En primeur');
    assert.equal(locationsByWine(marked).get('200')![0]!.text, 'L&W · In bond');
  });

  test('updates the release in place, and a blank one means not known', () => {
    const marked = setEnPrimeur(setEnPrimeur(lw, 'bond-lw', '200', {}), 'bond-lw', '100', { expected: '2027' });
    const updated = setEnPrimeur(marked, 'bond-lw', '200', { expected: '  ' });
    assert.deepEqual(updated.enPrimeur.map((e) => [e.wineId, e.expected]), [
      ['200', null],
      ['100', '2027'],
    ]);
  });

  test('marking it arrived leaves the bottles in the account', () => {
    const arrived = clearEnPrimeur(setEnPrimeur(lw, 'bond-lw', '100', {}), 'bond-lw', '100');
    assert.deepEqual(arrived.enPrimeur, []);
    assert.equal(arrived.bondPlacements.length, 3);
  });

  test('refuses a wine with no bottles in that account, or an unknown account', () => {
    assert.throws(() => setEnPrimeur(lw, 'bond-lw', '999', {}), /iWine 999, which has no bottles in "bond-lw"/);
    assert.throws(() => setEnPrimeur(lw, 'bond-zz', '100', {}), /no bond account "bond-zz"/);
    assert.throws(() => setEnPrimeur(lw, 'bond-lw', '100', { expected: 'x'.repeat(41) }), /short note/);
  });

  test('the file refuses the same wine marked twice in one account', () => {
    const entry = { bond: 'bond-lw', wineId: '100', expected: null };
    assert.throws(() => parseStorage(json({ ...lw, enPrimeur: [entry, entry] })), /repeats a wine already marked/);
  });
});

describe('in bond, or in the house', () => {
  const mixed: Storage = {
    ...storage([{ wineId: '200', rack: 'rack-a', column: 1, position: 1 }]),
    bonds: [{ id: 'bond-lw', name: 'L&W' }],
    bondPlacements: [
      ...Array.from({ length: 6 }, () => ({ wineId: '100', bond: 'bond-lw' })),
      { wineId: '200', bond: 'bond-lw' },
      { wineId: '300', bond: 'bond-lw' },
    ],
    enPrimeur: [{ bond: 'bond-lw', wineId: '100', expected: null }],
  };
  // 100: all 6 in bond. 200: 1 in bond, 1 in the rack. 300: 1 in bond of 2 held, the other unplaced.
  const held = new Map([['100', 6], ['200', 2], ['300', 2]]);

  test('finds the wines with every bottle in bond', () => {
    assert.deepEqual([...onlyInBond(mixed, held)], ['100']);
  });

  test('counts the bottles in bond, and those en primeur', () => {
    assert.deepEqual(bondTotals(mixed), { bottles: 8, enPrimeur: 6 });
  });
});

describe('moveBottle', () => {
  // Rack A has 100 at France 1 pos 1; the fridge's Top shelf (2 spaces) holds 200; shelf 2 (3) holds 300.
  const start = (): Storage => ({
    ...withFridge(),
    placements: [{ wineId: '100', rack: 'rack-a', column: 1, position: 1 }],
    fridgePlacements: [
      { wineId: '200', fridge: 'fridge-l', shelf: 1 },
      { wineId: '300', fridge: 'fridge-l', shelf: 2 },
    ],
  });
  const rackSlot = (column: number, position: number) => ({ kind: 'rack', rack: 'rack-a', column, position });
  const shelf = (n: number, wineId?: string) => ({ kind: 'fridge', fridge: 'fridge-l', shelf: n, ...(wineId ? { wineId } : {}) });
  const where = (s: Storage) =>
    Object.fromEntries(
      [...locationsByWine(s)].map(([wineId, list]) => [wineId, list.map((l) => l.text).join(', ')]),
    );

  test('moves a rack bottle into a fridge with room', () => {
    const moved = moveBottle(start(), { from: rackSlot(1, 1), to: shelf(1) });
    assert.equal(where(moved)['100'], 'Left fridge · Top');
    assert.equal(moved.placements.length, 0);
  });

  test('moves a fridge bottle into an empty rack slot', () => {
    const moved = moveBottle(start(), { from: shelf(2, '300'), to: rackSlot(2, 4) });
    assert.equal(where(moved)['300'], 'Wine rack · Column 2 · pos 4');
  });

  test('swaps a rack bottle with one picked out on a shelf', () => {
    const moved = moveBottle(start(), { from: rackSlot(1, 1), to: shelf(1, '200') });
    assert.equal(where(moved)['100'], 'Left fridge · Top');
    assert.equal(where(moved)['200'], 'Wine rack · France 1 · pos 1');
  });

  test('swaps a fridge bottle into a filled rack slot', () => {
    const moved = moveBottle(start(), { from: shelf(2, '300'), to: rackSlot(1, 1) });
    assert.equal(where(moved)['300'], 'Wine rack · France 1 · pos 1');
    assert.equal(where(moved)['100'], 'Left fridge · Shelf 2');
  });

  test('moves between shelves of a fridge', () => {
    const moved = moveBottle(start(), { from: shelf(1, '200'), to: shelf(2) });
    assert.equal(where(moved)['200'], 'Left fridge · Shelf 2');
  });

  test('refuses a full shelf, suggesting a swap', () => {
    const full = moveBottle(start(), { from: rackSlot(1, 1), to: shelf(1) }); // Top now holds 2 of 2
    const again = { ...full, placements: [{ wineId: '400', rack: 'rack-a', column: 3, position: 1 }] };
    assert.throws(() => moveBottle(again, { from: rackSlot(3, 1), to: shelf(1) }), /Left fridge · Top is full\. Drop the bottle onto one/);
  });

  test('changes nothing when dropped on its own shelf', () => {
    const s = start();
    assert.equal(moveBottle(s, { from: shelf(1, '200'), to: shelf(1) }), s);
  });

  test('refuses bond, an empty start, or a bottle no longer on the shelf', () => {
    assert.throws(() => moveBottle(start(), { from: rackSlot(1, 1), to: { kind: 'bond', bond: 'x' } }), /only move to a rack or a fridge/);
    assert.throws(() => moveBottle(start(), { from: rackSlot(2, 2), to: shelf(1) }), /no bottle to move/);
    assert.throws(() => moveBottle(start(), { from: rackSlot(1, 1), to: shelf(1, '999') }), /isn't on Left fridge · Top any more/);
  });
});

describe('drunk bottles', () => {
  test('a wine gone from stock carries what the Consumed table says', () => {
    const placed = storage([{ wineId: '6092', rack: 'rack-a', column: 3, position: 2 }]);
    const drunk = new Map([['6092', { count: 1, lastDate: '2026-12-08', name: 'Duckhorn Cabernet 1997', style: 'Red' }]]);
    assert.deepEqual(overPlaced(placed, new Map(), drunk), [
      { wineId: '6092', placed: 1, held: 0, drunk: { count: 1, lastDate: '2026-12-08', name: 'Duckhorn Cabernet 1997', style: 'Red' } },
    ]);
  });

  test('takes bottles out of a rack slot, a fridge shelf and a bond account at once', () => {
    const full: Storage = {
      ...storage([{ wineId: '100', rack: 'rack-a', column: 1, position: 1 }]),
      fridges: [{ id: 'fridge-l', ...fridgeInput }],
      fridgePlacements: [
        { wineId: '200', fridge: 'fridge-l', shelf: 1 },
        { wineId: '200', fridge: 'fridge-l', shelf: 1 },
      ],
      bonds: [{ id: 'bond-lw', name: 'L&W' }],
      bondPlacements: [{ wineId: '300', bond: 'bond-lw' }],
      enPrimeur: [{ bond: 'bond-lw', wineId: '300', expected: null }],
    };
    const emptied = removeBottles(full, {
      places: [
        { kind: 'rack', rack: 'rack-a', column: 1, position: 1 },
        { kind: 'fridge', fridge: 'fridge-l', shelf: 1, wineId: '200' },
        { kind: 'bond', bond: 'bond-lw', wineId: '300' },
      ],
    });
    assert.equal(emptied.placements.length, 0);
    assert.equal(emptied.fridgePlacements.length, 1, 'only one of the two bottles on the shelf');
    assert.equal(emptied.bondPlacements.length, 0);
    assert.deepEqual(emptied.enPrimeur, [], "the account's last bottle takes its en primeur mark with it");
    assert.doesNotThrow(() => parseStorage(json(emptied)));
  });

  test('refuses an empty slot, or nothing to remove', () => {
    assert.throws(
      () => removeBottles(storage(), { places: [{ kind: 'rack', rack: 'rack-a', column: 1, position: 1 }] }),
      /already empty/,
    );
    assert.throws(() => removeBottles(storage(), { places: [] }), /places/);
  });
});

describe('standingProblems and placesOfWine', () => {
  const twoPlaced = storage([
    { wineId: '100', rack: 'rack-a', column: 1, position: 1 },
    { wineId: '100', rack: 'rack-a', column: 1, position: 2 },
  ]);
  const problem = { wineId: '100', placed: 2, held: 1, drunk: null };

  test('a problem stands until enough bottles are taken out', () => {
    assert.deepEqual(standingProblems([problem], twoPlaced), [problem]);
    const one = removeBottles(twoPlaced, { places: [{ kind: 'rack', rack: 'rack-a', column: 1, position: 2 }] });
    assert.deepEqual(standingProblems([problem], one), []);
  });

  test("lists every place a wine's bottles are", () => {
    assert.deepEqual(placesOfWine(twoPlaced, '100'), [
      { kind: 'rack', rack: 'rack-a', column: 1, position: 1 },
      { kind: 'rack', rack: 'rack-a', column: 1, position: 2 },
    ]);
  });
});

describe('addToBond', () => {
  const withBond: Storage = {
    ...storage(),
    bonds: [{ id: 'bond-lw', name: 'L&W' }],
    bondPlacements: Array.from({ length: 6 }, () => ({ wineId: '100', bond: 'bond-lw', case: 'case-2' })),
  };

  test('puts a case in, with a new case id, marked en primeur with its date', () => {
    const added = addToBond(withBond, 'bond-lw', { wineId: '300', count: 6, asCase: true, enPrimeur: true, expected: 'Spring 2028' });
    const mine = added.bondPlacements.filter((p) => p.wineId === '300');
    assert.equal(mine.length, 6);
    assert.ok(mine.every((p) => p.case === 'case-3'), 'one past the highest case in use');
    assert.deepEqual(added.enPrimeur, [{ bond: 'bond-lw', wineId: '300', expected: 'Spring 2028' }]);
  });

  test('puts loose bottles in, not en primeur', () => {
    const added = addToBond(withBond, 'bond-lw', { wineId: '300', count: 2, asCase: false, enPrimeur: false });
    assert.deepEqual(added.bondPlacements.slice(-2), [
      { wineId: '300', bond: 'bond-lw' },
      { wineId: '300', bond: 'bond-lw' },
    ]);
    assert.deepEqual(added.enPrimeur, []);
  });

  test('keeps an en primeur date already set when none is given', () => {
    const dated = { ...withBond, enPrimeur: [{ bond: 'bond-lw', wineId: '100', expected: 'Autumn 2027' }] };
    const added = addToBond(dated, 'bond-lw', { wineId: '100', count: 1, enPrimeur: true, expected: null });
    assert.deepEqual(added.enPrimeur, [{ bond: 'bond-lw', wineId: '100', expected: 'Autumn 2027' }]);
  });

  test('refuses a case that is not a case size, or a bond that does not exist', () => {
    assert.throws(() => addToBond(withBond, 'bond-lw', { wineId: '300', count: 5, asCase: true }), /A case holds/);
    assert.throws(() => addToBond(withBond, 'bond-x', { wineId: '300', count: 1 }), /no bond account/);
    assert.throws(() => addToBond(withBond, 'bond-lw', { wineId: '300', count: 0 }), /1 to/);
  });
});

describe('unassigned bottles', () => {
  const placedOne = storage([{ wineId: '100', rack: 'rack-a', column: 1, position: 1 }]);

  test('counts bottles in stock or on order that have no place', () => {
    const wines = [
      { id: '100', inStock: 3, pending: 0 }, // 1 placed, 2 waiting
      { id: '200', inStock: 1, pending: 0 }, // none placed
      { id: '300', inStock: 0, pending: 6 }, // en primeur, not yet in bond
    ];
    assert.deepEqual(unassignedBottles(placedOne, wines), [
      { wineId: '100', count: 2, onOrder: 0 },
      { wineId: '200', count: 1, onOrder: 0 },
      { wineId: '300', count: 6, onOrder: 6 },
    ]);
  });

  test('placements in bond use up bottles on order first', () => {
    // 6 en primeur in bond, plus 1 arrived and in stock with no place.
    const inBond: Storage = {
      ...storage(),
      bonds: [{ id: 'bond-lw', name: 'L&W' }],
      bondPlacements: Array.from({ length: 6 }, () => ({ wineId: '100', bond: 'bond-lw' })),
    };
    assert.deepEqual(unassignedBottles(inBond, [{ id: '100', inStock: 1, pending: 6 }]), [
      { wineId: '100', count: 1, onOrder: 0 },
    ]);
  });

  test('an unassigned bottle takes an empty slot, or swaps out the bottle in a filled one', () => {
    const placed = moveBottle(placedOne, { from: { kind: 'unassigned', wineId: '200' }, to: { kind: 'rack', rack: 'rack-a', column: 2, position: 1 } });
    assert.equal(placed.placements.length, 2);
    const swapped = moveBottle(placedOne, { from: { kind: 'unassigned', wineId: '200' }, to: { kind: 'rack', rack: 'rack-a', column: 1, position: 1 } });
    assert.deepEqual(swapped.placements.map((p) => p.wineId), ['200'], '100 is the one unassigned now');
  });

  test('an unassigned bottle needs room on a fridge shelf', () => {
    const full: Storage = {
      ...withFridge(1, 1), // Top shelf holds 2, and has 2
    };
    assert.throws(
      () => moveBottle(full, { from: { kind: 'unassigned', wineId: '999' }, to: { kind: 'fridge', fridge: 'fridge-l', shelf: 1 } }),
      /is full/,
    );
    const swapped = moveBottle(full, {
      from: { kind: 'unassigned', wineId: '999' },
      to: { kind: 'fridge', fridge: 'fridge-l', shelf: 1, wineId: '100' },
    });
    assert.deepEqual(swapped.fridgePlacements.map((p) => p.wineId).sort(), ['101', '999']);
  });
});

describe('cases in bond', () => {
  const lw = (placements: Storage['bondPlacements']): Storage => ({
    ...storage(),
    bonds: [{ id: 'bond-lw', name: 'L&W' }],
    bondPlacements: placements,
  });
  const inCase = (wineId: string, caseId: string, n = 6) =>
    Array.from({ length: n }, () => ({ wineId, bond: 'bond-lw', case: caseId }));

  test('reads cases, and refuses one that mixes wines', () => {
    assert.equal(parseStorage(json(lw(inCase('100', 'c1')))).bondPlacements[0]!.case, 'c1');
    const mixed = lw([...inCase('100', 'c1', 3), ...inCase('200', 'c1', 3)]);
    assert.throws(() => parseStorage(json(mixed)), /case "c1" holds more than one wine/);
  });

  test('splitting a case leaves its bottles in the account, out of the case', () => {
    const split = splitCase(lw(inCase('100', 'c1')), 'bond-lw', 'c1');
    assert.equal(split.bondPlacements.length, 6);
    assert.ok(split.bondPlacements.every((p) => p.case === undefined));
    assert.throws(() => splitCase(split, 'bond-lw', 'c1'), /already been split/);
  });

  test('taking a bottle out uses an odd one first, and breaks a case only when it must', () => {
    const mixed = lw([...inCase('100', 'c1'), { wineId: '100', bond: 'bond-lw' }]);
    const one = removeBottles(mixed, { places: [{ kind: 'bond', bond: 'bond-lw', wineId: '100' }] });
    assert.equal(one.bondPlacements.filter((p) => p.case === 'c1').length, 6, 'the case is untouched');

    const two = removeBottles(one, { places: [{ kind: 'bond', bond: 'bond-lw', wineId: '100' }] });
    assert.equal(two.bondPlacements.length, 5);
    assert.ok(two.bondPlacements.every((p) => p.case === undefined), 'the rest are odd bottles now');
  });
});

describe('case sizes', () => {
  const lw = (count: number): Storage => ({
    ...storage(),
    bonds: [{ id: 'bond-lw', name: 'L&W' }],
    bondPlacements: Array.from({ length: count }, () => ({ wineId: '100', bond: 'bond-lw', case: 'c1' })),
  });

  test('takes cases of 3, 6 and 12', () => {
    assert.deepEqual(CASE_SIZES, [3, 6, 12]);
    for (const n of CASE_SIZES) assert.equal(parseStorage(json(lw(n))).bondPlacements.length, n);
  });

  test('refuses any other size, saying what a case holds', () => {
    assert.throws(() => parseStorage(json(lw(5))), /case "c1" has 5 bottles; a case holds 3, 6 or 12/);
  });

  test('splits a case of 12 into 12 bottles', () => {
    const split = splitCase(lw(12), 'bond-lw', 'c1');
    assert.equal(split.bondPlacements.filter((p) => p.case === undefined).length, 12);
  });
});
