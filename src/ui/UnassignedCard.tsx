import type { Unassigned } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { sizeTag } from '../winePopup.ts';
import { useMoving } from './moving.tsx';
import { describeWine, slotColour } from './storageDisplay.tsx';

/** The id the page's "go to them" link scrolls to. */
export const UNASSIGNED_ID = 'unassigned';

/**
 * Bottles that haven't been given a place yet: in a case on the floor,
 * upstairs, set aside, or still on order (en primeur, drawn faded, waiting to
 * go in bond). Shown only when there are some. Each bottle can be dragged, or
 * clicked, into a rack slot, onto a fridge shelf or into a bond account (see
 * moving.tsx); once placed, it leaves this card.
 */
export function UnassignedCard({
  unassigned,
  wines,
  bondShown,
}: {
  unassigned: readonly Unassigned[];
  wines: ReadonlyMap<string, Wine>;
  /** Whether bond cards are on the page, for bottles on order to go to. */
  bondShown: boolean;
}) {
  const moving = useMoving();
  const bottles = unassigned.reduce((sum, u) => sum + u.count, 0);
  const onOrder = unassigned.reduce((sum, u) => sum + u.onOrder, 0);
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
          {bottles} {bottles === 1 ? 'bottle' : 'bottles'} with no place yet
          {onOrder > 0 && ` · ${onOrder === bottles ? 'all' : onOrder} on order`}
        </span>
      </div>
      {onOrder > 0 && !bondShown && (
        <p className="rack-hint">Tick Show in bond, above, to put bottles on order into a bond account.</p>
      )}
      <ul className="unassigned-list">
        {sorted.map(({ wineId, count, onOrder: ordered }) => {
          const wine = wines.get(wineId);
          const label = name(wineId);
          return (
            <li key={wineId} className="bond-row">
              <span className="bond-bottles">
                {Array.from({ length: count }, (_, i) => {
                  const place = { kind: 'unassigned' as const, wineId };
                  const key = `unassigned|${wineId}|${i}`;
                  const isPicked = moving.picked?.key === key;
                  // The last ones drawn are those still on order.
                  const isOrdered = i >= count - ordered;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-move-target
                      className={`slot filled${isOrdered ? ' on-order' : ''}${isPicked ? ' picked' : ''}`}
                      style={{ background: slotColour(wine) }}
                      title={isOrdered ? `${label} · on order` : label}
                      aria-label={`Unassigned, ${label}${isOrdered ? ', on order' : ''}`}
                      aria-pressed={isPicked}
                      disabled={moving.busy}
                      onClick={() => moving.click({ wineId, place, key, filled: true, name: label, from: 'Unassigned' })}
                      {...moving.dragFrom({ place, key, name: label, from: 'Unassigned' })}
                    />
                  );
                })}
              </span>
              <span className="bond-case-name">
                {label}
                {sizeTag(wine?.size) && <span className="size-tag">{sizeTag(wine?.size)}</span>}
                {count > 1 && <span className="stat-note"> ×{count}</span>}
                {ordered > 0 && <span className="stat-note"> · {ordered === count ? 'on order' : `${ordered} on order`}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
