import { useEffect, useRef } from 'react';

import type { RemovablePlace } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { popupLines } from '../winePopup.ts';
import { EnPrimeurControls, type EnPrimeurChange } from './EnPrimeurControls.tsx';
import { Flag } from './Flag.tsx';
import { describeFlag, useMovingIfAny, type Target } from './moving.tsx';
import { slotColour } from './storageDisplay.tsx';

/**
 * A wine's details, opened by clicking a bottle on a card or a row in the
 * table: its style (as the colour circle) and country flag, then producer,
 * wine and vintage, grape, drinking window and value. Opened from a bottle,
 * it says where that bottle is and offers what can be done with it: move it,
 * or clear it if CellarTracker has it as drunk.
 *
 * A native modal dialog, so Esc, focus and the backdrop come with it; a
 * click outside it closes it too.
 */
export function WinePopup({
  wine,
  target,
  enPrimeur,
  where,
  onClose,
}: {
  /** Undefined for a wine drunk out of the cellar list: what's known comes from its consumed record. */
  wine: Wine | undefined;
  /** The bottle clicked, when it was a bottle rather than a table row. */
  target?: Target;
  /** When the bottle clicked is en primeur in its account: its expected release, and how to change it. */
  enPrimeur?: { expected: string | null; onSave: (change: EnPrimeurChange) => Promise<void> };
  /** Where all the wine's bottles are, one line per place (see whereLines): shown when opened from a table row. */
  where?: readonly string[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // None when opened from the table on a page with no storage yet.
  const moving = useMovingIfAny();
  const flag = target?.flag;

  // Opened once mounted. No close() on cleanup: taking the element away closes it, and a
  // close() there would fire onClose, which React's double-run of effects in development
  // turns into the pop-up shutting the moment it opens.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const style = wine?.style ?? (flag?.kind === 'drunk' ? flag.drunk.style : '');
  // A case's pop-up gives the case's value, with the bottle's in brackets.
  const caseOf = target?.place.kind === 'bond' && target.place.case !== undefined ? (target.caseCount ?? 6) : undefined;
  const lines = wine ? popupLines(wine, caseOf) : null;
  const place = target?.place;
  const canMove = place && place.kind !== 'bond';
  // A case can be split once it's arrived: not while it's still en primeur.
  const bondCase =
    place?.kind === 'bond' && place.case !== undefined && !enPrimeur ? { bond: place.bond, id: place.case } : null;
  const canClear = flag && place && place.kind !== 'unassigned';

  return (
    <dialog
      ref={dialog}
      className="wine-popup"
      aria-label={wine ? `${lines!.producer} ${lines!.wine}` : (target?.name ?? 'Wine')}
      onClose={onClose}
      // The dialog element itself is only hit outside its content box: that's the backdrop.
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="wine-popup-head">
        <span className="wine-popup-style">
          <span className="pie-swatch round" style={{ background: slotColour({ style }) }} aria-hidden="true" />
          <span className="visually-hidden">{style || 'Style not known'}</span>
          {wine && <Flag country={wine.country} />}
        </span>
        <button type="button" className="wine-popup-close" onClick={onClose} aria-label="Close" title="Close">
          ×
        </button>
      </div>

      {lines ? (
        <>
          <p className="wine-popup-producer">{lines.producer}</p>
          <p className="wine-popup-wine">
            {lines.wine}
            {lines.size && <span className="size-tag">{lines.size}</span>}
          </p>
          <p>{lines.grape}</p>
          <p>{lines.drink}</p>
          <p>{lines.value}</p>
        </>
      ) : (
        <p className="wine-popup-wine">{target?.name ?? 'This wine'} is no longer in the cellar list.</p>
      )}

      {where && (
        <div className="wine-popup-where">
          <p className="tally-label">Where</p>
          {where.length === 0 ? (
            <p className="stat-note">Not placed anywhere yet.</p>
          ) : (
            <ul>
              {where.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {target && moving && (
        <div className="wine-popup-bottle">
          <p className="stat-note">
            {bondCase ? `This case: ${target.caseCount ?? 6} bottles at ` : 'This bottle: '}
            {target.from}
            {flag && (
              <>
                {' · '}
                <strong>{describeFlag(flag)}</strong>
              </>
            )}
          </p>
          {enPrimeur && (
            <EnPrimeurControls
              name={target.name}
              expected={enPrimeur.expected}
              onSave={async (change) => {
                await enPrimeur.onSave(change);
                // Arrived: the wine isn't en primeur any more, so there's nothing left to show here.
                if (change === 'arrived') onClose();
              }}
            />
          )}
          <div className="wine-popup-actions">
            {canMove && (
              <button
                type="button"
                className="popup-button"
                onClick={() => {
                  moving.pick(target);
                  onClose();
                }}
              >
                Move this bottle
              </button>
            )}
            {bondCase && (
              <button
                type="button"
                className="popup-button"
                disabled={moving.busy}
                onClick={() => {
                  void moving.splitCase(bondCase.bond, bondCase.id);
                  onClose();
                }}
              >
                Split into {target.caseCount ?? 6} bottles
              </button>
            )}
            {canClear && (
              <button
                type="button"
                className="popup-button"
                disabled={moving.busy}
                onClick={() => {
                  void moving.remove([place as RemovablePlace]);
                  onClose();
                }}
              >
                {place.kind === 'bond' ? 'Take it out of bond' : 'Clear this slot'}
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

