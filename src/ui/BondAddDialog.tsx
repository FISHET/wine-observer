import { useEffect, useRef, useState, type FormEvent } from 'react';

import { CASE_SIZES, MAX_EXPECTED_LENGTH } from '../storage.ts';

export type BondAdd = {
  wineId: string;
  count: number;
  asCase: boolean;
  enPrimeur: boolean;
  expected: string | null;
};

/**
 * Asked when an unassigned wine is put down on a bond card: how many
 * bottles, whether they're a case, and whether they're en primeur. Starts
 * from what's likely: the bottles on order (or all of them), as a case when
 * that's a case size, en primeur when they're on order.
 *
 * A native modal dialog, like the wine pop-up, so Esc and focus come with it.
 */
export function BondAddDialog({
  bondName,
  wineName,
  wineId,
  waiting,
  onOrder,
  onAdd,
  onClose,
}: {
  bondName: string;
  wineName: string;
  wineId: string;
  /** Bottles of the wine with no place, on order or not. */
  waiting: number;
  /** How many of those are on order. */
  onOrder: number;
  onAdd: (add: BondAdd) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [count, setCount] = useState(onOrder > 0 ? onOrder : waiting);
  const [asCase, setAsCase] = useState(CASE_SIZES.includes(onOrder > 0 ? onOrder : waiting));
  const [enPrimeur, setEnPrimeur] = useState(onOrder > 0);
  const [expected, setExpected] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const caseSize = CASE_SIZES.includes(count);

  // As in the wine pop-up: opened once mounted, and no close() on cleanup.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onAdd({
        wineId,
        count,
        asCase: asCase && caseSize,
        enPrimeur,
        expected: enPrimeur && expected.trim() !== '' ? expected.trim() : null,
      });
      onClose();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="wine-popup bond-add"
      aria-label={`Put ${wineName} in ${bondName}`}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="wine-popup-head">
        <strong>Put in {bondName}</strong>
        <button type="button" className="wine-popup-close" onClick={onClose} aria-label="Close" title="Close">
          ×
        </button>
      </div>
      <p className="wine-popup-wine">{wineName}</p>
      <p className="stat-note">
        {waiting} {waiting === 1 ? 'bottle has' : 'bottles have'} no place
        {onOrder > 0 && `, ${onOrder === waiting ? 'all' : onOrder} on order`}.
      </p>

      <form className="bond-add-form" onSubmit={submit}>
        <label>
          Bottles
          <input
            type="number"
            min={1}
            max={waiting}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(waiting, Math.round(Number(e.target.value)) || 1)))}
          />
        </label>
        <label className="bond-add-check">
          <input type="checkbox" checked={asCase && caseSize} disabled={!caseSize} onChange={(e) => setAsCase(e.target.checked)} />
          As a case
          {!caseSize && <span className="stat-note"> (cases hold {CASE_SIZES.join(', ').replace(/, (\d+)$/, ' or $1')})</span>}
        </label>
        <label className="bond-add-check">
          <input type="checkbox" checked={enPrimeur} onChange={(e) => setEnPrimeur(e.target.checked)} />
          En primeur
        </label>
        {enPrimeur && (
          <label>
            Expected (optional)
            <input
              value={expected}
              maxLength={MAX_EXPECTED_LENGTH}
              placeholder="Spring 2027"
              onChange={(e) => setExpected(e.target.value)}
            />
          </label>
        )}
        {error && <p className="rack-error">{error}</p>}
        <div className="wine-popup-actions">
          <button type="submit" className="popup-button" disabled={saving}>
            {saving ? 'Saving…' : `Put ${count === 1 ? 'it' : count === waiting && waiting > 1 ? 'them all' : `${count}`} in bond`}
          </button>
        </div>
      </form>
    </dialog>
  );
}
