import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { drinkingWindow, popupLines, sizeTag, whereLines } from '../src/winePopup.ts';
import type { Wine } from '../src/wine.ts';

const ridge = {
  producer: 'Ridge',
  name: 'Lytton Springs',
  vintage: 2023,
  isNonVintage: false,
  grape: 'Zinfandel',
  size: '750ml',
  drinkFrom: 2026,
  drinkTo: 2035,
  value: 45,
} as Wine;

describe('popupLines', () => {
  test('gives producer, wine with vintage, grape, window and value', () => {
    assert.deepEqual(popupLines(ridge), {
      producer: 'Ridge',
      wine: 'Lytton Springs (2023)',
      size: null,
      grape: 'Zinfandel',
      drink: 'Drink 2026 – 2035',
      value: 'Value: £45',
    });
  });

  test('shows NV in the brackets, and says when there is no valuation or grape', () => {
    const nv = popupLines({ ...ridge, vintage: null, isNonVintage: true, value: null, grape: null });
    assert.equal(nv.wine, 'Lytton Springs (NV)');
    assert.equal(nv.value, 'Value: not valued');
    assert.equal(nv.grape, 'Grape not known');
  });
});

describe('drinkingWindow', () => {
  const window = (drinkFrom: number | null, drinkTo: number | null, isNonVintage = false) =>
    drinkingWindow({ drinkFrom, drinkTo, isNonVintage });

  test('reads naturally with one end missing, or a single year', () => {
    assert.equal(window(2026, null), 'Drink from 2026');
    assert.equal(window(null, 2030), 'Drink until 2030');
    assert.equal(window(2027, 2027), 'Drink 2027');
  });

  test('keeps the NV rule: no window, rather than an unknown one', () => {
    assert.equal(window(null, null, true), 'No drinking window (NV)');
    assert.equal(window(null, null), 'Drinking window not known');
  });
});

describe('sizeTag', () => {
  test('names any size but the standard 75cl', () => {
    assert.equal(sizeTag('1.5L'), '1.5L');
    assert.equal(sizeTag('500ml'), '500ml');
    assert.equal(sizeTag('750ml'), null);
    assert.equal(sizeTag(' 750ML '), null);
    assert.equal(sizeTag(''), null);
    assert.equal(sizeTag(undefined), null);
  });

  test('shows in the pop-up lines', () => {
    assert.equal(popupLines({ ...ridge, size: '1.5L' }).size, '1.5L');
  });
});

describe('a case in the pop-up', () => {
  test("gives the case's value, with the bottle's in brackets", () => {
    assert.equal(popupLines({ ...ridge, value: 75 }, 6).value, 'Value: £450 (£75 a bottle)');
  });

  test('still says when there is no valuation', () => {
    assert.equal(popupLines({ ...ridge, value: null }, 6).value, 'Value: not valued');
  });
});

describe('whereLines', () => {
  test('one line per place, in order', () => {
    assert.deepEqual(whereLines(['Wine rack · France 1 · pos 3', 'Left fridge · Fizz'], null), [
      'Wine rack · France 1 · pos 3',
      'Left fridge · Fizz',
    ]);
  });

  test('bottles in the same place are one line with a count', () => {
    assert.deepEqual(whereLines(['L&W · En primeur', 'L&W · En primeur', 'L&W · En primeur'], null), ['L&W · En primeur ×3']);
  });

  test('bottles with no place come last, saying if they are on order', () => {
    assert.deepEqual(whereLines(['Left fridge · Fizz'], { count: 2, onOrder: 0 }), [
      'Left fridge · Fizz',
      '2 bottles with no place yet',
    ]);
    assert.deepEqual(whereLines([], { count: 6, onOrder: 6 }), ['6 bottles on order, no place yet']);
    assert.deepEqual(whereLines([], { count: 3, onOrder: 1 }), ['3 bottles with no place yet (1 on order)']);
  });

  test('nothing known is no lines', () => {
    assert.deepEqual(whereLines([], null), []);
  });
});
