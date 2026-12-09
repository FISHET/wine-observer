/**
 * How a bond account's bottles are laid out. Wine is held in bond by the
 * case, so each stored case (bottles sharing a case id) is drawn as one,
 * first; the odd bottles, of cases split or bought singly, follow. How many
 * fit on a row is for the page to decide, from the room it has.
 */
import type { BondPlacement } from './storage.ts';

/** A case in bond: one wine, and how many bottles are in it (usually six). */
export type BondCase = { caseId: string; wineId: string; count: number };

export type BondLayout = {
  cases: BondCase[];
  /** Odd bottles, by iWine, in name order. */
  loose: string[];
};

/** One account's bottles, each kind ordered by `sortKey` (a wine's display name). */
export function bondLayout(placements: readonly BondPlacement[], sortKey: (wineId: string) => string): BondLayout {
  const order = (a: string, b: string) => sortKey(a).localeCompare(sortKey(b)) || a.localeCompare(b);

  const cases = new Map<string, BondCase>();
  const loose: string[] = [];
  for (const p of placements) {
    if (p.case === undefined) {
      loose.push(p.wineId);
      continue;
    }
    const found = cases.get(p.case);
    if (found) found.count++;
    else cases.set(p.case, { caseId: p.case, wineId: p.wineId, count: 1 });
  }

  return {
    cases: [...cases.values()].sort((a, b) => order(a.wineId, b.wineId) || a.caseId.localeCompare(b.caseId)),
    loose: loose.sort(order),
  };
}

/** Bottles in a case, for marking full cases. */
const CASE_SIZE = 6;

/**
 * Case ids for wine that's in full cases but not yet marked: every six
 * bottles of a wine in an account become a case. Used once, to mark the
 * cases already held; from then on, a case is only split when asked.
 */
export function markCases(placements: readonly BondPlacement[], newId: () => string): BondPlacement[] {
  const loose = new Map<string, number[]>();
  placements.forEach((p, i) => {
    if (p.case !== undefined) return;
    const key = `${p.bond}|${p.wineId}`;
    loose.set(key, [...(loose.get(key) ?? []), i]);
  });
  const caseAt = new Map<number, string>();
  for (const indexes of loose.values()) {
    for (let c = 0; c + CASE_SIZE <= indexes.length; c += CASE_SIZE) {
      const id = newId();
      for (const i of indexes.slice(c, c + CASE_SIZE)) caseAt.set(i, id);
    }
  }
  return placements.map((p, i) => (caseAt.has(i) ? { ...p, case: caseAt.get(i)! } : p));
}

/**
 * Cases packed into columns, so mixed sizes leave no gaps: every column is as
 * deep as the section's biggest case, and each case goes into the first
 * column with room, in order. Two 6s and a 12 make [6 over 6][12], not
 * 6, 12, 6 with space under each 6; 3s stack beside a 6 the same way. With
 * one size, it's a case to a column.
 *
 * This always takes the smallest footprint, the fewest columns: case sizes
 * divide each other (3, 6, 12), so any gap left in a column is a whole number
 * of the smaller cases that later fill it, and at most one column ends part
 * full. The tests check every mix and order of up to six cases.
 */
export function packCases(cases: readonly BondCase[]): BondCase[][] {
  const depth = Math.max(0, ...cases.map((c) => c.count));
  const columns: { cases: BondCase[]; used: number }[] = [];
  for (const c of cases) {
    const column = columns.find((col) => col.used + c.count <= depth);
    if (column) {
      column.cases.push(c);
      column.used += c.count;
    } else columns.push({ cases: [c], used: c.count });
  }
  return columns.map((col) => col.cases);
}
