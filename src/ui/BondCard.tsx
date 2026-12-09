import { useState, type FormEvent, type ReactNode } from 'react';

import { bondRows, CASE_SIZE } from '../bondRows.ts';
import { MAX_EXPECTED_LENGTH, type Bond, type BondPlacement, type EnPrimeur } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { describeFlag, useMoving } from './moving.tsx';
import { describeWine, slotColour, StyleLegend } from './storageDisplay.tsx';

export type SaveBond = (id: string, input: { name: string }) => Promise<void>;
/** Sets an en primeur wine's expected release (null when not known), or with `arrived`, clears the mark. */
export type SaveEnPrimeur = (bondId: string, wineId: string, change: { expected: string | null } | 'arrived') => Promise<void>;

/**
 * One bond account. En primeur wines come first, one row each with their
 * expected release. Then the bottles held, as rows of six: each full case of a
 * wine has a row of its own, named, at the top; the odd bottles follow, six to
 * a row, named on hover. There are no shelves or slots in bond, and no
 * capacity.
 */
export function BondCard({
  bond,
  placements,
  enPrimeur,
  wines,
  onSave,
  onEnPrimeur,
}: {
  bond: Bond;
  placements: BondPlacement[];
  /** This account's en primeur wines. */
  enPrimeur: EnPrimeur[];
  wines: ReadonlyMap<string, Wine>;
  onSave: SaveBond;
  onEnPrimeur: SaveEnPrimeur;
}) {
  const [editing, setEditing] = useState(false);
  const moving = useMoving();
  const name = (wineId: string) => {
    const wine = wines.get(wineId);
    return wine ? describeWine(wine) : `iWine ${wineId}`;
  };
  const isEp = new Set(enPrimeur.map((e) => e.wineId));
  const epWines = [...enPrimeur].sort((a, b) => name(a.wineId).localeCompare(name(b.wineId)));
  const rows = bondRows(placements.filter((p) => !isEp.has(p.wineId)), name);
  const cases = rows.filter((r) => r.kind === 'case').length;

  // Counts bottles as they're drawn, so each flagged one has a key of its own.
  let drawn = 0;
  const bottle = (wineId: string, key: number) => {
    const wine = wines.get(wineId);
    const flag = moving.flags.get(wineId);
    const name = wine ? describeWine(wine) : flag?.kind === 'drunk' ? flag.drunk.name : `iWine ${wineId}`;
    const pickKey = `bond|${bond.id}|${drawn++}`;
    const classes = [
      'slot filled',
      flag?.kind === 'drunk' && 'drunk',
      !wine && flag?.kind !== 'drunk' && 'unknown',
      moving.picked?.key === pickKey && 'picked',
    ].filter(Boolean);
    if (!flag) {
      return <span key={key} className={classes.join(' ')} style={{ background: slotColour(wine) }} title={name} />;
    }
    // Only a flagged bottle in bond can be picked up, and only to be taken out: bond takes no moves.
    return (
      <button
        key={key}
        type="button"
        data-move-target
        className={classes.join(' ')}
        style={{ background: slotColour(wine ?? (flag?.kind === 'drunk' ? flag.drunk : undefined)) }}
        title={`${name} · ${describeFlag(flag)}`}
        aria-label={`${bond.name}, ${name}, ${describeFlag(flag)}`}
        disabled={moving.busy}
        onClick={() =>
          moving.click({ place: { kind: 'bond', bond: bond.id, wineId }, key: pickKey, filled: true, name, from: bond.name, flag })
        }
      />
    );
  };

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

      {placements.length === 0 && <p className="tally-empty">Nothing in this account yet.</p>}

      {epWines.length > 0 && (
        <div className="bond-section">
          <h3 className="tally-label">En primeur</h3>
          <ol className="bond-rows">
            {epWines.map((entry) => (
              <EnPrimeurRow
                key={entry.wineId}
                name={name(entry.wineId)}
                bottles={placements
                  .filter((p) => p.wineId === entry.wineId)
                  .map((p, j) => bottle(p.wineId, j))}
                expected={entry.expected}
                onSave={(change) => onEnPrimeur(bond.id, entry.wineId, change)}
              />
            ))}
          </ol>
        </div>
      )}

      {rows.length > 0 && (
        <div className="bond-section">
          <h3 className="tally-label">Held</h3>
          <ol className="bond-rows">
          {rows.map((row, i) =>
            row.kind === 'case' ? (
              <li key={i} className="bond-row">
                <span className="bond-bottles">
                  {Array.from({ length: CASE_SIZE }, (_, j) => bottle(row.wineId, j))}
                </span>
                <span className="bond-case-name" title={name(row.wineId)}>
                  {name(row.wineId)}
                </span>
              </li>
            ) : (
              <li key={i} className="bond-row">
                <span className="bond-bottles">{row.wineIds.map((wineId, j) => bottle(wineId, j))}</span>
              </li>
            ),
          )}
          </ol>
        </div>
      )}

      <StyleLegend />
    </section>
  );
}

/**
 * One en primeur wine: its bottles, its name, and when it's expected, which
 * can be added or changed in place. "Arrived" turns it into an ordinary
 * bottle held in the account.
 */
function EnPrimeurRow({
  name,
  bottles,
  expected,
  onSave,
}: {
  name: string;
  bottles: ReactNode[];
  expected: string | null;
  onSave: (change: { expected: string | null } | 'arrived') => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (change: { expected: string | null } | 'arrived') => {
    setSaving(true);
    setError(null);
    try {
      await onSave(change);
      setDraft(null);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="bond-row ep-row">
      <span className="bond-bottles">{bottles}</span>
      <span className="ep-detail">
        <span className="bond-case-name">{name}</span>
        {draft === null ? (
          <span className="ep-expected">
            {expected ? `Expected ${expected}` : 'Release not known'}
            {' · '}
            <button type="button" className="link" onClick={() => setDraft(expected ?? '')} disabled={saving}>
              {expected ? 'Change' : 'Add date'}
            </button>
            {' · '}
            <button type="button" className="link" onClick={() => void save('arrived')} disabled={saving}>
              Arrived
            </button>
          </span>
        ) : (
          <form
            className="ep-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              void save({ expected: draft.trim() === '' ? null : draft });
            }}
          >
            <input
              aria-label={`Expected release of ${name}`}
              placeholder="Spring 2027"
              value={draft}
              maxLength={MAX_EXPECTED_LENGTH}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="link" disabled={saving}>
              Save
            </button>
            <button type="button" className="link" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </form>
        )}
        {error && <span className="rack-error">{error}</span>}
      </span>
    </li>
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
