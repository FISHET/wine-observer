import { useMemo, useState } from 'react';

import type { Cellar } from '../api.ts';
import { columns } from '../columns.ts';
import { locationColumn } from '../locationColumn.ts';
import { CELLAR_TABLES } from '../pageTables.ts';
import { locationsByWine, onlyInBond, unassignedBottles } from '../storage.ts';
import type { Wine } from '../wine.ts';
import { whereLines } from '../winePopup.ts';
import { matchesSearch, searchWords } from '../wineSearch.ts';
import { DataTable } from './DataTable.tsx';
import { Link } from './router.tsx';
import { ShowBondOption, useShowBond } from './ShowBond.tsx';
import { SyncedLayout } from './SyncedLayout.tsx';
import { useSynced } from './useSynced.ts';
import { WinePopup } from './WinePopup.tsx';

/**
 * Every wine owned, as a table: what CellarTracker has in stock or on order,
 * with where each is kept once it has a place. The racks, fridges and bond
 * accounts themselves are on the Cellar page.
 */
export function InventoryPage() {
  const state = useSynced<Cellar>('/api/cellar', '/api/sync');
  const cellar = state.page;
  const storage = cellar?.storage ?? null;
  const hasStorage = !!storage && storage.racks.length + storage.fridges.length + storage.bonds.length > 0;
  const tableColumns = useMemo(
    () => (storage && hasStorage ? [...columns, locationColumn(storage)] : columns),
    [storage, hasStorage],
  );

  const [showBond, setShowBond] = useShowBond();
  const shown = useMemo(() => {
    const all = cellar?.wines ?? [];
    if (showBond || !storage) return all;
    const held = new Map<string, number>();
    for (const w of all) held.set(w.id, (held.get(w.id) ?? 0) + w.inStock + w.pending);
    const hidden = onlyInBond(storage, held);
    return all.filter((w) => !hidden.has(w.id));
  }, [cellar, storage, showBond]);

  // Every word typed must be in the wine somewhere: "rhone 2019 magnum".
  const [search, setSearch] = useState('');
  const rows = useMemo(() => {
    const words = searchWords(search);
    return shown.filter((w) => matchesSearch(w, words));
  }, [shown, search]);

  const [popup, setPopup] = useState<Wine | null>(null);
  // Where the clicked wine's bottles are, every place listed; none when nothing is set up to hold them.
  const where = useMemo(() => {
    if (!popup || !storage || !hasStorage || !cellar) return undefined;
    const places = (locationsByWine(storage).get(popup.id) ?? []).map((l) => l.text);
    const unplaced = unassignedBottles(storage, cellar.wines).find((u) => u.wineId === popup.id) ?? null;
    return whereLines(places, unplaced);
  }, [popup, storage, hasStorage, cellar]);

  return (
    <SyncedLayout
      title="Inventory"
      tables={CELLAR_TABLES}
      state={state}
      summary={cellar && cellar.wines.length > 0 ? 'All the wines you own' : null}
      empty={
        <>
          No cellar data yet. Hit <strong>Sync</strong> to pull it from CellarTracker.
        </>
      }
      options={<ShowBondOption storage={storage} showBond={showBond} onChange={setShowBond} />}
    >
      {cellar && cellar.wines.length > 0 && (
        <>
          {hasStorage && (
            <p className="rack-hint">
              Where they&rsquo;re kept is on the <Link to="/cellar">Cellar</Link> page.
            </p>
          )}
          <div className="table-search">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setSearch('')}
              placeholder="Search producer, wine, vintage, style, country, region, size…"
              aria-label="Search wines"
            />
            {search.trim() !== '' && (
              <span className="stat-note" aria-live="polite">
                {rows.length} of {shown.length} {shown.length === 1 ? 'wine' : 'wines'}
              </span>
            )}
          </div>
          {rows.length === 0 && <p className="notice">No wines match &ldquo;{search.trim()}&rdquo;.</p>}
          <DataTable
            rows={rows}
            columns={tableColumns}
            rowKey={(w) => `${w.id}-${w.size}-${w.vintage ?? 'NV'}`}
            initialSort={{ key: 'producer', direction: 'asc' }}
            onRowClick={setPopup}
          />
        </>
      )}
      {popup && <WinePopup wine={popup} where={where} onClose={() => setPopup(null)} />}
    </SyncedLayout>
  );
}
