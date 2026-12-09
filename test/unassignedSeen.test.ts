import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { newUnassigned, seenAll, trimSeen } from '../src/unassignedSeen.ts';

const now = [
  { wineId: 'silverhand', count: 10 },
  { wineId: 'magnum', count: 1 },
];

describe('new unassigned bottles', () => {
  test('everything is new the first time', () => {
    assert.deepEqual(newUnassigned(now, {}), now);
  });

  test('nothing is new once seen', () => {
    assert.deepEqual(newUnassigned(now, seenAll(now)), []);
  });

  test('only the extra bottles of a wine are new', () => {
    assert.deepEqual(newUnassigned(now, { silverhand: 8, magnum: 1 }), [{ wineId: 'silverhand', count: 2 }]);
  });

  test('placing bottles lowers what was seen, so their return counts as new', () => {
    const afterPlacing = [{ wineId: 'silverhand', count: 7 }];
    const seen = trimSeen(afterPlacing, seenAll(now));
    assert.deepEqual(seen, { silverhand: 7 }, 'the magnum, placed, is dropped');
    assert.deepEqual(newUnassigned(now, seen), [
      { wineId: 'silverhand', count: 3 },
      { wineId: 'magnum', count: 1 },
    ]);
  });
});
