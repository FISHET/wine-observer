import type { Cellar } from '../api.ts';
import { CELLAR_TABLES } from '../pageTables.ts';
import { CollectionCard } from './CollectionCard.tsx';
import { Link } from './router.tsx';
import { SyncedLayout } from './SyncedLayout.tsx';
import { useSynced } from './useSynced.ts';

/**
 * Figures about the cellar: for now the Collection card (bottles, value,
 * styles), moved here from the Cellar page so that page is just the racks,
 * fridges and bond. Laid out on the home page's three-column grid, so more
 * cards can join it.
 */
export function StatsPage() {
  const state = useSynced<Cellar>('/api/cellar', '/api/sync');
  const cellar = state.page;
  const storage = cellar?.storage ?? null;
  const hasWines = !!cellar && cellar.wines.length > 0;

  return (
    <SyncedLayout
      title="Cellar stats"
      tables={CELLAR_TABLES}
      state={state}
      summary={hasWines ? 'Your collection in numbers' : null}
      empty={
        <>
          No cellar data yet. Hit <strong>Sync</strong> to pull it from CellarTracker.
        </>
      }
    >
      {hasWines && storage && (
        <>
          <div className="dashboard">
            <CollectionCard cellar={cellar} storage={storage} />
          </div>
          <p className="rack-hint">
            Where the bottles are kept is on the <Link to="/cellar">Cellar</Link> page, and every wine is listed on{' '}
            <Link to="/inventory">Inventory</Link>.
          </p>
        </>
      )}
    </SyncedLayout>
  );
}
