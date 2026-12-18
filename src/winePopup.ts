/**
 * What the wine pop-up says, line by line, worked out here so the wording
 * can be tested without rendering.
 */
import { asMoney } from './table.ts';
import type { Wine } from './wine.ts';

export type PopupLines = {
  producer: string;
  /** "Lytton Springs (2023)", or "(NV)". */
  wine: string;
  /** "1.5L" for a bottle that isn't the standard 75cl; null for one that is. */
  size: string | null;
  grape: string;
  /** "Drink 2026 – 2035". */
  drink: string;
  /** "Value: £45", or for a case, "Value: £270 (£45 a bottle)". */
  value: string;
};

/** CellarTracker's standard bottle; any other size is worth saying. */
const STANDARD_SIZE = '750ml';

/** "1.5L", "500ml": a bottle that isn't 75cl, which matters for whether it fits a slot. Null for 75cl. */
export function sizeTag(size: string | undefined): string | null {
  const trimmed = size?.trim() ?? '';
  return trimmed === '' || trimmed.toLowerCase() === STANDARD_SIZE ? null : trimmed;
}

/** "Drink 2026 – 2035", "Drink from 2026", "Drink until 2030"; NV and unknown windows say so. */
export function drinkingWindow(wine: Pick<Wine, 'drinkFrom' | 'drinkTo' | 'isNonVintage'>): string {
  const { drinkFrom: from, drinkTo: to } = wine;
  if (from !== null && to !== null) return from === to ? `Drink ${from}` : `Drink ${from} – ${to}`;
  if (from !== null) return `Drink from ${from}`;
  if (to !== null) return `Drink until ${to}`;
  // The NV rule: no meaningful window, rather than an unknown one.
  return wine.isNonVintage ? 'No drinking window (NV)' : 'Drinking window not known';
}

/**
 * The pop-up's lines for a wine. `caseOf` is the number of bottles when the
 * pop-up is for a case: its value is then the case's, with the bottle's after.
 */
export function popupLines(wine: Wine, caseOf?: number): PopupLines {
  return {
    producer: wine.producer || 'Producer not known',
    wine: `${wine.name} (${wine.isNonVintage ? 'NV' : (wine.vintage ?? 'vintage not known')})`,
    size: sizeTag(wine.size),
    grape: wine.grape ?? 'Grape not known',
    drink: drinkingWindow(wine),
    value:
      wine.value === null
        ? 'Value: not valued'
        : caseOf
          ? `Value: ${asMoney(wine.value * caseOf)} (${asMoney(wine.value)} a bottle)`
          : `Value: ${asMoney(wine.value)}`,
  };
}

/**
 * Where a wine's bottles are, for the pop-up: one line per place, in the
 * order given (racks, fridges, then bond). Bottles in the same place are one
 * line with a count, "L&W · En primeur ×6", as fridge shelves and bond
 * accounts list a place per bottle. Bottles with no place yet come last.
 */
export function whereLines(places: readonly string[], unplaced: { count: number; onOrder: number } | null): string[] {
  const counts = new Map<string, number>();
  for (const place of places) counts.set(place, (counts.get(place) ?? 0) + 1);
  const lines = [...counts].map(([place, n]) => (n > 1 ? `${place} ×${n}` : place));
  if (unplaced && unplaced.count > 0) {
    const { count, onOrder } = unplaced;
    const bottles = `${count} ${count === 1 ? 'bottle' : 'bottles'}`;
    lines.push(
      onOrder === count
        ? `${bottles} on order, no place yet`
        : onOrder > 0
          ? `${bottles} with no place yet (${onOrder} on order)`
          : `${bottles} with no place yet`,
    );
  }
  return lines;
}
