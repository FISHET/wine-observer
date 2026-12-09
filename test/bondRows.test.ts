import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { bondLayout, markCases, packCases, type BondCase } from '../src/bondRows.ts';
import type { BondPlacement } from '../src/storage.ts';

const bottles = (wineId: string, n: number, caseId?: string): BondPlacement[] =>
  Array.from({ length: n }, () => ({ wineId, bond: 'lw', ...(caseId ? { case: caseId } : {}) }));

const names: Record<string, string> = { a: 'Aalto', b: 'Beaucastel', c: 'Clos des Papes', d: 'Dominus' };
const byName = (wineId: string) => names[wineId] ?? wineId;

describe('bondLayout', () => {
  test('draws each stored case once, cases first and in name order', () => {
    const layout = bondLayout([...bottles('a', 1), ...bottles('c', 6, 'c1'), ...bottles('b', 6, 'b1')], byName);
    assert.deepEqual(layout.cases, [
      { caseId: 'b1', wineId: 'b', count: 6 },
      { caseId: 'c1', wineId: 'c', count: 6 },
    ]);
    assert.deepEqual(layout.loose, ['a']);
  });

  test('six odd bottles of a wine stay odd bottles: only stored cases are cases', () => {
    const layout = bondLayout(bottles('b', 6), byName);
    assert.deepEqual(layout.cases, []);
    assert.deepEqual(layout.loose, ['b', 'b', 'b', 'b', 'b', 'b']);
  });

  test('lists odd bottles of different wines in name order', () => {
    const layout = bondLayout([...bottles('d', 3), ...bottles('a', 4), ...bottles('c', 2)], byName);
    assert.deepEqual(layout.loose, ['a', 'a', 'a', 'a', 'c', 'c', 'd', 'd', 'd']);
  });

  test('has nothing for an empty account', () => {
    assert.deepEqual(bondLayout([], byName), { cases: [], loose: [] });
  });
});

describe('markCases', () => {
  test('makes every six odd bottles of a wine in an account into a case', () => {
    let n = 0;
    const marked = markCases([...bottles('b', 14), ...bottles('a', 1)], () => `case-${++n}`);
    const ids = marked.map((p) => p.case ?? '-');
    assert.deepEqual(ids, [...Array(6).fill('case-1'), ...Array(6).fill('case-2'), '-', '-', '-']);
  });

  test('leaves bottles already in a case alone', () => {
    const marked = markCases(bottles('b', 6, 'kept'), () => 'new');
    assert.ok(marked.every((p) => p.case === 'kept'));
  });
});

describe('packCases', () => {
  const c = (caseId: string, count: number): BondCase => ({ caseId, wineId: caseId, count });
  const ids = (columns: BondCase[][]) => columns.map((col) => col.map((x) => x.caseId).join('/'));

  test('stacks two 6s beside a 12, rather than 6, 12, 6', () => {
    assert.deepEqual(ids(packCases([c('a6', 6), c('b12', 12), c('c6', 6)])), ['a6/c6', 'b12']);
  });

  test('keeps a case to a column when they are all one size', () => {
    assert.deepEqual(ids(packCases([c('a', 6), c('b', 6), c('c', 6)])), ['a', 'b', 'c']);
  });

  test('fills a 12-deep column with 3s and 6s', () => {
    assert.deepEqual(ids(packCases([c('a3', 3), c('b3', 3), c('c6', 6), c('d12', 12)])), ['a3/b3/c6', 'd12']);
  });

  test('stacks 3s beside a 6, filling an earlier column first', () => {
    assert.deepEqual(ids(packCases([c('a3', 3), c('b6', 6), c('c3', 3)])), ['a3/c3', 'b6']);
  });

  test('has no columns for no cases', () => {
    assert.deepEqual(packCases([]), []);
  });
});

describe('packCases always takes the smallest footprint', () => {
  test('every mix and order of up to six cases of 3, 6 and 12 packs into the fewest columns possible', () => {
    // The fewest: all the bottles, in columns as deep as the biggest case, rounded up.
    const fewest = (sizes: number[]) => Math.ceil(sizes.reduce((a, b) => a + b, 0) / Math.max(...sizes));
    let checked = 0;
    const walk = (sizes: number[]) => {
      if (sizes.length > 0) {
        const cases = sizes.map((count, i) => ({ caseId: String(i), wineId: String(i), count }));
        const columns = packCases(cases);
        assert.equal(columns.length, fewest(sizes), `sizes ${sizes.join(', ')}`);
        // Nothing overfills a column, and every case is placed once.
        const depth = Math.max(...sizes);
        for (const column of columns) assert.ok(column.reduce((n, c) => n + c.count, 0) <= depth);
        assert.equal(columns.flat().length, sizes.length);
        checked++;
      }
      if (sizes.length < 6) for (const size of [3, 6, 12]) walk([...sizes, size]);
    };
    walk([]);
    assert.equal(checked, 1092); // 3 + 9 + 27 + 81 + 243 + 729
  });
});
