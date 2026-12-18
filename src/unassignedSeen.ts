/**
 * Which unassigned bottles are new: more of a wine waiting for a place than
 * when the reader last looked. The counts seen are kept in the browser; this
 * is the arithmetic, kept pure so it can be tested.
 */
import type { Unassigned as WithOrders } from './storage.ts';

/** Only the counts matter here, not how many are on order. */
type Unassigned = Pick<WithOrders, 'wineId' | 'count'>;

/** Unassigned bottles seen, by iWine. */
export type Seen = Record<string, number>;

/** The bottles beyond those already seen, per wine: none when nothing is new. */
export function newUnassigned(current: readonly Unassigned[], seen: Seen): Unassigned[] {
  return current
    .map((u) => ({ wineId: u.wineId, count: u.count - (seen[u.wineId] ?? 0) }))
    .filter((u) => u.count > 0);
}

/**
 * What's been seen, brought down to what's unassigned now: placing a bottle
 * lowers its wine's count, so one that turns up again later counts as new.
 * Wines no longer unassigned are dropped.
 */
export function trimSeen(current: readonly Unassigned[], seen: Seen): Seen {
  const trimmed: Seen = {};
  for (const u of current) {
    const n = Math.min(seen[u.wineId] ?? 0, u.count);
    if (n > 0) trimmed[u.wineId] = n;
  }
  return trimmed;
}

/** Everything unassigned now, as seen. */
export const seenAll = (current: readonly Unassigned[]): Seen =>
  Object.fromEntries(current.map((u) => [u.wineId, u.count]));
