import type { Cellar } from '../api.ts';
import { bondTotals, type Storage } from '../storage.ts';
import type { CellarTotals } from '../wine.ts';
import { breakdown } from '../breakdown.ts';
import { asMoney } from '../table.ts';
import { BreakdownLists } from './BreakdownLists.tsx';
import { Card } from './Card.tsx';
import { Link } from './router.tsx';
import { StatTile } from './StatTile.tsx';
import { useSynced } from './useSynced.ts';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Bottles in stock, as CellarTracker counts them (bond included), with how
 * many distinct wines that is and how many bottles are in bond. Shared by
 * this card and the Cellar page's.
 */
export function BottlesTile({ totals, storage }: { totals: CellarTotals; storage: Storage }) {
  const inBond = bondTotals(storage).bottles;
  return (
    <StatTile
      label="Bottles in stock"
      value={totals.bottles.toLocaleString('en-GB')}
      note={[
        `${totals.wines.toLocaleString('en-GB')} distinct wines`,
        // Bottles on the bond cards, en primeur included.
        ...(inBond > 0 ? [`${inBond.toLocaleString('en-GB')} in bond`] : []),
      ].join(' · ')}
    />
  );
}

/**
 * What the bottles in stock are worth, on average and in all, leaving out
 * those with no valuation. Shared by this card and the Cellar page's. With
 * `concealTotal`, the total stays hidden until clicked: this isn't a
 * bragging app.
 */
export function ValueTiles({ totals, concealTotal = false }: { totals: CellarTotals; concealTotal?: boolean }) {
  return (
    <>
      <StatTile
        label="Average value"
        value={asMoney(totals.averageValue)}
        note={
          totals.unvaluedBottles > 0
            ? `Of the ${(totals.bottles - totals.unvaluedBottles).toLocaleString('en-GB')} valued bottles`
            : undefined
        }
      />
      <StatTile
        label="Total value"
        value={asMoney(totals.value)}
        concealed={concealTotal}
        note={
          totals.unvaluedBottles > 0
            ? `Excludes ${plural(totals.unvaluedBottles, 'bottle')} with no valuation`
            : undefined
        }
      />
    </>
  );
}

/**
 * What's in the cellar: bottles in stock, what they're worth, and the styles,
 * regions and grapes that make it up. Laid out like the favourites card
 * beside it, row for row.
 */
export function CellarValueCard() {
  const { page, phase, error } = useSynced<Cellar>('/api/cellar', '/api/sync');
  const totals = page?.totals;

  if (phase === 'loading') {
    return <Card title="Your Collection"><p className="card-message">Loading…</p></Card>;
  }
  if (error || !page || !totals) {
    return (
      <Card title="Your Collection">
        <p className="card-message">{error ?? 'Could not load the cellar.'}</p>
      </Card>
    );
  }
  if (totals.wines === 0) {
    return (
      <Card title="Your Collection">
        <p className="card-message">
          Nothing synced yet. <Link to="/cellar">Sync the cellar</Link> to see it here.
        </p>
      </Card>
    );
  }

  // Bottles held, including bond; pending ones aren't in the cellar yet.
  const held = breakdown(page.wines.map((wine) => ({ ...wine, bottles: wine.inStock })));
  return (
    <Card title="Your Collection">
      <div className="stat-row">
        <BottlesTile totals={totals} storage={page.storage} />
        <ValueTiles totals={totals} concealTotal />
      </div>
      <BreakdownLists breakdown={held} stylesLabel="Styles in Cellar" />
      <p className="stat-note">By bottles in stock, including any in bond.</p>
    </Card>
  );
}
