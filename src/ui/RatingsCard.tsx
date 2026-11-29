import type { ScoresData } from '../api.ts';
import { ratings } from '../ratings.ts';
import { RatingLists } from './BreakdownLists.tsx';
import { Card } from './Card.tsx';
import { Link } from './router.tsx';
import { StatTile } from './StatTile.tsx';
import { useSettings } from './useSettings.ts';
import { useSynced } from './useSynced.ts';

const plural = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;

/**
 * How the wines have scored: how many, the average, and the styles, regions
 * and grapes rated highest. Laid out like the cards beside it, row for row.
 */
export function RatingsCard() {
  const { page, phase, error } = useSynced<ScoresData>('/api/scores', '/api/scores/sync');
  const settings = useSettings();

  if (phase === 'loading' || settings.phase === 'loading') {
    return <Card title="Your Scores"><p className="card-message">Loading…</p></Card>;
  }
  if (error || !page || settings.error !== null) {
    return (
      <Card title="Your Scores">
        <p className="card-message">{error ?? settings.error ?? 'Could not load the scores.'}</p>
      </Card>
    );
  }

  const rated = ratings(page.tastings, { minWines: settings.settings.ratings.minWines });
  if (rated.wines === 0) {
    return (
      <Card title="Your Scores">
        <p className="card-message">
          Nothing scored yet. <Link to="/scores">Sync the scores</Link> to see them here.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Your Scores">
      <div className="stat-row">
        <StatTile
          label="Wines scored"
          value={rated.wines.toLocaleString('en-GB')}
          note={`From ${plural(rated.tastings, 'tasting')}`}
        />
        <StatTile
          label="Average rating"
          value={rated.average === null ? '–' : rated.average.toFixed(1)}
          note="Each wine counted once"
        />
      </div>
      <RatingLists ratings={rated} />
      <p className="stat-note">By average score, among groups of {rated.minWines} or more wines.</p>
    </Card>
  );
}
