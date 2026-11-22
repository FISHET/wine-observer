import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { ratings, type Rateable } from '../src/ratings.ts';

let nextWine = 0;

/** A scored tasting of a new wine, unless `wineKey` is given. */
const tasting = (score: number | null, overrides: Partial<Rateable> = {}): Rateable => ({
  wineKey: `wine-${nextWine++}`,
  style: 'Red',
  country: 'France',
  regionGroup: 'Southern Rhône',
  grape: 'Red Rhone Blend',
  score: score === null ? null : { value: score },
  ...overrides,
});

const many = (count: number, score: number, overrides: Partial<Rateable> = {}) =>
  Array.from({ length: count }, () => tasting(score, overrides));

describe('ratings', () => {
  test('counts scored wines and tastings, and leaves the unscored out', () => {
    const r = ratings([
      tasting(90, { wineKey: 'a' }),
      tasting(94, { wineKey: 'a' }),
      tasting(88, { wineKey: 'b' }),
      tasting(null, { wineKey: 'c' }),
    ]);
    assert.equal(r.wines, 2);
    assert.equal(r.tastings, 3);
    // Wine a averages 92, wine b 88: each wine counts once.
    assert.equal(r.average, 90);
  });

  test('has no average when nothing is scored', () => {
    const r = ratings([tasting(null)]);
    assert.equal(r.wines, 0);
    assert.equal(r.average, null);
    assert.deepEqual(r.styles, []);
  });

  test('ranks a group only once it has enough wines', () => {
    const r = ratings(
      [...many(3, 100, { regionGroup: 'Burgundy' }), ...many(5, 91, { regionGroup: 'Southern Rhône' })],
      { minWines: 5 },
    );
    assert.deepEqual(r.regions, [{ name: 'Southern Rhône', country: 'France', average: 91, wines: 5 }]);
    assert.equal(r.minWines, 5);
  });

  test('needs the default settings threshold when none is given', () => {
    const r = ratings([...many(9, 92, { grape: 'Syrah' }), ...many(10, 90, { grape: 'Grenache' })]);
    assert.equal(r.minWines, 10);
    assert.deepEqual(r.grapes.map((g) => g.name), ['Grenache']);
  });

  test('counts wines towards the threshold, not tastings', () => {
    const fiveTastingsOneWine = many(5, 95, { wineKey: 'same', grape: 'Pinot Noir' });
    assert.deepEqual(ratings(fiveTastingsOneWine, { minWines: 5 }).grapes, []);
  });

  test('ranks by average, highest first, keeping the top three', () => {
    const r = ratings(
      [
        ...many(2, 85, { grape: 'Merlot' }),
        ...many(2, 93, { grape: 'Syrah' }),
        ...many(2, 89, { grape: 'Grenache' }),
        ...many(2, 91, { grape: 'Nebbiolo' }),
      ],
      { minWines: 2 },
    );
    assert.deepEqual(r.grapes.map((g) => g.name), ['Syrah', 'Nebbiolo', 'Grenache']);
  });

  test('breaks a tie on average by the group with more wines', () => {
    const r = ratings([...many(2, 90, { grape: 'Gamay' }), ...many(3, 90, { grape: 'Syrah' })], { minWines: 2 });
    assert.deepEqual(r.grapes.map((g) => g.name), ['Syrah', 'Gamay']);
  });

  test("folds both apps' sparkling styles together", () => {
    const r = ratings(
      [...many(1, 90, { style: 'Sparkling' }), ...many(1, 92, { style: 'White - Sparkling' })],
      { minWines: 2 },
    );
    assert.deepEqual(r.styles, [{ name: 'Sparkling', average: 91, wines: 2 }]);
  });

  test('keeps same-named regions in different countries apart', () => {
    const r = ratings(
      [...many(1, 90, { regionGroup: 'Georgia', country: 'USA' }), ...many(1, 92, { regionGroup: 'Georgia', country: 'Georgia' })],
      { minWines: 2 },
    );
    assert.deepEqual(r.regions, []);
  });
});
