import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { bottleHeight, bottlePath } from '../src/bottle.ts';

describe('bottleHeight', () => {
  test('runs from the shortest bottle at 50 to the full height at 100', () => {
    assert.equal(bottleHeight(100, 120), 120);
    assert.equal(bottleHeight(50, 120), bottleHeight(40, 120));
    assert.ok(bottleHeight(50, 120) > 0);
  });

  test('grows in step with the score', () => {
    const a = bottleHeight(85, 120);
    const b = bottleHeight(90, 120);
    const c = bottleHeight(95, 120);
    assert.ok(b > a);
    assert.ok(Math.abs(c - b - (b - a)) < 1e-9);
  });
});

describe('bottlePath', () => {
  test('stands on the baseline and reaches up by its height', () => {
    const path = bottlePath(80, 100);
    assert.match(path, /^M \S+ 20 /);
    assert.match(path, / 100 H 3 /);
  });
});
