import { useState, type FormEvent } from 'react';

import {
  formatTemperature,
  MAX_SHELF_CAPACITY,
  MAX_SHELVES,
  MAX_TEMPERATURE,
  MAX_ZONES,
  MIN_TEMPERATURE,
  shelfName,
  type Fridge,
  type FridgeInput,
  type FridgePlacement,
  type Place,
} from '../storage.ts';
import type { Wine } from '../wine.ts';
import { describeFlag, useMoving } from './moving.tsx';
import { describeWine, slotColour, StyleLegend } from './storageDisplay.tsx';

export type SaveFridge = (id: string, input: FridgeInput) => Promise<void>;

/**
 * One fridge, shelf by shelf from the top. A shelf is a bin rather than a row
 * of slots, so its bottles are drawn side by side, grouped by style, and then
 * its free space; hovering a bottle names it.
 *
 * Bottles move to and from shelves like rack slots (see moving.tsx): onto a
 * free space, or anywhere on the shelf, if it has room; onto a bottle to swap.
 */
export function FridgeCard({
  fridge,
  placements,
  wines,
  onSave,
}: {
  fridge: Fridge;
  placements: FridgePlacement[];
  wines: ReadonlyMap<string, Wine>;
  onSave: SaveFridge;
}) {
  const [editing, setEditing] = useState(false);
  const moving = useMoving();
  const capacity = fridge.shelves.reduce((sum, s) => sum + s.capacity, 0);
  const zones = new Map(fridge.zones.map((z) => [z.name, z]));

  const climate = [
    // Only what's been recorded: a zone with no temperature has nothing to say here.
    ...fridge.zones.flatMap((z) => (z.temperature === null ? [] : [`${z.name} ${formatTemperature(z.temperature)}`])),
    ...(fridge.humidity === null ? [] : [`Humidity ${fridge.humidity}%`]),
  ];

  return (
    <section className="rack-card fridge-card" aria-label={fridge.name}>
      <div className="rack-head">
        <h2 className="card-title">{fridge.name}</h2>
        <span className="stat-note">
          {placements.length} of {capacity} bottles · {capacity - placements.length} free
        </span>
        <button type="button" className="link" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Cancel' : 'Edit'}
        </button>
      </div>

      {climate.length > 0 && <p className="fridge-climate">{climate.join(' · ')}</p>}

      {editing && (
        <FridgeEditor
          initial={fridge}
          onSave={async (input) => {
            await onSave(fridge.id, input);
            setEditing(false);
          }}
        />
      )}

      <ol className="shelves">
        {fridge.shelves.map((shelf, i) => {
          const number = i + 1;
          const bottles = placements
            .filter((p) => p.shelf === number)
            .map((p) => ({ placement: p, wine: wines.get(p.wineId) }))
            // Grouped by colour, so a shelf reads as reds, then fizz, and so on.
            .sort((a, b) => slotColour(a.wine).localeCompare(slotColour(b.wine)));
          const zone = shelf.zone === null ? null : zones.get(shelf.zone);
          const shelfPlace: Place = { kind: 'fridge', fridge: fridge.id, shelf: number };
          const shelfKey = `fridge|${fridge.id}|${number}`;
          const from = `${fridge.name} · ${shelfName(fridge, number)}`;
          return (
            <li
              key={number}
              data-move-target
              className="shelf"
              {...moving.dropOn(shelfPlace, shelfKey)}
            >
              <div className="shelf-name">
                {shelfName(fridge, number)}
                {zone && (
                  <span className="shelf-zone">
                    {zone.name}
                    {zone.temperature !== null && ` · ${formatTemperature(zone.temperature)}`}
                  </span>
                )}
              </div>
              <div className="shelf-bottles">
                {bottles.map(({ placement, wine }, j) => {
                  // This bottle in particular: the one to move, or the one to swap with.
                  const place: Place = { ...shelfPlace, wineId: placement.wineId };
                  const key = `${shelfKey}|${j}`;
                  const flag = moving.flags.get(placement.wineId);
                  const name = wine
                    ? describeWine(wine)
                    : flag?.kind === 'drunk'
                      ? flag.drunk.name
                      : `iWine ${placement.wineId}`;
                  const isPicked = moving.picked?.key === key;
                  const classes = [
                    'slot filled',
                    flag?.kind === 'drunk' && 'drunk',
                    (flag?.kind === 'missing' || (!wine && flag?.kind !== 'drunk')) && 'unknown',
                    isPicked && 'picked',
                    moving.over === key && 'drop-target',
                    moving.picked && !isPicked && 'can-drop',
                  ].filter(Boolean);
                  return (
                    <button
                      key={key}
                      type="button"
                      data-move-target
                      className={classes.join(' ')}
                      style={{ background: slotColour(wine ?? (flag?.kind === 'drunk' ? flag.drunk : undefined)) }}
                      title={flag ? `${name} · ${describeFlag(flag)}` : name}
                      aria-label={`${from}, ${name}`}
                      aria-pressed={isPicked}
                      disabled={moving.busy}
                      onClick={() => moving.click({ wineId: placement.wineId, place, key, filled: true, name, from, flag })}
                      {...moving.dragFrom({ place, key, name, from, flag })}
                      {...moving.dropOn(place, key)}
                    />
                  );
                })}
                {Array.from({ length: Math.max(0, shelf.capacity - bottles.length) }, (_, j) => {
                  const key = `${shelfKey}|free-${j}`;
                  // Ringed like a rack slot when a dragged bottle is over it, or over the
                  // shelf row itself, where the first free space is where it would land.
                  const target = moving.over === key || (j === 0 && moving.over === shelfKey);
                  const classes = ['slot', moving.picked && 'can-drop', target && 'drop-target'].filter(Boolean);
                  return (
                    <button
                      key={key}
                      type="button"
                      data-move-target
                      className={classes.join(' ')}
                      title="Free"
                      aria-label={`${from}, free space`}
                      disabled={moving.busy}
                      onClick={() => moving.click({ place: shelfPlace, key, filled: false, name: '', from })}
                      {...moving.dropOn(shelfPlace, key)}
                    />
                  );
                })}
              </div>
              <span className="shelf-count">
                {bottles.length}/{shelf.capacity}
              </span>
            </li>
          );
        })}
      </ol>

      <StyleLegend />
    </section>
  );
}

/** Shelves in the form refer to zones by position, so renaming a zone keeps its shelves. */
type ShelfDraft = { label: string; capacity: number; zone: number | null };
type ZoneDraft = { name: string; temperature: string };

/** A new fridge's starting point: four shelves of seven, no zones. */
const NEW_FRIDGE: FridgeInput = {
  name: '',
  shelves: Array.from({ length: 4 }, () => ({ label: '', capacity: 7, zone: null })),
  zones: [],
  humidity: null,
};

const whole = (value: string, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(Number(value)) || min));

/** The form for a fridge's name, climate and shelves. */
export function FridgeEditor({
  initial = NEW_FRIDGE,
  onSave,
}: {
  initial?: FridgeInput;
  onSave: (input: FridgeInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial.name);
  const [humidity, setHumidity] = useState(initial.humidity === null ? '' : String(initial.humidity));
  const [zones, setZones] = useState<ZoneDraft[]>(
    initial.zones.map((z) => ({ name: z.name, temperature: z.temperature === null ? '' : String(z.temperature) })),
  );
  const [shelves, setShelves] = useState<ShelfDraft[]>(
    initial.shelves.map((s) => ({
      label: s.label,
      capacity: s.capacity,
      zone: s.zone === null ? null : initial.zones.findIndex((z) => z.name === s.zone),
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setShelf = (i: number, change: Partial<ShelfDraft>) =>
    setShelves((all) => all.map((s, j) => (j === i ? { ...s, ...change } : s)));
  const setZone = (i: number, change: Partial<ZoneDraft>) =>
    setZones((all) => all.map((z, j) => (j === i ? { ...z, ...change } : z)));
  const removeZone = (i: number) => {
    setZones((all) => all.filter((_, j) => j !== i));
    // Shelves in the removed zone have none; later zones move up one.
    setShelves((all) =>
      all.map((s) => ({ ...s, zone: s.zone === null || s.zone === i ? null : s.zone > i ? s.zone - 1 : s.zone })),
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name,
        humidity: humidity.trim() === '' ? null : Number(humidity),
        zones: zones.map((z) => ({
          name: z.name.trim(),
          temperature: z.temperature.trim() === '' ? null : Number(z.temperature),
        })),
        shelves: shelves.map((s) => ({
          label: s.label,
          capacity: s.capacity,
          zone: s.zone === null ? null : (zones[s.zone]?.name.trim() ?? null),
        })),
      });
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="rack-editor" onSubmit={submit}>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <label>
        Humidity % (optional)
        <input type="number" min={0} max={100} value={humidity} onChange={(e) => setHumidity(e.target.value)} />
      </label>

      <fieldset className="editor-list">
        <legend>Temperature zones (optional)</legend>
        {zones.map((zone, i) => (
          <div key={i} className="editor-row">
            <input
              aria-label={`Zone ${i + 1} name`}
              placeholder="Upper"
              value={zone.name}
              maxLength={30}
              required
              onChange={(e) => setZone(i, { name: e.target.value })}
            />
            <input
              type="number"
              aria-label={`Zone ${i + 1} temperature, °C`}
              placeholder="°C"
              step={0.5}
              min={MIN_TEMPERATURE}
              max={MAX_TEMPERATURE}
              value={zone.temperature}
              onChange={(e) => setZone(i, { temperature: e.target.value })}
            />
            <span className="editor-unit">°C</span>
            <button type="button" className="link" onClick={() => removeZone(i)}>
              Remove
            </button>
          </div>
        ))}
        {zones.length < MAX_ZONES && (
          <button
            type="button"
            className="link"
            onClick={() => setZones((all) => [...all, { name: '', temperature: '' }])}
          >
            + Add a zone
          </button>
        )}
      </fieldset>

      <fieldset className="editor-list">
        <legend>Shelves, from the top</legend>
        {shelves.map((shelf, i) => (
          <div key={i} className="editor-row">
            <span className="editor-unit">{i + 1}</span>
            <input
              aria-label={`Shelf ${i + 1} label`}
              placeholder={`Shelf ${i + 1}`}
              value={shelf.label}
              maxLength={30}
              onChange={(e) => setShelf(i, { label: e.target.value })}
            />
            <input
              type="number"
              aria-label={`Shelf ${i + 1} capacity`}
              min={1}
              max={MAX_SHELF_CAPACITY}
              value={shelf.capacity}
              onChange={(e) => setShelf(i, { capacity: whole(e.target.value, 1, MAX_SHELF_CAPACITY) })}
            />
            <span className="editor-unit">bottles</span>
            {zones.length > 0 && (
              <select
                aria-label={`Shelf ${i + 1} zone`}
                value={shelf.zone ?? ''}
                onChange={(e) => setShelf(i, { zone: e.target.value === '' ? null : Number(e.target.value) })}
              >
                <option value="">No zone</option>
                {zones.map((zone, j) => (
                  <option key={j} value={j}>
                    {zone.name || `Zone ${j + 1}`}
                  </option>
                ))}
              </select>
            )}
            {shelves.length > 1 && (
              <button
                type="button"
                className="link"
                onClick={() => setShelves((all) => all.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {shelves.length < MAX_SHELVES && (
          <button
            type="button"
            className="link"
            onClick={() => setShelves((all) => [...all, { label: '', capacity: all.at(-1)?.capacity ?? 7, zone: all.at(-1)?.zone ?? null }])}
          >
            + Add a shelf
          </button>
        )}
      </fieldset>

      {error && <p className="rack-error">{error}</p>}
      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
