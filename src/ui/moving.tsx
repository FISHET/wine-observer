/**
 * Moving bottles between rack slots and fridge shelves, on any card of the
 * Cellar page: a bottle is dragged, or clicked and then its destination
 * clicked. The picked-up bottle lives here, above the cards, so it can be
 * put down on another card. Bond cards take only bottles from the
 * Unassigned card, which ask how they go in (see BondAddDialog); nothing is
 * moved out of bond this way.
 *
 * Also here: which placed bottles are flagged, as drunk (CellarTracker's
 * Consumed table has them) or missing (gone from stock with no record), and
 * clearing them. Picking up a flagged bottle offers "Clear this slot"; a
 * flagged bottle in bond can be picked up for that alone.
 */
import { createContext, useContext, useEffect, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import type { Drunk, MoveFrom, Place, RemovablePlace } from '../storage.ts';

/** The drag carries where the bottle came from, so a drop knows what to move. */
const DRAG_TYPE = 'application/x-wine-place';

/** Why a placed bottle is flagged. */
export type Flag = { kind: 'drunk'; drunk: Drunk } | { kind: 'missing' };

/** "8 Dec 2026". */
export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "drunk 8 Dec 2026", or what's wrong: for tooltips and the status line. */
export function describeFlag(flag: Flag): string {
  if (flag.kind === 'missing') return 'not in stock, and not in CellarTracker’s consumed list';
  return flag.drunk.lastDate ? `drunk ${shortDate(flag.drunk.lastDate)}` : 'drunk';
}

/** Anywhere a bottle can be picked up from: storage, or the unassigned card. */
type PickPlace = RemovablePlace | { kind: 'unassigned'; wineId: string };

/** A bottle picked up. `key` tells apart identical bottles on one shelf. */
export type Picked = {
  place: PickPlace;
  key: string;
  name: string;
  from: string;
  flag?: Flag;
};

/** A bottle or place that was clicked; `wineId` names the bottle's wine (none for an empty place). */
export type Target = {
  wineId?: string;
  /** For a case in bond: how many bottles it holds. */
  caseCount?: number;
  place: PickPlace;
  key: string; filled: boolean; name: string; from: string; flag?: Flag };

type Moving = {
  picked: Picked | null;
  busy: boolean;
  error: string | null;
  /** Flagged wines, by iWine. */
  flags: ReadonlyMap<string, Flag>;
  /**
   * A click on a bottle or a place: with a bottle in hand, puts it down there
   * (or cancels); otherwise a bottle opens its pop-up, where Move picks it up.
   */
  click: (target: Target) => void;
  /** Picks a bottle up to move, as the pop-up's Move button does. */
  pick: (target: Target) => void;
  /** Takes bottles out of storage; used to clear drunk ones. */
  remove: (places: RemovablePlace[]) => Promise<void>;
  /** Splits a case in bond into its bottles. */
  splitCase: (bondId: string, caseId: string) => Promise<void>;
  /** Props that make an element a drag source for `bottle`. */
  dragFrom: (bottle: Picked) => {
    draggable: boolean;
    onDragStart: (event: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** Props that make a bond card take unassigned bottles, dragged or clicked. */
  dropOnBond: (bondId: string, key: string) => {
    onDragOver: (event: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (event: DragEvent) => void;
    onClick: (event: ReactMouseEvent) => void;
  };
  /** Props that make an element a drop target for `place`. */
  dropOn: (place: Place, key: string) => {
    onDragOver: (event: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (event: DragEvent) => void;
  };
  /** The key of the target a dragged bottle is over. */
  over: string | null;
};

const MovingContext = createContext<Moving | null>(null);

/** The move context, or null outside one. */
export function useMovingIfAny(): Moving | null {
  return useContext(MovingContext);
}

export function useMoving(): Moving {
  const moving = useContext(MovingContext);
  if (!moving) throw new Error('useMoving needs a MovingProvider');
  return moving;
}

/** Holds the picked-up bottle for every card inside it, and sends each move or removal. */
export function MovingProvider({
  flags,
  onInspect,
  onMove,
  onRemove,
  onSplitCase,
  onAddToBond,
  children,
}: {
  flags: ReadonlyMap<string, Flag>;
  /** Opens the pop-up for a clicked bottle. */
  onInspect: (target: Target) => void;
  onMove: (from: MoveFrom, to: Place) => Promise<void>;
  onRemove: (places: RemovablePlace[]) => Promise<void>;
  onSplitCase: (bondId: string, caseId: string) => Promise<void>;
  /** An unassigned wine put down on a bond account: asks how it goes in. */
  onAddToBond: (wineId: string, bondId: string) => void;
  children: ReactNode;
}) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Escape, or a click anywhere that isn't a bottle or a place (or the status line's buttons),
  // puts a picked bottle back down.
  useEffect(() => {
    if (!picked) return;
    // React runs this effect before the click that picked the bottle has finished bubbling,
    // so that same click would reach the listener below and put the bottle straight back
    // down: it's what broke the pop-up's "Move this bottle". Only later clicks count.
    const pickedAt = performance.now();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPicked(null);
    const onClick = (event: MouseEvent) => {
      if (event.timeStamp <= pickedAt) return;
      if (!(event.target as Element).closest?.('[data-move-target]')) setPicked(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [picked]);

  const run = async (send: () => Promise<void>) => {
    setPicked(null);
    setOver(null);
    setBusy(true);
    setError(null);
    try {
      await send();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const value: Moving = {
    picked,
    busy,
    error,
    flags,
    over,
    click: (target) => {
      if (busy) return;
      if (picked) {
        // A bottle in bond can only be cleared, not moved; and nothing goes back to the unassigned
        // card by clicking. Either of those just puts the bottle down.
        const to = target.place;
        if (picked.place.kind === 'unassigned' && to.kind === 'bond') {
          setPicked(null);
          onAddToBond(picked.place.wineId, to.bond);
        } else if (picked.key === target.key || picked.place.kind === 'bond' || to.kind === 'bond' || to.kind === 'unassigned') {
          setPicked(null);
        } else void run(() => onMove(picked.place as MoveFrom, to));
      } else if (target.filled) {
        onInspect(target);
      }
    },
    pick: (target) => {
      setPicked(target);
      setError(null);
    },
    remove: (places) => run(() => onRemove(places)),
    splitCase: (bondId, caseId) => run(() => onSplitCase(bondId, caseId)),
    dragFrom: (bottle) => ({
      draggable: !busy,
      onDragStart: (event) => {
        event.stopPropagation();
        event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(bottle.place));
        event.dataTransfer.effectAllowed = 'move';
        setPicked(null);
        setError(null);
      },
      // A drag let go anywhere but a target leaves no ring behind.
      onDragEnd: () => setOver(null),
    }),
    dropOnBond: (bondId, key) => ({
      onDragOver: (event) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over !== key) setOver(key);
      },
      onDragLeave: () => setOver((current) => (current === key ? null : current)),
      onDrop: (event) => {
        event.preventDefault();
        setOver(null);
        const from = JSON.parse(event.dataTransfer.getData(DRAG_TYPE) || 'null') as MoveFrom | null;
        if (from?.kind === 'unassigned') onAddToBond(from.wineId, bondId);
        else if (from) setError('Only bottles from Unassigned go into bond here, for now.');
      },
      // Clicks on the card's own bottles and cases come through click(), so only the space between counts.
      onClick: (event) => {
        if (picked?.place.kind !== 'unassigned') return;
        if ((event.target as Element).closest('.slot, .bond-case')) return;
        const wineId = picked.place.wineId;
        setPicked(null);
        onAddToBond(wineId, bondId);
      },
    }),
    dropOn: (place, key) => ({
      onDragOver: (event) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        // The innermost target wins: a bottle on a shelf, rather than the shelf around it.
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
        if (over !== key) setOver(key);
      },
      onDragLeave: () => setOver((current) => (current === key ? null : current)),
      onDrop: (event) => {
        event.preventDefault();
        event.stopPropagation();
        const from = JSON.parse(event.dataTransfer.getData(DRAG_TYPE) || 'null') as MoveFrom | null;
        if (from) void run(() => onMove(from, place));
        else setOver(null);
      },
    }),
  };

  return <MovingContext.Provider value={value}>{children}</MovingContext.Provider>;
}

/** How to move bottles, for the Cellar page's help tooltip. */
export const MOVE_HELP =
  'Drag a bottle to another slot or shelf, on any rack or fridge, or click it and then click where it should go. ' +
  'Dropping on a bottle swaps the two.';

/**
 * What's happening, for the line above the cards: the bottle in hand, a save,
 * or what went wrong. Empty (but still a live region) when nothing is moving;
 * the how-to is in the help tooltip by "Show in bond".
 */
export function MovingStatus() {
  const { picked, busy, error, remove } = useMoving();
  if (error) return <p className="rack-hint moving-status rack-error" aria-live="polite">{error}</p>;
  if (busy) return <p className="rack-hint moving-status" aria-live="polite">Saving…</p>;
  if (!picked) return <p className="rack-hint moving-status" aria-live="polite" />;

  const inBond = picked.place.kind === 'bond';
  return (
    <p className="rack-hint moving-status" aria-live="polite">
      {picked.flag ? (
        <>
          {picked.name}, {picked.from}: <strong>{describeFlag(picked.flag)}</strong>.{' '}
          <button type="button" className="link" data-move-target onClick={() => void remove([picked.place as RemovablePlace])}>
            {inBond ? 'Take it out of bond' : 'Clear this slot'}
          </button>
          {inBond ? ', or press Esc.' : ', or click where it should go instead. Esc cancels.'}
        </>
      ) : (
        <>
          Moving {picked.name} from {picked.from}. Click a free slot or shelf, or a bottle to swap with
          {picked.place.kind === 'unassigned' && ', or a bond account to put it in bond'}. Esc cancels.
        </>
      )}
    </p>
  );
}
