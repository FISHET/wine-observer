import { useState, type FormEvent } from 'react';

import {
  columnName,
  MAX_COLUMNS,
  MAX_ROWS,
  type Place,
  type Placement,
  type Rack,
  type RackInput,
} from '../storage.ts';
import { COUNTRY_NAMES, labelFlag } from '../countries.ts';
import type { Wine } from '../wine.ts';
import { Flag } from './Flag.tsx';
import { describeFlag, useMoving } from './moving.tsx';
import { describeWine, slotColour, StyleLegend } from './storageDisplay.tsx';

export type SaveRack = (id: string, input: RackInput) => Promise<void>;

/**
 * One rack drawn as its grid: a column per stack, labelled, with position 1
 * at the bottom. A filled slot is coloured by the wine's style, as in the pie
 * on the home page; hovering it names the wine.
 *
 * Every slot is a place to move a bottle to, from this rack or another card
 * (see moving.tsx): an empty slot takes it, a filled one swaps.
 */
export function RackCard({
  rack,
  placements,
  wines,
  onSave,
}: {
  rack: Rack;
  placements: Placement[];
  wines: ReadonlyMap<string, Wine>;
  onSave: SaveRack;
}) {
  const [editing, setEditing] = useState(false);
  const moving = useMoving();

  const bySlot = new Map(placements.map((p) => [`${p.column}|${p.position}`, p]));
  const capacity = rack.columns * rack.rows;

  const slots = [];
  // The grid fills row by row from the top, so start at the highest position.
  for (let position = rack.rows; position >= 1; position--) {
    for (let column = 1; column <= rack.columns; column++) {
      const place: Place = { kind: 'rack', rack: rack.id, column, position };
      const key = `rack|${rack.id}|${column}|${position}`;
      const placement = bySlot.get(`${column}|${position}`);
      const wine = placement && wines.get(placement.wineId);
      const flag = placement && moving.flags.get(placement.wineId);
      // A drunk wine has left the cellar list, so its name comes from the consumed record.
      const name = placement
        ? wine
          ? describeWine(wine)
          : flag?.kind === 'drunk'
            ? flag.drunk.name
            : `iWine ${placement.wineId}`
        : '';
      const from = `${rack.name} · ${columnName(rack, column)} · pos ${position}`;
      // The column is labelled above the grid, so the tooltip needs only the position.
      const label = placement ? `${position} - ${name}${flag ? ` · ${describeFlag(flag)}` : ''}` : `${position} - Free`;
      const isPicked = moving.picked?.key === key;
      const classes = [
        'slot',
        placement && 'filled',
        flag?.kind === 'drunk' && 'drunk',
        placement && (flag?.kind === 'missing' || (!wine && flag?.kind !== 'drunk')) && 'unknown',
        isPicked && 'picked',
        moving.over === key && 'drop-target',
        moving.picked && !isPicked && 'can-drop',
      ].filter(Boolean);

      slots.push(
        <button
          key={key}
          type="button"
          data-move-target
          className={classes.join(' ')}
          style={placement ? { background: slotColour(wine ?? (flag?.kind === 'drunk' ? flag.drunk : undefined)) } : undefined}
          title={label}
          aria-label={`${columnName(rack, column)}, ${label}`}
          aria-pressed={isPicked}
          disabled={moving.busy}
          onClick={() => moving.click({ wineId: placement?.wineId, place, key, filled: !!placement, name, from, flag })}
          {...(placement ? moving.dragFrom({ place, key, name, from, flag }) : {})}
          {...moving.dropOn(place, key)}
        />,
      );
    }
  }

  return (
    <section
      className="rack-card"
      aria-label={rack.name}
      // As wide as its slots need, or its column labels where it has them ("Australia" needs
      // more than a slot), so cards beside it wrap to a new row before the labels get cut short.
      // A flag with a number needs less than a name, but more than a bare slot.
      style={{ flexBasis: `calc(${rack.columns} * ${labelWidth(rack)}rem + 2.2rem)` }}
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

      <div className="rack-scroll">
        <div className="rack-grid" style={{ gridTemplateColumns: `repeat(${rack.columns}, minmax(1.6rem, 1fr))` }}>
          {Array.from({ length: rack.columns }, (_, i) => (
            <span key={i} className="rack-column-label" title={columnName(rack, i + 1)}>
              <ColumnLabel rack={rack} column={i + 1} />
            </span>
          ))}
          {slots}
        </div>
      </div>

      <StyleLegend />
    </section>
  );
}

/**
 * A column's heading: its label, or its number. With flags on, a label that
 * starts with a country is just its flag: "France 1" and "France 2" are both
 * the French flag, as which is which is plain from where they stand (the full
 * label is in the tooltip). Anything else ("Other") stays as written.
 */
function ColumnLabel({ rack, column }: { rack: Rack; column: number }) {
  const label = rack.columnLabels[column - 1] ?? '';
  if (!label) return <>{column}</>;
  const flag = rack.flagLabels ? labelFlag(label) : null;
  if (!flag) return <>{label}</>;
  return (
    <span className="rack-column-flag">
      <Flag country={flag.country} code={flag.code} />
    </span>
  );
}

/** Rem per column the card needs so its labels fit. */
function labelWidth(rack: Rack): number {
  const labels = rack.columnLabels.filter(Boolean);
  if (labels.length === 0) return 2.2;
  // A flag is narrower than a slot; a short word like "Other" needs a little more.
  if (rack.flagLabels && labels.every((l) => labelFlag(l))) return 2.2;
  if (rack.flagLabels && labels.every((l) => labelFlag(l) || l.length <= 5)) return 2.4;
  return 3.6;
}

/** A new rack's starting size: the common 10 by 15 stack rack. */
const NEW_RACK: RackInput = { name: '', columns: 10, rows: 15, columnLabels: [] };

/** The form for a rack's name, size and column labels. */
export function RackEditor({ initial = NEW_RACK, onSave }: { initial?: RackInput; onSave: (input: RackInput) => Promise<void> }) {
  const [name, setName] = useState(initial.name);
  const [columns, setColumns] = useState(initial.columns);
  const [rows, setRows] = useState(initial.rows);
  const [labels, setLabels] = useState<string[]>(initial.columnLabels);
  const [flagLabels, setFlagLabels] = useState(initial.flagLabels ?? false);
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
      await onSave({ name, columns, rows, columnLabels, flagLabels });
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
        <label className="rack-flag-option">
          <input type="checkbox" checked={flagLabels} onChange={(e) => setFlagLabels(e.target.checked)} />
          Show countries as flags (“France 2” shows the French flag)
        </label>
        {Array.from({ length: columns }, (_, i) => {
          const flag = flagLabels ? labelFlag(labels[i] ?? '') : null;
          return (
            <span key={i} className="rack-label-input">
              <input
                aria-label={`Column ${i + 1} label`}
                placeholder={String(i + 1)}
                value={labels[i] ?? ''}
                maxLength={30}
                // Suggests the countries there are flags for, while still taking any label.
                list={flagLabels ? 'rack-countries' : undefined}
                onChange={(e) => {
                  const next = [...labels];
                  next[i] = e.target.value;
                  setLabels(next);
                }}
              />
              {flag && <Flag country={flag.country} code={flag.code} />}
            </span>
          );
        })}
        {flagLabels && (
          <datalist id="rack-countries">
            {COUNTRY_NAMES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        )}
      </fieldset>
      {error && <p className="rack-error">{error}</p>}
      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
