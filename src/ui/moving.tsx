/**
 * Moving bottles between rack slots and fridge shelves, on any card of the
 * Cellar page: a bottle is dragged, or clicked and then its destination
 * clicked. The picked-up bottle lives here, above the cards, so it can be
 * put down on another card. Bond cards take no part: wine isn't moved in or
 * out of bond this way.
 */
import { createContext, useContext, useEffect, useState, type DragEvent, type ReactNode } from 'react';

import type { Place } from '../storage.ts';

/** The drag carries where the bottle came from, so a drop knows what to move. */
const DRAG_TYPE = 'application/x-wine-place';

/** A bottle picked up to move. `key` tells apart identical bottles on one shelf. */
export type Picked = { place: Place; key: string; name: string; from: string };

type Moving = {
  picked: Picked | null;
  busy: boolean;
  error: string | null;
  /** A click on a bottle or a place: picks it up, puts the picked one down there, or cancels. */
  click: (target: { place: Place; key: string; filled: boolean; name: string; from: string }) => void;
  /** Props that make an element a drag source for `bottle`. */
  dragFrom: (bottle: Picked) => {
    draggable: boolean;
    onDragStart: (event: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** Props that make an element a drop target for `place`; `over` says whether a drag is above it. */
  dropOn: (place: Place, key: string) => {
    onDragOver: (event: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (event: DragEvent) => void;
  };
  /** The key of the target a dragged bottle is over. */
  over: string | null;
};

const MovingContext = createContext<Moving | null>(null);

export function useMoving(): Moving {
  const moving = useContext(MovingContext);
  if (!moving) throw new Error('useMoving needs a MovingProvider');
  return moving;
}

/** Holds the picked-up bottle for every card inside it, and sends each move. */
export function MovingProvider({
  onMove,
  children,
}: {
  onMove: (from: Place, to: Place) => Promise<void>;
  children: ReactNode;
}) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Escape, or a click anywhere that isn't a bottle or a place, puts a picked bottle back down.
  useEffect(() => {
    if (!picked) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPicked(null);
    const onClick = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.('[data-move-target]')) setPicked(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [picked]);

  const move = async (from: Place, to: Place) => {
    setPicked(null);
    setOver(null);
    setBusy(true);
    setError(null);
    try {
      await onMove(from, to);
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
    over,
    click: (target) => {
      if (busy) return;
      if (picked) {
        if (picked.key === target.key) setPicked(null);
        else void move(picked.place, target.place);
      } else if (target.filled) {
        setPicked({ place: target.place, key: target.key, name: target.name, from: target.from });
        setError(null);
      }
    },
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
        const from = JSON.parse(event.dataTransfer.getData(DRAG_TYPE) || 'null') as Place | null;
        if (from) void move(from, place);
        else setOver(null);
      },
    }),
  };

  return <MovingContext.Provider value={value}>{children}</MovingContext.Provider>;
}

/** What's happening, for the line above the cards: the bottle in hand, a save, or what went wrong. */
export function MovingStatus() {
  const { picked, busy, error } = useMoving();
  return (
    <p className={`rack-hint moving-status${error ? ' rack-error' : ''}`} aria-live="polite">
      {error ??
        (busy
          ? 'Moving…'
          : picked
            ? `Moving ${picked.name} from ${picked.from}. Click a free slot or shelf, or a bottle to swap with. ` +
              'Esc cancels.'
            : 'Drag a bottle to another slot or shelf, on any rack or fridge, or click it and then click where it ' +
              'should go. Dropping on a bottle swaps the two.')}
    </p>
  );
}
