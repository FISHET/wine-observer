import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';

import {
  columnName,
  MAX_COLUMNS,
  MAX_ROWS,
  type Placement,
  type Rack,
  type RackInput,
  type Slot,
} from '../storage.ts';
import type { Wine } from '../wine.ts';
import { describeWine, slotColour, StyleLegend } from './storageDisplay.tsx';

export type SaveRack = (id: string, input: RackInput) => Promise<void>;
export type MoveInRack = (rackId: string, from: Slot, to: Slot) => Promise<void>;

const sameSlot = (a: Slot | null, b: Slot) => a !== null && a.column === b.column && a.position === b.position;

/** The drag carries the starting slot, so a drop knows where the bottle came from. */
const DRAG_TYPE = 'application/x-wine-slot';

/**
 * One rack drawn as its grid: a column per stack, labelled, with position 1
 * at the bottom. A filled slot is coloured by the wine's style, as in the pie
 * on the home page; hovering it names the wine.
 *
 * A bottle moves within the rack by dragging it to another slot, or by
 * clicking it and then clicking where it should go (which also works on a
 * touch screen). An empty destination takes the bottle; a filled one swaps.
 */
export function RackCard({
  rack,
  placements,
  wines,
  onSave,
  onMove,
}: {
  rack: Rack;
  placements: Placement[];
  wines: ReadonlyMap<string, Wine>;
  onSave: SaveRack;
  onMove: MoveInRack;
}) {
  const [editing, setEditing] = useState(false);
  /** The bottle clicked to move, waiting for its destination. */
  const [picked, setPicked] = useState<Slot | null>(null);
  /** The slot a dragged bottle is over, to show where it would land. */
  const [dropTarget, setDropTarget] = useState<Slot | null>(null);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bySlot = new Map(placements.map((p) => [`${p.column}|${p.position}`, p]));
  const capacity = rack.columns * rack.rows;
  const nameAt = (slot: Slot) => {
    const placement = bySlot.get(`${slot.column}|${slot.position}`);
    const wine = placement && wines.get(placement.wineId);
    return wine ? describeWine(wine) : placement ? `iWine ${placement.wineId}` : null;
  };

  const gridRef = useRef<HTMLDivElement>(null);

  // Escape, or a click anywhere outside the grid, puts a picked bottle back down.
  useEffect(() => {
    if (!picked) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPicked(null);
    const onClick = (event: MouseEvent) => {
      if (!gridRef.current?.contains(event.target as Node)) setPicked(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [picked]);

  const move = async (from: Slot, to: Slot) => {
    setPicked(null);
    setDropTarget(null);
    if (sameSlot(from, to)) return;
    setMoving(true);
    setError(null);
    try {
      await onMove(rack.id, from, to);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setMoving(false);
    }
  };

  const click = (slot: Slot, filled: boolean) => {
    if (moving) return;
    if (picked) {
      if (sameSlot(picked, slot)) setPicked(null);
      else void move(picked, slot);
    } else if (filled) {
      setPicked(slot);
      setError(null);
    }
  };

  const drop = (slot: Slot) => (event: DragEvent) => {
    event.preventDefault();
    const from = JSON.parse(event.dataTransfer.getData(DRAG_TYPE) || 'null') as Slot | null;
    if (from) void move(from, slot);
  };

  const slots = [];
  // The grid fills row by row from the top, so start at the highest position.
  for (let position = rack.rows; position >= 1; position--) {
    for (let column = 1; column <= rack.columns; column++) {
      const slot = { column, position };
      const placement = bySlot.get(`${column}|${position}`);
      const wine = placement && wines.get(placement.wineId);
      // The column is labelled above the grid, so the tooltip needs only the position.
      const label = placement
        ? `${position} - ${wine ? describeWine(wine) : `Not in stock (iWine ${placement.wineId})`}`
        : `${position} - Free`;
      const classes = [
        'slot',
        placement && 'filled',
        placement && !wine && 'unknown',
        sameSlot(picked, slot) && 'picked',
        sameSlot(dropTarget, slot) && 'drop-target',
        picked && !sameSlot(picked, slot) && 'can-drop',
      ].filter(Boolean);

      slots.push(
        <button
          key={`${column}|${position}`}
          type="button"
          className={classes.join(' ')}
          style={placement ? { background: slotColour(wine) } : undefined}
          title={label}
          aria-label={`${columnName(rack, column)}, ${label}`}
          aria-pressed={sameSlot(picked, slot)}
          disabled={moving}
          onClick={() => click(slot, !!placement)}
          draggable={!!placement && !moving}
          onDragStart={(event) => {
            event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(slot));
            event.dataTransfer.effectAllowed = 'move';
            setPicked(null);
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            if (!sameSlot(dropTarget, slot)) setDropTarget(slot);
          }}
          onDragLeave={() => setDropTarget((t) => (sameSlot(t, slot) ? null : t))}
          onDragEnd={() => setDropTarget(null)}
          onDrop={drop(slot)}
        />,
      );
    }
  }

  const pickedName = picked && nameAt(picked);

  return (
    <section
      className="rack-card"
      aria-label={rack.name}
      // As wide as its slots need, or its column labels where it has them ("Australia" needs
      // more than a slot), so cards beside it wrap to a new row before the labels get cut short.
      style={{ flexBasis: `calc(${rack.columns} * ${rack.columnLabels.some(Boolean) ? 3.6 : 2.2}rem + 2.2rem)` }}
    >
      <div className="rack-head">
        <h2 className="card-title">{rack.name}</h2>
        <span className="stat-note">
          {placements.length} of {capacity} slots filled · {capacity - placements.length} free
        </span>
        <button type="button" className="link" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Cancel' : 'Edit'}
        </button>
      </div>

      {editing && (
        <RackEditor
          initial={rack}
          onSave={async (input) => {
            await onSave(rack.id, input);
            setEditing(false);
          }}
        />
      )}

      <p className={`rack-hint${error ? ' rack-error' : ''}`} aria-live="polite">
        {error ??
          (moving
            ? 'Moving…'
            : picked
              ? `Moving ${pickedName} from ${columnName(rack, picked.column)}, pos ${picked.position}. ` +
                'Click where it should go (a filled slot swaps), or press Esc to cancel.'
              : 'Drag a bottle to another slot, or click it and then click where it should go.')}
      </p>

      <div className="rack-scroll">
        <div ref={gridRef} className="rack-grid" style={{ gridTemplateColumns: `repeat(${rack.columns}, minmax(1.6rem, 1fr))` }}>
          {Array.from({ length: rack.columns }, (_, i) => (
            <span key={i} className="rack-column-label" title={columnName(rack, i + 1)}>
              {rack.columnLabels[i] || i + 1}
            </span>
          ))}
          {slots}
        </div>
      </div>

      <StyleLegend />
    </section>
  );
}

/** A new rack's starting size: the common 10 by 15 stack rack. */
const NEW_RACK: RackInput = { name: '', columns: 10, rows: 15, columnLabels: [] };

/** The form for a rack's name, size and column labels. */
export function RackEditor({ initial = NEW_RACK, onSave }: { initial?: RackInput; onSave: (input: RackInput) => Promise<void> }) {
  const [name, setName] = useState(initial.name);
  const [columns, setColumns] = useState(initial.columns);
  const [rows, setRows] = useState(initial.rows);
  const [labels, setLabels] = useState<string[]>(initial.columnLabels);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const columnLabels = Array.from({ length: columns }, (_, i) => labels[i] ?? '');
      // Trailing blanks add nothing to the file.
      while (columnLabels.length > 0 && columnLabels.at(-1)!.trim() === '') columnLabels.pop();
      await onSave({ name, columns, rows, columnLabels });
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const whole = (value: string, max: number) => Math.max(1, Math.min(max, Math.round(Number(value)) || 1));

  return (
    <form className="rack-editor" onSubmit={submit}>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <label>
        Columns
        <input
          type="number"
          min={1}
          max={MAX_COLUMNS}
          value={columns}
          onChange={(e) => setColumns(whole(e.target.value, MAX_COLUMNS))}
        />
      </label>
      <label>
        Positions per column
        <input type="number" min={1} max={MAX_ROWS} value={rows} onChange={(e) => setRows(whole(e.target.value, MAX_ROWS))} />
      </label>
      <fieldset>
        <legend>Column labels (optional)</legend>
        {Array.from({ length: columns }, (_, i) => (
          <input
            key={i}
            aria-label={`Column ${i + 1} label`}
            placeholder={String(i + 1)}
            value={labels[i] ?? ''}
            maxLength={30}
            onChange={(e) => {
              const next = [...labels];
              next[i] = e.target.value;
              setLabels(next);
            }}
          />
        ))}
      </fieldset>
      {error && <p className="rack-error">{error}</p>}
      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
