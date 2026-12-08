import { useState } from 'react';

import type { Breakdown, Tally } from '../breakdown.ts';
import type { RatedGroup, Ratings } from '../ratings.ts';
import { BOTTLE_WIDTH, bottleHeight, bottlePath, CAPSULE, SCORE_FLOOR } from '../bottle.ts';
import { OTHER_COLOUR, pieSlices, slicePath, STYLE_COLOURS, type Slice } from '../stylePie.ts';
import { Flag } from './Flag.tsx';

const percent = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * 100);

export type MeterRow = {
  name: string;
  /** For a region's flag. */
  country?: string;
  figure: string;
  /** Bar length, 0 to 100. */
  width: number;
  title: string;
};

type ListProps = { label: string; rows: MeterRow[]; flags?: boolean; empty?: string };

/** A meter list: name, bar and figure per row. */
function MeterList({ label, rows, flags = false, empty }: ListProps) {
  return (
    <div className="tally">
      <h3 className="tally-label">{label}</h3>
      {rows.length === 0 && empty ? (
        <p className="tally-empty">{empty}</p>
      ) : (
        <ol className="tally-list">
          {rows.map((row) => (
            <li key={`${row.name}|${row.country ?? ''}`} title={row.title}>
              <span className="tally-name">
                {flags && <Flag country={row.country} />}
                {row.name}
              </span>
              <span className="tally-count">{row.figure}</span>
              <span className="tally-bar" aria-hidden="true">
                <span style={{ width: `${row.width}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Each bar is that entry's share of every bottle in the breakdown, so the
 * lists share one scale.
 */
function tallyRows(tallies: Tally[], total: number): MeterRow[] {
  return tallies.map((tally) => {
    const share = percent(tally.bottles, total);
    return {
      name: tally.name,
      country: tally.country,
      figure: String(tally.bottles),
      width: share,
      title: `${tally.bottles} bottles · ${Math.round(share)}% of ${total}`,
    };
  });
}

const PIE_RADIUS = 48;

/**
 * Every style's share as a pie, with a legend that names each slice and gives
 * its figures. Hovering a slice or its legend row picks it out.
 */
export function StylePie({ label, styles }: { label: string; styles: Tally[] }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const slices = pieSlices(styles);
  const total = slices.reduce((sum, s) => sum + s.bottles, 0);

  const title = (s: Slice) =>
    `${s.name}: ${s.bottles} bottles · ${Math.round(s.share * 100)}% of ${total}` +
    (s.includes ? ` (${s.includes})` : '');

  let start = 0;
  const arcs = slices.map((slice) => {
    const arc = { slice, start, end: start + slice.share };
    start = arc.end;
    return arc;
  });

  const hover = (name: string | null) => () => setHovered(name);
  const dimmed = (name: string) => hovered !== null && hovered !== name;

  return (
    <div className="tally">
      <h3 className="tally-label">{label}</h3>
      <div className="pie">
        <svg
          className="pie-chart"
          viewBox={`0 0 ${PIE_RADIUS * 2} ${PIE_RADIUS * 2}`}
          role="img"
          aria-label={slices.map((s) => `${s.name} ${Math.round(s.share * 100)}%`).join(', ')}
        >
          {arcs.map(({ slice, start, end }) => {
            const props = {
              fill: slice.colour,
              opacity: dimmed(slice.name) ? 0.35 : 1,
              onMouseEnter: hover(slice.name),
              onMouseLeave: hover(null),
            };
            return slice.share >= 1 ? (
              <circle key={slice.name} cx={PIE_RADIUS} cy={PIE_RADIUS} r={PIE_RADIUS} {...props}>
                <title>{title(slice)}</title>
              </circle>
            ) : (
              <path key={slice.name} d={slicePath(start, end, PIE_RADIUS)} {...props}>
                <title>{title(slice)}</title>
              </path>
            );
          })}
        </svg>
        <ul className="pie-legend">
          {slices.map((slice) => (
            <li
              key={slice.name}
              title={title(slice)}
              className={dimmed(slice.name) ? 'is-dimmed' : undefined}
              onMouseEnter={hover(slice.name)}
              onMouseLeave={hover(null)}
            >
              <span className="pie-swatch" style={{ background: slice.colour }} aria-hidden="true" />
              <span className="tally-name">{slice.name}</span>
              <span className="tally-count">{slice.bottles}</span>
              <span className="tally-count pie-share">{Math.round(slice.share * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Every style as a pie, then the top regions (with flags) and grapes of a breakdown. */
export function BreakdownLists({ breakdown, stylesLabel }: { breakdown: Breakdown; stylesLabel: string }) {
  return (
    <div className="breakdown">
      <StylePie label={stylesLabel} styles={breakdown.allStyles} />
      <MeterList label="Regions" rows={tallyRows(breakdown.regions, breakdown.bottles)} flags />
      <MeterList label="Grapes" rows={tallyRows(breakdown.grapes, breakdown.bottles)} />
    </div>
  );
}

/*
 * Scores in practice run from 50 (Vivino's lowest converts to 60) to 100, so
 * the bars and bottles start at SCORE_FLOOR (50): from zero, 88 and 94 would
 * look the same.
 */

/** The tallest bottle, at a score of 100. */
const BOTTLE_MAX = 110;

/**
 * One bottle per style, on a shared baseline, its height set by the style's
 * average score and its colour the style's own, as in the pie.
 */
function ScoreBottles({ label, groups, empty }: { label: string; groups: RatedGroup[]; empty: string }) {
  return (
    <div className="tally">
      <h3 className="tally-label">{label}</h3>
      {groups.length === 0 ? (
        <p className="tally-empty">{empty}</p>
      ) : (
        <ol className="bottles">
          {groups.map((group) => {
            const height = bottleHeight(group.average, BOTTLE_MAX);
            return (
              <li key={group.name} title={`${group.name}: average ${group.average.toFixed(1)} across ${group.wines} wines`}>
                <span className="bottle-score">{group.average.toFixed(1)}</span>
                <svg
                  className="bottle"
                  width={BOTTLE_WIDTH}
                  height={height}
                  viewBox={`0 0 ${BOTTLE_WIDTH} ${height}`}
                  aria-hidden="true"
                >
                  <path d={bottlePath(height, height)} fill={STYLE_COLOURS[group.name] ?? OTHER_COLOUR} />
                  <rect
                    className="bottle-capsule"
                    x={CAPSULE.x}
                    y={0}
                    width={CAPSULE.width}
                    height={CAPSULE.height}
                  />
                </svg>
                <span className="bottle-name">{group.name}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function ratingRows(groups: RatedGroup[]): MeterRow[] {
  return groups.map((group) => ({
    name: group.name,
    country: group.country,
    figure: group.average.toFixed(1),
    width: Math.max(0, Math.min(100, ((group.average - SCORE_FLOOR) / (100 - SCORE_FLOOR)) * 100)),
    title: `Average ${group.average.toFixed(1)} across ${group.wines} wines`,
  }));
}

/** The highest-rated styles, regions and grapes, laid out like a breakdown. */
export function RatingLists({ ratings }: { ratings: Ratings }) {
  const empty = `None with ${ratings.minWines} wines scored yet.`;
  return (
    <div className="breakdown">
      <ScoreBottles label="Styles by Score" groups={ratings.styles} empty={empty} />
      <MeterList label="Regions" rows={ratingRows(ratings.regions)} flags empty={empty} />
      <MeterList label="Grapes" rows={ratingRows(ratings.grapes)} empty={empty} />
    </div>
  );
}
