import { useEffect, useMemo, useState } from 'react';

import type { Cellar } from '../api.ts';
import { columns } from '../columns.ts';
import { locationColumn } from '../locationColumn.ts';
import { CELLAR_TABLES } from '../pageTables.ts';
import {
  bondTotals,
  onlyInBond,
  standingProblems,
  unassignedBottles,
  type FridgeInput,
  type MoveFrom,
  type Place,
  type RackInput,
  type RemovablePlace,
  type Storage,
} from '../storage.ts';
import { newUnassigned, seenAll, trimSeen, type Seen } from '../unassignedSeen.ts';
import type { Wine } from '../wine.ts';
import { BondAddDialog, type BondAdd } from './BondAddDialog.tsx';
import { BondCard, BondEditor } from './BondCard.tsx';
import { CollectionCard } from './CollectionCard.tsx';
import { DataTable } from './DataTable.tsx';
import { FridgeCard, FridgeEditor } from './FridgeCard.tsx';
import { DrunkNotice, flagsOf } from './DrunkNotice.tsx';
import { MovingProvider, MovingStatus, type Target } from './moving.tsx';
import { RackCard, RackEditor } from './RackCard.tsx';
import { SyncedLayout } from './SyncedLayout.tsx';
import { UNASSIGNED_ID, UnassignedCard } from './UnassignedCard.tsx';
import { WinePopup } from './WinePopup.tsx';
import { Notice } from './Notice.tsx';
import { useSynced } from './useSynced.ts';

/** Sends a change to storage and returns the storage as the server now has it. */
async function sendStorage(method: 'PUT' | 'POST' | 'DELETE', path: string, input?: unknown): Promise<Storage> {
  const response = await fetch(`/api/storage/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
  const body = (await response.json().catch(() => null)) as (Storage & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? `Saving failed: ${response.status}`);
  return body;
}

const putUnit = (kind: 'racks' | 'fridges' | 'bonds', id: string, input: RackInput | FridgeInput | { name: string }) =>
  sendStorage('PUT', `${kind}/${encodeURIComponent(id)}`, input);

/** Whether bond is shown, remembered in this browser; off when nothing is stored. */
const SHOW_BOND_KEY = 'cellar.showBond';

function readShowBond(): boolean {
  try {
    return localStorage.getItem(SHOW_BOND_KEY) === '1';
  } catch {
    return false;
  }
}

/** The unassigned bottles this browser has already been told about. */
const SEEN_UNASSIGNED_KEY = 'cellar.seenUnassigned';

function readSeen(): Seen {
  try {
    return JSON.parse(localStorage.getItem(SEEN_UNASSIGNED_KEY) ?? '{}') as Seen;
  } catch {
    return {};
  }
}

function writeSeen(seen: Seen): void {
  try {
    localStorage.setItem(SEEN_UNASSIGNED_KEY, JSON.stringify(seen));
  } catch {
    // Storage blocked: new bottles are announced again on the next visit.
  }
}

export function CellarPage() {
  const state = useSynced<Cellar>('/api/cellar', '/api/sync');
  const cellar = state.page;
  const counts = cellar?.totals;

  // A save returns the new storage; it stands in for the page's copy until the next load.
  const [saved, setSaved] = useState<Storage | null>(null);
  const storage = saved ?? cellar?.storage ?? null;
  const [adding, setAdding] = useState<'rack' | 'fridge' | 'bond account' | null>(null);

  const saveRack = async (id: string, input: RackInput) => setSaved(await putUnit('racks', id, input));
  const saveFridge = async (id: string, input: FridgeInput) => setSaved(await putUnit('fridges', id, input));
  const saveBond = async (id: string, input: { name: string }) => setSaved(await putUnit('bonds', id, input));
  const saveEnPrimeur = async (bondId: string, wineId: string, change: { expected: string | null } | 'arrived') => {
    const path = `bonds/${encodeURIComponent(bondId)}/en-primeur/${encodeURIComponent(wineId)}`;
    setSaved(await (change === 'arrived' ? sendStorage('DELETE', path) : sendStorage('PUT', path, change)));
  };
  const moveBottle = async (from: MoveFrom, to: Place) => setSaved(await sendStorage('POST', 'move', { from, to }));
  const removeBottles = async (places: RemovablePlace[]) => setSaved(await sendStorage('POST', 'remove', { places }));
  const splitCase = async (bondId: string, caseId: string) =>
    setSaved(await sendStorage('POST', `bonds/${encodeURIComponent(bondId)}/cases/${encodeURIComponent(caseId)}/split`));
  const addToBond = async (bondId: string, add: BondAdd) =>
    setSaved(await sendStorage('POST', `bonds/${encodeURIComponent(bondId)}/add`, add));
  /** An unassigned wine put down on a bond account, being asked how it goes in. */
  const [bondAdd, setBondAdd] = useState<{ wineId: string; bondId: string } | null>(null);
  const newId = (kind: string) => `${kind}-${Date.now().toString(36)}`;

  const wines = useMemo(() => new Map<string, Wine>(cellar?.wines.map((w) => [w.id, w]) ?? []), [cellar]);
  const hasStorage = !!storage && storage.racks.length + storage.fridges.length + storage.bonds.length > 0;
  const tableColumns = useMemo(
    () => (storage && hasStorage ? [...columns, locationColumn(storage)] : columns),
    [storage, hasStorage],
  );

  // As the server found them, less any already cleared on this page since.
  const problems = useMemo(
    () => (storage ? standingProblems(cellar?.storageProblems ?? [], storage) : []),
    [cellar, storage],
  );
  const flags = useMemo(() => flagsOf(problems), [problems]);

  /** The wine whose pop-up is open, and the bottle clicked to open it, if it was a bottle. */
  const [popup, setPopup] = useState<{ wineId: string; wine?: Wine; target?: Target } | null>(null);
  const inspect = (target: Target) => target.wineId && setPopup({ wineId: target.wineId, target });
  // A bond bottle that's en primeur gets its release date and Arrived in the pop-up.
  const popupPlace = popup?.target?.place;
  const popupEp =
    popupPlace?.kind === 'bond'
      ? storage?.enPrimeur.find((e) => e.bond === popupPlace.bond && e.wineId === popupPlace.wineId)
      : undefined;
  const popupElement = popup && (
    <WinePopup
      wine={popup.wine ?? wines.get(popup.wineId)}
      target={popup.target}
      enPrimeur={
        popupEp && {
          expected: popupEp.expected,
          onSave: (change) => saveEnPrimeur(popupEp.bond, popupEp.wineId, change),
        }
      }
      onClose={() => setPopup(null)}
    />
  );
  // Bottles in stock with no place yet; worked out here, so a move updates it at once.
  const unassigned = useMemo(
    () => (storage && cellar ? unassignedBottles(storage, cellar.wines) : []),
    [storage, cellar],
  );

  // Which of them are new since this browser last looked, for the notice at the top.
  const [seen, setSeen] = useState(readSeen);
  const loaded = !!storage && !!cellar;
  useEffect(() => {
    // Placing bottles lowers what's been seen, so any that come back are new again.
    // Not before the data has loaded, when nothing looks unassigned.
    if (!loaded) return;
    setSeen((current) => {
      const trimmed = trimSeen(unassigned, current);
      writeSeen(trimmed);
      return trimmed;
    });
  }, [loaded, unassigned]);
  const fresh = loaded ? newUnassigned(unassigned, seen) : [];
  const markSeen = () => {
    const all = seenAll(unassigned);
    writeSeen(all);
    setSeen(all);
  };
  // Scrolling waits for the render that removes the notice, or the page shifts up under it.
  const [goToUnassigned, setGoToUnassigned] = useState(false);
  useEffect(() => {
    if (!goToUnassigned) return;
    setGoToUnassigned(false);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(UNASSIGNED_ID)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, [goToUnassigned]);
  const waitingForBond = bondAdd && unassigned.find((u) => u.wineId === bondAdd.wineId);
  const bondForAdd = bondAdd && storage?.bonds.find((b) => b.id === bondAdd.bondId);
  const bondAddElement = bondAdd && waitingForBond && bondForAdd && (
    <BondAddDialog
      key={`${bondAdd.wineId}|${bondAdd.bondId}`}
      bondName={bondForAdd.name}
      wineName={(() => {
        const wine = wines.get(bondAdd.wineId);
        return wine ? `${wine.wine} ${wine.isNonVintage ? 'NV' : (wine.vintage ?? '')}`.trim() : `iWine ${bondAdd.wineId}`;
      })()}
      wineId={bondAdd.wineId}
      waiting={waitingForBond.count}
      onOrder={waitingForBond.onOrder}
      onAdd={(add) => addToBond(bondAdd.bondId, add)}
      onClose={() => setBondAdd(null)}
    />
  );
  const showUnassigned = () => {
    markSeen();
    setGoToUnassigned(true);
  };

  const collection = cellar && storage && cellar.wines.length > 0 ? <CollectionCard cellar={cellar} storage={storage} /> : null;
  const rackCards =
    storage?.racks.map((rack) => (
      <RackCard
        key={rack.id}
        rack={rack}
        placements={storage.placements.filter((p) => p.rack === rack.id)}
        wines={wines}
        onSave={saveRack}
      />
    )) ?? [];

  // Mostly this page answers "what's in the house", so bond is hidden unless asked for.
  const [showBond, setShowBond] = useState(readShowBond);
  const toggleBond = (show: boolean) => {
    setShowBond(show);
    try {
      localStorage.setItem(SHOW_BOND_KEY, show ? '1' : '0');
    } catch {
      // Storage blocked: the choice lasts until the page reloads.
    }
  };
  const bond = storage ? bondTotals(storage) : null;
  const tableRows = useMemo(() => {
    const all = cellar?.wines ?? [];
    if (showBond || !storage) return all;
    const held = new Map<string, number>();
    for (const w of all) held.set(w.id, (held.get(w.id) ?? 0) + w.inStock + w.pending);
    const hidden = onlyInBond(storage, held);
    return all.filter((w) => !hidden.has(w.id));
  }, [cellar, storage, showBond]);

  return (
    <SyncedLayout
      title="Cellar"
      tables={CELLAR_TABLES}
      state={state}
      // The figures are on the Collection card.
      summary={counts && counts.wines > 0 ? 'All wines you own' : null}
      empty={
        <>
          No cellar data yet. Hit <strong>Sync</strong> to pull it from CellarTracker.
        </>
      }
      options={
        bond && storage && storage.bonds.length > 0 ? (
          <label>
            <input type="checkbox" checked={showBond} onChange={(e) => toggleBond(e.target.checked)} />
            Show in bond
            <span className="stat-note">
              · {bond.bottles} {bond.bottles === 1 ? 'bottle' : 'bottles'}
              {bond.enPrimeur > 0 && `, ${bond.enPrimeur} en primeur`}
            </span>
          </label>
        ) : null
      }
    >
      {fresh.length > 0 && (
        <Notice key={fresh.map((u) => `${u.wineId}x${u.count}`).join()} onDismiss={markSeen}>
          {freshSummary(fresh, wines)}{' '}
          <button type="button" className="link" onClick={showUnassigned}>
            Show {fresh.length === 1 && fresh[0]!.count === 1 ? 'it' : 'them'}
          </button>
        </Notice>
      )}

      {storage && (
        <MovingProvider flags={flags} onInspect={inspect} onMove={moveBottle} onRemove={removeBottles}
          onSplitCase={splitCase}
          onAddToBond={(wineId, bondId) => setBondAdd({ wineId, bondId })}
        >
          {/* Inside the move context, so a bottle's pop-up can move or clear it. */}
          {popupElement}
          {bondAddElement}
          <DrunkNotice problems={problems} storage={storage} wines={wines} />
          <div className="racks">
            <MovingStatus />
            {/* Racks, then fridges, then bond accounts, each on rows of their own, side by side where they fit. */}
            {/*
              Collection always comes first. Beside a single rack it shares the row where there's
              room, and wraps to sit alone above it where there isn't; with several racks it has
              the first row to itself and the racks follow on their own.
            */}
            {storage.racks.length > 1 ? (
              <>
                {collection && <div className="storage-row">{collection}</div>}
                <div className="storage-row">{rackCards}</div>
              </>
            ) : (
              (collection || rackCards.length > 0) && (
                <div className="storage-row">
                  {collection}
                  {rackCards}
                </div>
              )
            )}
            {storage.fridges.length > 0 && (
              <div className="storage-row">
                {storage.fridges.map((fridge) => (
                  <FridgeCard
                    key={fridge.id}
                    fridge={fridge}
                    placements={storage.fridgePlacements.filter((p) => p.fridge === fridge.id)}
                    wines={wines}
                    onSave={saveFridge}
                  />
                ))}
              </div>
            )}
            {showBond && storage.bonds.length > 0 && (
              <div className="storage-row">
                {storage.bonds.map((bond) => (
                  <BondCard
                    key={bond.id}
                    bond={bond}
                    placements={storage.bondPlacements.filter((p) => p.bond === bond.id)}
                    enPrimeur={storage.enPrimeur.filter((e) => e.bond === bond.id)}
                    wines={wines}
                    onSave={saveBond}
                  />
                ))}
              </div>
            )}
            {/* Bottles with no place yet, below every card they could go to; gone when there are none. */}
            {unassigned.length > 0 && (
              <div className="storage-row">
                <UnassignedCard unassigned={unassigned} wines={wines} bondShown={showBond && storage.bonds.length > 0} />
              </div>
            )}
            {adding ? (
              <section className="rack-card">
                <div className="rack-head">
                  <h2 className="card-title">New {adding}</h2>
                  <button type="button" className="link" onClick={() => setAdding(null)}>
                    Cancel
                  </button>
                </div>
                {adding === 'rack' ? (
                  <RackEditor
                    onSave={async (input) => {
                      await saveRack(newId('rack'), input);
                      setAdding(null);
                    }}
                  />
                ) : adding === 'fridge' ? (
                  <FridgeEditor
                    onSave={async (input) => {
                      await saveFridge(newId('fridge'), input);
                      setAdding(null);
                    }}
                  />
                ) : (
                  <BondEditor
                    onSave={async (input) => {
                      await saveBond(newId('bond'), input);
                      setAdding(null);
                    }}
                  />
                )}
              </section>
            ) : (
              <div className="add-storage">
                <button type="button" className="add-rack" onClick={() => setAdding('rack')}>
                  + Add a rack
                </button>
                <button type="button" className="add-rack" onClick={() => setAdding('fridge')}>
                  + Add a fridge
                </button>
                <button type="button" className="add-rack" onClick={() => setAdding('bond account')}>
                  + Add a bond account
                </button>
              </div>
            )}
          </div>
        </MovingProvider>
      )}

      {cellar && cellar.wines.length > 0 && (
        <DataTable
          rows={tableRows}
          columns={tableColumns}
          rowKey={(w) => `${w.id}-${w.size}-${w.vintage ?? 'NV'}`}
          initialSort={{ key: 'producer', direction: 'asc' }}
          onRowClick={(wine) => setPopup({ wineId: wine.id, wine })}
        />
      )}
      {/* With no storage yet there's no move context: a row's pop-up opens here instead. */}
      {!storage && popupElement}
    </SyncedLayout>
  );
}

/** "3 new bottles have no place yet: Silverhand Estate Pinot Noir Silver Reign NV ×2 and Chapel Down Brut NV." */
function freshSummary(fresh: readonly { wineId: string; count: number }[], wines: ReadonlyMap<string, Wine>): string {
  const bottles = fresh.reduce((sum, u) => sum + u.count, 0);
  const names = fresh.map((u) => {
    const wine = wines.get(u.wineId);
    const name = wine ? `${wine.wine} ${wine.isNonVintage ? 'NV' : (wine.vintage ?? '')}`.trim() : `iWine ${u.wineId}`;
    return u.count > 1 ? `${name} ×${u.count}` : name;
  });
  const listed =
    names.length <= 3
      ? names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
      : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return `${bottles} new ${bottles === 1 ? 'bottle has' : 'bottles have'} no place yet: ${listed}.`;
}
