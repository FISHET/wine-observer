import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { OTHER, OTHER_COLOUR, pieSlices, slicePath, STYLE_COLOURS } from '../src/stylePie.ts';

describe('pieSlices', () => {
  test('gives each main style its own fixed colour and its share', () => {
    const slices = pieSlices([
      { name: 'White', bottles: 3 },
      { name: 'Red', bottles: 1 },
    ]);
    assert.deepEqual(
      slices.map((s) => [s.name, s.share, s.colour]),
      [
        ['White', 0.75, STYLE_COLOURS['White']],
        ['Red', 0.25, STYLE_COLOURS['Red']],
      ],
    );
  });

  test('folds the minor styles into one Other, last, saying what it holds', () => {
    const slices = pieSlices([
      { name: 'Red', bottles: 6 },
      { name: 'Fortified', bottles: 3 },
      { name: 'Dessert', bottles: 1 },
    ]);
    assert.deepEqual(slices.at(-1), {
      name: OTHER,
      bottles: 4,
      share: 0.4,
      colour: OTHER_COLOUR,
      includes: 'Fortified 3, Dessert 1',
    });
    assert.equal(slices.length, 2);
  });

  test('has no slices when there are no bottles', () => {
    assert.deepEqual(pieSlices([]), []);
  });
});

describe('slicePath', () => {
  test('draws a quarter from 12 to 3 o’clock', () => {
    assert.equal(slicePath(0, 0.25, 10), 'M 10 10 L 10.00 0.00 A 10 10 0 0 1 20.00 10.00 Z');
  });

  test('uses the large arc past half the turn', () => {
    assert.match(slicePath(0, 0.75, 10), / A 10 10 0 1 1 /);
  });
});
