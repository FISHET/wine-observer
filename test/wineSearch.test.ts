import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { matchesSearch, searchWords, type Searchable } from '../src/wineSearch.ts';

const wine = (over: Partial<Searchable> = {}): Searchable => ({
  producer: 'Domaine du Vieux Télégraphe',
  wine: 'Domaine du Vieux Télégraphe Châteauneuf-du-Pape La Crau',
  name: 'Châteauneuf-du-Pape La Crau',
  vintage: 2020,
  isNonVintage: false,
  style: 'Red',
  country: 'France',
  region: 'Rhône',
  regionGroup: 'Southern Rhône',
  subRegion: 'Southern Rhône',
  appellation: 'Châteauneuf-du-Pape',
  size: '750ml',
  ...over,
});

const finds = (query: string, w: Searchable = wine()) => matchesSearch(w, searchWords(query));

describe('matchesSearch', () => {
  test('an empty search matches everything', () => {
    assert.ok(finds(''));
    assert.ok(finds('   '));
  });

  test('finds each field, ignoring case and accents', () => {
    for (const query of ['vieux telegraphe', 'CHATEAUNEUF', '2020', 'red', 'france', 'southern rhone', '750ml']) {
      assert.ok(finds(query), query);
    }
  });

  test('every word must match, in any field and any order', () => {
    assert.ok(finds('rhone 2020 red'));
    assert.ok(!finds('rhone 2019'));
  });

  test('hyphens count as spaces, so "chateauneuf du pape" works either way', () => {
    assert.ok(finds('chateauneuf du pape'));
    assert.ok(finds('chateauneuf-du-pape'));
  });

  test('finds sizes by name, and NV wines by NV', () => {
    assert.ok(finds('magnum', wine({ size: '1.5L' })));
    assert.ok(!finds('magnum'));
    assert.ok(finds('nv', wine({ vintage: null, isNonVintage: true })));
  });
});
