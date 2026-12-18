import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { COUNTRY_NAMES, labelFlag } from '../src/countries.ts';

describe('labelFlag', () => {
  test('reads a country and the number after it', () => {
    assert.deepEqual(labelFlag('France 2'), { country: 'France', code: 'fr', rest: '2' });
  });

  test('takes a country on its own, in any case', () => {
    assert.deepEqual(labelFlag('australia'), { country: 'australia', code: 'au', rest: '' });
    assert.deepEqual(labelFlag('UK'), { country: 'UK', code: 'gb', rest: '' });
    assert.deepEqual(labelFlag('USA'), { country: 'USA', code: 'us', rest: '' });
  });

  test('matches the longest name, and whole words only', () => {
    assert.equal(labelFlag('South Africa 1')?.code, 'za');
    assert.equal(labelFlag('Ukraine')?.code, 'ua');
    assert.equal(labelFlag('Spanish whites'), null);
  });

  test('leaves a label that is not a country as it is', () => {
    assert.equal(labelFlag('Other'), null);
    assert.equal(labelFlag(''), null);
  });

  test('takes a separator before the rest', () => {
    assert.equal(labelFlag('Italy - reds')?.rest, 'reds');
  });
});

test('country suggestions read as names, with UK and USA in capitals', () => {
  assert.ok(COUNTRY_NAMES.includes('New Zealand'));
  assert.ok(COUNTRY_NAMES.includes('UK'));
  assert.ok(COUNTRY_NAMES.includes('USA'));
  assert.ok(!COUNTRY_NAMES.includes('Uk'));
});
