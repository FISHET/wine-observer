import type { Breakdown, Tally } from '../breakdown.ts';
import type { RatedGroup, Ratings } from '../ratings.ts';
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

/** The top styles, regions (with flags) and grapes of a breakdown. */
export function BreakdownLists({ breakdown }: { breakdown: Breakdown }) {
  return (
    <div className="breakdown">
      <MeterList label="Styles" rows={tallyRows(breakdown.styles, breakdown.bottles)} />
      <MeterList label="Regions" rows={tallyRows(breakdown.regions, breakdown.bottles)} flags />
      <MeterList label="Grapes" rows={tallyRows(breakdown.grapes, breakdown.bottles)} />
    </div>
  );
}

/**
 * Scores in practice run from 50 (Vivino's lowest converts to 60) to 100, so
 * the bars start at 50: from zero, 88 and 94 would look the same.
 */
const SCORE_FLOOR = 50;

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
      <MeterList label="Styles" rows={ratingRows(ratings.styles)} empty={empty} />
      <MeterList label="Regions" rows={ratingRows(ratings.regions)} flags empty={empty} />
      <MeterList label="Grapes" rows={ratingRows(ratings.grapes)} empty={empty} />
    </div>
  );
}
