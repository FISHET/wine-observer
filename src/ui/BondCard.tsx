import { useState, type FormEvent, type ReactNode } from 'react';

import { bondLayout, packCases, type BondCase, type BondLayout } from '../bondRows.ts';
import type { Bond, BondPlacement, EnPrimeur } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { describeFlag, useMoving } from './moving.tsx';
import { describeWine, slotColour, StyleLegend } from './storageDisplay.tsx';

export type SaveBond = (id: string, input: { name: string }) => Promise<void>;

/**
 * One bond account, in two sections laid out alike, side by side: the wine
 * held, and en primeur wines (their expected release is on hover, and set,
 * like arrival, in the pop-up). Then the wine held: each case as a single block in the
 * wine's colour, then the odd bottles, six to a row. Names are in the pop-up
 * a click opens, where a case can also be split into its bottles. There are
 * no shelves or slots in bond, and no capacity. Bottles from the Unassigned
 * card can be dropped (or clicked) onto it.
 */
export function BondCard({
  bond,
  placements,
  enPrimeur,
  wines,
  onSave,
}: {
  bond: Bond;
  placements: BondPlacement[];
  /** This account's en primeur wines. */
  enPrimeur: EnPrimeur[];
  wines: ReadonlyMap<string, Wine>;
  onSave: SaveBond;
}) {
  const [editing, setEditing] = useState(false);
  const moving = useMoving();
  const name = (wineId: string) => {
    const wine = wines.get(wineId);
    return wine ? describeWine(wine) : `iWine ${wineId}`;
  };
  // En primeur wines, with when they're expected: shown on hover, and set in the pop-up.
  const expected = new Map(enPrimeur.map((e) => [e.wineId, e.expected]));
  const ep = bondLayout(placements.filter((p) => expected.has(p.wineId)), name);
  const held = bondLayout(placements.filter((p) => !expected.has(p.wineId)), name);
  /** " · expected Spring 2027" for an en primeur wine with a date, for hover text. */
  const due = (wineId: string) => (expected.get(wineId) ? ` · expected ${expected.get(wineId)}` : '');
  const dropKey = `bond|${bond.id}`;
  const takesBottle = moving.picked?.place.kind === 'unassigned';
  const cases = new Set(placements.flatMap((p) => (p.case === undefined ? [] : [p.case]))).size;

  // Counts bottles as they're drawn, so each has a key of its own.
  let drawn = 0;
  const bottle = (wineId: string, key: number) => {
    const wine = wines.get(wineId);
    const flag = moving.flags.get(wineId);
    const name = wine ? describeWine(wine) : flag?.kind === 'drunk' ? flag.drunk.name : `iWine ${wineId}`;
    const pickKey = `bond|${bond.id}|${drawn++}`;
    const label = `${name}${due(wineId)}${flag ? ` · ${describeFlag(flag)}` : ''}`;
    const classes = [
      'slot filled',
      flag?.kind === 'drunk' && 'drunk',
      (flag?.kind === 'missing' || (!wine && flag?.kind !== 'drunk')) && 'unknown',
      moving.picked?.key === pickKey && 'picked',
    ].filter(Boolean);
    // A click opens the pop-up. Bond takes no moves; a flagged bottle can be taken out from there.
    return (
      <button
        key={key}
        type="button"
        data-move-target
        className={classes.join(' ')}
        style={{ background: slotColour(wine ?? (flag?.kind === 'drunk' ? flag.drunk : undefined)) }}
        title={label}
        aria-label={`${bond.name}, ${label}`}
        disabled={moving.busy}
        onClick={() =>
          moving.click({ wineId, place: { kind: 'bond', bond: bond.id, wineId }, key: pickKey, filled: true, name, from: bond.name, flag })
        }
      />
    );
  };

  /** A case, drawn as one block with its bottle count; a click opens its pop-up. */
  const caseBlock = (c: BondCase) => {
    const wine = wines.get(c.wineId);
    const flag = moving.flags.get(c.wineId);
    const label = `${name(c.wineId)} · case of ${c.count}${due(c.wineId)}${flag ? ` · ${describeFlag(flag)}` : ''}`;
    return (
      <button
        key={c.caseId}
        type="button"
        data-move-target
        className={`bond-case${flag?.kind === 'drunk' ? ' drunk' : ''}`}
        style={{
          background: slotColour(wine ?? (flag?.kind === 'drunk' ? flag.drunk : undefined)),
          // Three bottles across, as many rows deep as the case holds: 3 is one row, 6 two, 12 four.
          ['--case-rows' as string]: Math.max(1, Math.ceil(c.count / 3)),
        }}
        title={label}
        aria-label={`${bond.name}, ${label}`}
        disabled={moving.busy}
        onClick={() =>
          moving.click({
            wineId: c.wineId,
            caseCount: c.count,
            place: { kind: 'bond', bond: bond.id, wineId: c.wineId, case: c.caseId },
            key: `case|${bond.id}|${c.caseId}`,
            filled: true,
            name: name(c.wineId),
            from: bond.name,
            flag,
          })
        }
      >
        {c.count}
      </button>
    );
  };

  /**
   * One section of the card, en primeur or held, laid out the same way: its
   * cases side by side, then its odd bottles six to a row.
   */
  const section = (title: string, layout: BondLayout): ReactNode => (
      <div className="bond-section">
        <h3 className="tally-label">{title}</h3>
        {layout.cases.length === 0 && layout.loose.length === 0 && <p className="tally-empty">None</p>}
        {/* As many whole cases and bottles to a row as fit; cases and bottles keep to their own rows. */}
        <div className="bond-fit">
          {/* Columns of cases, packed so a mix of sizes leaves no gaps. */}
          {packCases(layout.cases).map((column) => (
            <div key={column[0]!.caseId} className="bond-stack">
              {column.map(caseBlock)}
            </div>
          ))}
          {layout.loose.length > 0 && (
            <div className="bond-loose">{layout.loose.map((wineId, j) => bottle(wineId, j))}</div>
          )}
        </div>
      </div>
    );

  return (
    <section className="rack-card bond-card" aria-label={`${bond.name}, in bond`}>
      <div className="rack-head">
        <h2 className="card-title">{bond.name}</h2>
        <span className="stat-note">
          In bond · {placements.length} {placements.length === 1 ? 'bottle' : 'bottles'}
          {cases > 0 && ` · ${cases} ${cases === 1 ? 'case' : 'cases'}`}
        </span>
        <button type="button" className="link" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Cancel' : 'Edit'}
        </button>
      </div>

      {editing && (
        <BondEditor
          initial={bond.name}
          onSave={async (input) => {
            await onSave(bond.id, input);
            setEditing(false);
          }}
        />
      )}

      {/* Side by side: each is six bottles (or two cases) wide, so both fit. Always both, empty or not. */}
      {/* An unassigned bottle dragged or clicked here goes into this account, after a question or two. */}
      <div
        className={['bond-sections', moving.over === dropKey && 'drop-target', takesBottle && 'can-drop']
          .filter(Boolean)
          .join(' ')}
        data-move-target
        {...moving.dropOnBond(bond.id, dropKey)}
      >
        {section('Held', held)}
        {section('En primeur', ep)}
      </div>

      <StyleLegend />
    </section>
  );
}

/** The form for a bond account: just its name. */
export function BondEditor({
  initial = '',
  onSave,
}: {
  initial?: string;
  onSave: (input: { name: string }) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({ name });
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="rack-editor" onSubmit={submit}>
      <label>
        Account name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="L&W" />
      </label>
      {error && <p className="rack-error">{error}</p>}
      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
