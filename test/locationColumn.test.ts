import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { locationColumn } from '../src/locationColumn.ts';
import type { Storage } from '../src/storage.ts';
import { EMPTY, sortRows } from '../src/table.ts';
import type { Wine } from '../src/wine.ts';

const storage: Storage = {
  racks: [{ id: 'rack-a', name: 'Wine rack', columns: 10, rows: 15, columnLabels: ['Australia', 'France 1'] }],
  placements: [
    { wineId: '200', rack: 'rack-a', column: 2, position: 5 },
    { wineId: '200', rack: 'rack-a', column: 2, position: 4 },
    { wineId: '300', rack: 'rack-a', column: 1, position: 9 },
  ],
  fridges: [
    {
      id: 'fridge-l',
      name: 'Left fridge',
      shelves: [{ label: 'Top', capacity: 7, zone: null }, { label: '', capacity: 9, zone: null }],
      zones: [],
      humidity: null,
    },
  ],
  fridgePlacements: [
    { wineId: '400', fridge: 'fridge-l', shelf: 2 },
    { wineId: '300', fridge: 'fridge-l', shelf: 1 },
  ],
  bonds: [],
  bondPlacements: [],
  enPrimeur: [],
};

const wine = (id: string) => ({ id }) as Wine;
const column = locationColumn(storage);

describe('locationColumn', () => {
  test('shows the first slot, and how many more bottles there are', () => {
    assert.equal(column.render(wine('200')), 'Wine rack · France 1 · pos 4 +1');
    assert.equal(column.title!(wine('200')), 'Wine rack · France 1 · pos 4\nWine rack · France 1 · pos 5');
  });

  test('names a fridge shelf, by its label or its number', () => {
    assert.equal(column.render(wine('400')), 'Left fridge · Shelf 2');
    assert.equal(column.render(wine('300')), 'Wine rack · Australia · pos 9 +1');
    assert.equal(column.title!(wine('300')), 'Wine rack · Australia · pos 9\nLeft fridge · Top');
  });

  test('shows a dash for a wine with no slot', () => {
    assert.equal(column.render(wine('999')), EMPTY);
  });

  test('sorts by column then position, unplaced wines last', () => {
    const sorted = sortRows([wine('999'), wine('400'), wine('200'), wine('300')], column, 'asc');
    // Racks before fridges.
    assert.deepEqual(sorted.map((w) => w.id), ['300', '200', '400', '999']);
  });
});
