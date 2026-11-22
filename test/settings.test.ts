import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { describe } from 'node:test';

import { DataFileError } from '../src/dataFile.ts';
import { DEFAULT_SETTINGS, parseSettings } from '../src/settings.ts';

describe('parseSettings', () => {
  test('reads the options it knows', () => {
    assert.deepEqual(parseSettings('{ "ratings": { "minWines": 8 } }'), { ratings: { minWines: 8 } });
  });

  test('fills in the defaults for anything left out', () => {
    assert.deepEqual(parseSettings('{}'), DEFAULT_SETTINGS);
    assert.deepEqual(parseSettings('{ "ratings": {} }'), DEFAULT_SETTINGS);
  });

  test('rejects an option it does not know, so a typo is not ignored', () => {
    assert.throws(() => parseSettings('{ "ratings": { "minWine": 8 } }'), /no setting "minWine" in ratings/);
    assert.throws(() => parseSettings('{ "rating": {} }'), DataFileError);
  });

  test('rejects a threshold that is not a whole number of at least 1', () => {
    for (const bad of ['0', '2.5', '"10"', 'null']) {
      assert.throws(() => parseSettings(`{ "ratings": { "minWines": ${bad} } }`), /ratings\.minWines should be a whole number/);
    }
  });

  test('names the file when the JSON is broken', () => {
    assert.throws(() => parseSettings('{ ratings: '), /data\/settings\.json is not valid JSON/);
    assert.throws(() => parseSettings('[]'), /should be an object/);
  });

  test('the committed file parses', () => {
    const json = readFileSync(new URL('../data/settings.json', import.meta.url), 'utf8');
    assert.doesNotThrow(() => parseSettings(json));
  });
});
