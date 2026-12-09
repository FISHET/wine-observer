import type { Unassigned } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { useMoving } from './moving.tsx';
import { describeWine, slotColour } from './storageDisplay.tsx';

/** CellarTracker's standard bottle; any other size gets a tag. */
const STANDARD_SIZE = '750ml';

/** "1.5L", "500ml": a bottle that isn't 75cl, which matters for whether it fits a slot. */
export function sizeTag(size: string | undefined): string | null {
  const trimmed = size?.trim() ?? '';
  return trimmed === '' || trimmed.toLowerCase() === STANDARD_SIZE ? null : trimmed;
}

/** The id the page's "go to them" link scrolls to. */
export const UNASSIGNED_ID = 'unassigned';

/**
 * Bottles in stock that haven't been given a place yet: in a case on the
 * floor, upstairs, set aside. Shown only when there are some. Each bottle can
 * be dragged, or clicked, into a rack slot or onto a fridge shelf, like any
 * other (see moving.tsx); once placed, it leaves this card.
 */
export function UnassignedCard({
  unassigned,
  wines,
}: {
  unassigned: readonly Unassigned[];
  wines: ReadonlyMap<string, Wine>;
}) {
  const moving = useMoving();
  const bottles = unassigned.reduce((sum, u) => sum + u.count, 0);
  const name = (wineId: string) => {
    const wine = wines.get(wineId);
    return wine ? describeWine(wine) : `iWine ${wineId}`;
  };
  const sorted = [...unassigned].sort((a, b) => name(a.wineId).localeCompare(name(b.wineId)));

  return (
    <section id={UNASSIGNED_ID} className="rack-card unassigned-card" aria-label="Unassigned">
      <div className="rack-head">
        <h2 className="card-title">Unassigned</h2>
        <span className="stat-note">
          {bottles} {bottles === 1 ? 'bottle' : 'bottles'} in stock with no place yet
        </span>
      </div>
      <ul className="unassigned-list">
        {sorted.map(({ wineId, count }) => {
          const wine = wines.get(wineId);
          const label = name(wineId);
          return (
            <li key={wineId} className="bond-row">
              <span className="bond-bottles">
                {Array.from({ length: count }, (_, i) => {
                  const place = { kind: 'unassigned' as const, wineId };
                  const key = `unassigned|${wineId}|${i}`;
                  const isPicked = moving.picked?.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-move-target
                      className={`slot filled${isPicked ? ' picked' : ''}`}
                      style={{ background: slotColour(wine) }}
                      title={label}
                      aria-label={`Unassigned, ${label}`}
                      aria-pressed={isPicked}
                      disabled={moving.busy}
                      onClick={() => moving.click({ place, key, filled: true, name: label, from: 'Unassigned' })}
                      {...moving.dragFrom({ place, key, name: label, from: 'Unassigned' })}
                    />
                  );
                })}
              </span>
              <span className="bond-case-name">
                {label}
                {sizeTag(wine?.size) && <span className="size-tag">{sizeTag(wine?.size)}</span>}
                {count > 1 && <span className="stat-note"> ×{count}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
