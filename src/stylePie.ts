/**
 * The slices of the styles pie. Each of the four main styles has a fixed
 * colour, so Red is the same colour on every card whatever its rank; anything
 * else (dessert, fortified, fruit wine and so on) folds into one "Other".
 *
 * The four hues pass the dataviz validator against the white card, all pairs,
 * colour-blind included. Rosé and White sit below 3:1 contrast, so the legend
 * always prints each slice's name and figures beside it.
 */
import type { Tally } from './breakdown.ts';

export const STYLE_COLOURS: Readonly<Record<string, string>> = {
  Red: '#a3344c',
  Sparkling: '#4f7fb8',
  White: '#d9a21b',
  Rosé: '#e57fa3',
};

export const OTHER = 'Other';
export const OTHER_COLOUR = '#d6cfc7';

export type Slice = {
  name: string;
  bottles: number;
  /** 0 to 1. */
  share: number;
  colour: string;
  /** What "Other" holds, as "Fortified 3, Dessert 1". Empty for a named style. */
  includes: string;
};

/** The pie's slices, largest first, with "Other" always last. */
export function pieSlices(styles: readonly Tally[]): Slice[] {
  const total = styles.reduce((sum, s) => sum + s.bottles, 0);
  if (total === 0) return [];

  const share = (bottles: number) => bottles / total;
  const named = styles.filter((s) => s.name in STYLE_COLOURS);
  const rest = styles.filter((s) => !(s.name in STYLE_COLOURS));

  const slices: Slice[] = named.map((s) => ({
    name: s.name,
    bottles: s.bottles,
    share: share(s.bottles),
    colour: STYLE_COLOURS[s.name]!,
    includes: '',
  }));

  if (rest.length > 0) {
    const bottles = rest.reduce((sum, s) => sum + s.bottles, 0);
    slices.push({
      name: OTHER,
      bottles,
      share: share(bottles),
      colour: OTHER_COLOUR,
      includes: rest.map((s) => `${s.name} ${s.bottles}`).join(', '),
    });
  }
  return slices;
}

/**
 * The SVG path for a slice from `start` to `end` (fractions of the turn,
 * clockwise from 12 o'clock) of a circle of radius r centred on (r, r).
 */
export function slicePath(start: number, end: number, r: number): string {
  const point = (t: number) => {
    const angle = 2 * Math.PI * t - Math.PI / 2;
    return `${(r + r * Math.cos(angle)).toFixed(2)} ${(r + r * Math.sin(angle)).toFixed(2)}`;
  };
  const largeArc = end - start > 0.5 ? 1 : 0;
  return `M ${r} ${r} L ${point(start)} A ${r} ${r} 0 ${largeArc} 1 ${point(end)} Z`;
}
