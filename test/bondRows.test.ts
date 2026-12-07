import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { bondRows } from '../src/bondRows.ts';

const bottles = (...counts: [string, number][]) =>
  counts.flatMap(([wineId, n]) => Array.from({ length: n }, () => ({ wineId, bond: 'lw' })));

const names: Record<string, string> = { a: 'Aalto', b: 'Beaucastel', c: 'Clos des Papes', d: 'Dominus' };
const byName = (wineId: string) => names[wineId] ?? wineId;

describe('bondRows', () => {
  test('gives each full case its own row, cases first', () => {
    const rows = bondRows(bottles(['a', 1], ['c', 6], ['b', 6]), byName);
    assert.deepEqual(rows, [
      { kind: 'case', wineId: 'b' },
      { kind: 'case', wineId: 'c' },
      { kind: 'loose', wineIds: ['a'] },
    ]);
  });

  test('splits a wine into its cases and its odd bottles', () => {
    const rows = bondRows(bottles(['b', 14]), byName);
    assert.deepEqual(rows, [
      { kind: 'case', wineId: 'b' },
      { kind: 'case', wineId: 'b' },
      { kind: 'loose', wineIds: ['b', 'b'] },
    ]);
  });

  test('packs odd bottles of different wines six to a row', () => {
    const rows = bondRows(bottles(['a', 4], ['d', 3], ['c', 2]), byName);
    assert.deepEqual(rows, [
      { kind: 'loose', wineIds: ['a', 'a', 'a', 'a', 'c', 'c'] },
      { kind: 'loose', wineIds: ['d', 'd', 'd'] },
    ]);
  });

  test('has no rows for an empty account', () => {
    assert.deepEqual(bondRows([], byName), []);
  });
});
