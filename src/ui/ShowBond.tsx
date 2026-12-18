import { useState } from 'react';

import { bondTotals, type Storage } from '../storage.ts';

/**
 * Whether bond is shown, remembered in this browser and shared by the Cellar
 * and Inventory pages; off when nothing is stored. Mostly those pages answer
 * "what's in the house", so bond is hidden unless asked for.
 */
const SHOW_BOND_KEY = 'cellar.showBond';

function readShowBond(): boolean {
  try {
    return localStorage.getItem(SHOW_BOND_KEY) === '1';
  } catch {
    return false;
  }
}

export function useShowBond(): [boolean, (show: boolean) => void] {
  const [showBond, setShowBond] = useState(readShowBond);
  const toggle = (show: boolean) => {
    setShowBond(show);
    try {
      localStorage.setItem(SHOW_BOND_KEY, show ? '1' : '0');
    } catch {
      // Storage blocked: the choice lasts until the page reloads.
    }
  };
  return [showBond, toggle];
}

/** The "Show in bond" checkbox, with how much is there; nothing when there are no bond accounts. */
export function ShowBondOption({
  storage,
  showBond,
  onChange,
}: {
  storage: Storage | null;
  showBond: boolean;
  onChange: (show: boolean) => void;
}) {
  if (!storage || storage.bonds.length === 0) return null;
  const bond = bondTotals(storage);
  return (
    <label>
      <input type="checkbox" checked={showBond} onChange={(e) => onChange(e.target.checked)} />
      Show in bond
      <span className="stat-note">
        · {bond.bottles} {bond.bottles === 1 ? 'bottle' : 'bottles'}
        {bond.enPrimeur > 0 && `, ${bond.enPrimeur} en primeur`}
      </span>
    </label>
  );
}
