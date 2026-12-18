/**
 * The Inventory page's search: a wine matches when every word typed is found
 * in its producer, name, vintage, style, country, region, appellation or
 * bottle size. Case and accents are ignored, so "cote rotie" finds Côte-Rôtie
 * and "chateau" finds Château. Pure, so it can be tested without a browser.
 */
import type { Wine } from './wine.ts';

/** What bottle sizes are called, so "magnum" finds a 1.5L. */
const SIZE_NAMES: Record<string, string> = {
  '187ml': 'piccolo split',
  '375ml': 'half bottle',
  '500ml': 'half litre',
  '1.5l': 'magnum',
  '3.0l': 'double magnum jeroboam',
  '3l': 'double magnum jeroboam',
  '6.0l': 'imperial methuselah',
  '6l': 'imperial methuselah',
};

/** Lower case, accents off, and hyphens and apostrophes as spaces: "Côte-Rôtie" is "cote rotie". */
export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-'’]/g, ' ');
}

export type Searchable = Pick<
  Wine,
  'producer' | 'wine' | 'name' | 'vintage' | 'isNonVintage' | 'style' | 'country' | 'region' | 'regionGroup' | 'subRegion' | 'appellation' | 'size'
>;

/** Everything a search looks at, as one normalised string. */
export function searchText(wine: Searchable): string {
  const size = wine.size.trim().toLowerCase();
  return normalise(
    [
      wine.producer,
      wine.wine,
      wine.name,
      wine.isNonVintage ? 'NV non vintage' : (wine.vintage ?? ''),
      wine.style,
      wine.country,
      wine.region,
      wine.regionGroup,
      wine.subRegion,
      wine.appellation,
      wine.size,
      SIZE_NAMES[size] ?? '',
    ]
      .filter((part) => part !== null && part !== '')
      .join(' | '),
  );
}

/** The words of a search, normalised; none for an empty box. */
export function searchWords(query: string): string[] {
  return normalise(query).split(/\s+/).filter(Boolean);
}

/** Whether a wine has every word of the search somewhere in it. An empty search matches everything. */
export function matchesSearch(wine: Searchable, words: readonly string[]): boolean {
  if (words.length === 0) return true;
  const text = searchText(wine);
  return words.every((word) => text.includes(word));
}
