import type { Cellar } from '../api.ts';
import { breakdown } from '../breakdown.ts';
import { StylePie } from './BreakdownLists.tsx';
import type { Storage } from '../storage.ts';
import { BottlesTile, ValueTiles } from './CellarValueCard.tsx';

/**
 * The Cellar page's summary: how many bottles, what they're worth and their
 * styles, as the top of the home page's Collection card shows them. It sits on the
 * racks' row, beside them where there's room.
 */
export function CollectionCard({ cellar, storage }: { cellar: Cellar; storage: Storage }) {
  // Bottles in stock, including bond, as on the home page; pending ones aren't held yet.
  const held = breakdown(cellar.wines.map((wine) => ({ ...wine, bottles: wine.inStock })));
  return (
    <section className="rack-card collection-card" aria-label="Collection">
      <div className="rack-head">
        <h2 className="card-title">Collection</h2>
      </div>
      <div className="stat-row">
        <BottlesTile totals={cellar.totals} storage={storage} />
        <ValueTiles totals={cellar.totals} />
      </div>
      <div className="collection-styles">
        <StylePie label="Styles in Cellar" styles={held.allStyles} />
      </div>
      <p className="stat-note collection-note">By bottles in stock, including any in bond.</p>
    </section>
  );
}
