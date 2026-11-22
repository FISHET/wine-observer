/**
 * The styles, regions and grapes rated highest, from the scored tastings.
 *
 * Each wine counts once: its tastings are averaged first, so a wine tasted
 * four times as it matures doesn't outweigh four wines tasted once. A group
 * is ranked by the mean of its wines' averages, and only once it holds
 * enough wines to say something: three wines scored 100 don't make a
 * favourite region. How many is enough is ratings.minWines in
 * data/settings.json.
 */
import { broadStyle } from './breakdown.ts';
import { DEFAULT_SETTINGS } from './settings.ts';

/** What a rating needs from a tasting; see scores.ts. */
export type Rateable = {
  /** Groups a wine's tastings together. */
  wineKey: string;
  style: string;
  country: string;
  /** As grouped by data/regions.json; see regions.ts. */
  regionGroup: string | null;
  grape: string | null;
  score: { value: number } | null;
};

export type RatedGroup = {
  name: string;
  /** Mean of the group's per-wine averages, on the 100-point scale. */
  average: number;
  /** Distinct wines scored in the group. */
  wines: number;
  /** The region's country, for its flag. Only set on regions. */
  country?: string;
};

export type Ratings = {
  /** Distinct wines with at least one score. */
  wines: number;
  /** Scored tastings behind them. */
  tastings: number;
  /** Mean of the per-wine averages, or null when nothing is scored. */
  average: number | null;
  /** The fewest wines a group needs before it's ranked. */
  minWines: number;
  styles: RatedGroup[];
  regions: RatedGroup[];
  grapes: RatedGroup[];
};

type RatedWine = Omit<Rateable, 'score' | 'wineKey'> & { average: number };

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** One entry per scored wine, its tastings averaged. */
function rateWines(tastings: readonly Rateable[]): { wines: RatedWine[]; tastings: number } {
  const byWine = new Map<string, { first: Rateable; scores: number[] }>();
  let scored = 0;
  for (const tasting of tastings) {
    if (!tasting.score) continue;
    scored += 1;
    const wine = byWine.get(tasting.wineKey) ?? { first: tasting, scores: [] };
    wine.scores.push(tasting.score.value);
    byWine.set(tasting.wineKey, wine);
  }
  const wines = [...byWine.values()].map(({ first, scores }) => {
    const { style, country, regionGroup, grape } = first;
    return { style, country, regionGroup, grape, average: mean(scores) };
  });
  return { wines, tastings: scored };
}

/**
 * The top `n` groups by average, among those with at least `minWines`. Ties
 * go to the group with more wines, then to name order, so the order is stable.
 */
function top(
  wines: readonly RatedWine[],
  keyOf: (wine: RatedWine) => { name: string; country?: string } | null,
  minWines: number,
  n: number,
): RatedGroup[] {
  const groups = new Map<string, { key: { name: string; country?: string }; averages: number[] }>();
  for (const wine of wines) {
    const key = keyOf(wine);
    if (!key) continue;
    const id = `${key.name}|${key.country ?? ''}`;
    const group = groups.get(id) ?? { key, averages: [] };
    group.averages.push(wine.average);
    groups.set(id, group);
  }
  return [...groups.values()]
    .filter((g) => g.averages.length >= minWines)
    .map(({ key, averages }) => ({ ...key, average: mean(averages), wines: averages.length }))
    .sort((a, b) => b.average - a.average || b.wines - a.wines || a.name.localeCompare(b.name))
    .slice(0, n);
}

export function ratings(
  tastings: readonly Rateable[],
  { minWines = DEFAULT_SETTINGS.ratings.minWines, n = 3 }: { minWines?: number; n?: number } = {},
): Ratings {
  const { wines, tastings: scored } = rateWines(tastings);
  return {
    wines: wines.length,
    tastings: scored,
    average: wines.length ? mean(wines.map((w) => w.average)) : null,
    minWines,
    styles: top(wines, (w) => {
      const style = broadStyle(w.style);
      return style ? { name: style } : null;
    }, minWines, n),
    // Keyed with the country too: there's more than one Georgia.
    regions: top(wines, (w) => (w.regionGroup ? { name: w.regionGroup, country: w.country } : null), minWines, n),
    grapes: top(wines, (w) => (w.grape ? { name: w.grape } : null), minWines, n),
  };
}
