/** What the rack and fridge cards share: how a bottle is named and coloured, and the style legend. */
import { broadStyle } from '../breakdown.ts';
import { OTHER, OTHER_COLOUR, STYLE_COLOURS } from '../stylePie.ts';
import type { Wine } from '../wine.ts';

/** "Ridge Lytton Springs 2023". */
export const describeWine = (wine: Wine) =>
  [wine.producer, wine.name, wine.isNonVintage ? 'NV' : wine.vintage].filter(Boolean).join(' ');

/**
 * The wine's style colour, as in the home page's pie; Other for anything
 * else. Takes just the style, so a wine drunk out of the cellar list can
 * still be coloured from its consumed record.
 */
export function slotColour(wine: Pick<Wine, 'style'> | undefined): string {
  const style = wine ? broadStyle(wine.style) : null;
  return (style && STYLE_COLOURS[style]) || OTHER_COLOUR;
}

export function StyleLegend() {
  return (
    <ul className="rack-legend">
      {[...Object.entries(STYLE_COLOURS), [OTHER, OTHER_COLOUR] as const].map(([name, colour]) => (
        <li key={name}>
          <span className="pie-swatch" style={{ background: colour }} aria-hidden="true" />
          {name}
        </li>
      ))}
    </ul>
  );
}
