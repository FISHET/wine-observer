import { Link } from './router.tsx';

/** The three pages about the cellar, in the order the buttons show them. */
const CELLAR_PAGES = [
  { to: '/cellar', label: 'Cellar' },
  { to: '/inventory', label: 'Inventory' },
  { to: '/stats', label: 'Cellar stats' },
] as const;

export type CellarPagePath = (typeof CELLAR_PAGES)[number]['to'];

/**
 * Buttons to the other cellar pages, dressed as the Sync button and kept to
 * the right of their row. Links underneath, so a middle-click still opens a
 * new tab. Stands in until the app has a proper menu.
 */
export function CellarLinks({ current }: { current: CellarPagePath }) {
  return (
    <nav className="cellar-links" aria-label="Other cellar pages">
      {CELLAR_PAGES.filter((page) => page.to !== current).map((page) => (
        <Link key={page.to} to={page.to} className="button-link">
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
