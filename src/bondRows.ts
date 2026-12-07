/**
 * How a bond account's bottles are laid out: in rows of six, as wine is
 * bought and stored by the case. Every full case of one wine gets a row of its
 * own, and those come first; the odd bottles left over are packed six to a
 * row after them.
 */
import type { BondPlacement } from './storage.ts';

export const CASE_SIZE = 6;

export type BondRow =
  /** Six bottles of one wine. */
  | { kind: 'case'; wineId: string }
  /** Up to six odd bottles, of one wine or several. */
  | { kind: 'loose'; wineIds: string[] };

/** Rows for one account's bottles, each kind ordered by `sortKey` (a wine's display name). */
export function bondRows(placements: readonly BondPlacement[], sortKey: (wineId: string) => string): BondRow[] {
  const counts = new Map<string, number>();
  for (const p of placements) counts.set(p.wineId, (counts.get(p.wineId) ?? 0) + 1);
  const wines = [...counts.keys()].sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.localeCompare(b));

  const cases: BondRow[] = [];
  const loose: string[] = [];
  for (const wineId of wines) {
    const count = counts.get(wineId)!;
    for (let c = 0; c < Math.floor(count / CASE_SIZE); c++) cases.push({ kind: 'case', wineId });
    for (let b = 0; b < count % CASE_SIZE; b++) loose.push(wineId);
  }

  const rows = [...cases];
  for (let i = 0; i < loose.length; i += CASE_SIZE) rows.push({ kind: 'loose', wineIds: loose.slice(i, i + CASE_SIZE) });
  return rows;
}
