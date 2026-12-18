import { locationsByWine, placesOfWine, type Storage, type StorageProblem } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { Message } from './messages.tsx';
import { describeFlag, useMoving, type Flag } from './moving.tsx';
import { describeWine } from './storageDisplay.tsx';

/** Each problem's flag: drunk, when the Consumed table has the wine, or missing. */
export function flagsOf(problems: readonly StorageProblem[]): Map<string, Flag> {
  return new Map(
    problems.map((p): [string, Flag] => [p.wineId, p.drunk ? { kind: 'drunk', drunk: p.drunk } : { kind: 'missing' }]),
  );
}

/**
 * Bottles still placed that CellarTracker no longer has: drunk ones, to clear
 * once you're happy the sync got them, and missing ones, to check. Nothing is
 * cleared without a click. Where only some of a wine's bottles have gone, the
 * app can't tell which slot was emptied, so that one is cleared from the card.
 */
export function DrunkNotice({
  problems,
  storage,
  wines,
}: {
  problems: readonly StorageProblem[];
  storage: Storage;
  wines: ReadonlyMap<string, Wine>;
}) {
  const { remove, busy } = useMoving();
  if (problems.length === 0) return null;

  const locations = locationsByWine(storage);
  const name = (p: StorageProblem) => {
    const wine = wines.get(p.wineId);
    return wine ? describeWine(wine) : (p.drunk?.name ?? `iWine ${p.wineId}`);
  };
  // All of a wine's bottles gone: every place it has can be cleared at once.
  const clearable = problems.filter((p) => p.held === 0);
  const drunkAll = clearable.filter((p) => p.drunk);

  return (
    // A message that stays until the bottles are cleared: nothing to dismiss.
    <Message dismissible={false} className="storage-notice">
      <p>
        {problems.length === 1 ? 'A bottle is' : 'Some bottles are'} still placed in the cellar, but CellarTracker no longer
        has {problems.length === 1 ? 'it' : 'them'} in stock:
      </p>
      <ul>
        {problems.map((p) => {
          const flag: Flag = p.drunk ? { kind: 'drunk', drunk: p.drunk } : { kind: 'missing' };
          const where = (locations.get(p.wineId) ?? []).map((l) => l.text).join('; ');
          return (
            <li key={p.wineId}>
              <strong>{name(p)}</strong> · {describeFlag(flag)} · {where}
              {p.held === 0 ? (
                <>
                  {' '}
                  <button
                    type="button"
                    className="link"
                    disabled={busy}
                    onClick={() => void remove(placesOfWine(storage, p.wineId))}
                  >
                    Clear
                  </button>
                </>
              ) : (
                // Some are still in stock, so only the emptied place should go: the reader picks it.
                <span className="stat-note">
                  {' '}
                  ({p.placed} placed, {p.held} in stock: click the one you took out, then Clear this slot)
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {drunkAll.length > 1 && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => void remove(drunkAll.flatMap((p) => placesOfWine(storage, p.wineId)))}
        >
          Clear all {drunkAll.length} drunk
        </button>
      )}
    </Message>
  );
}
