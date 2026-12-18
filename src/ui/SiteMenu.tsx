import { useEffect, useState } from 'react';

import { Link, usePath } from './router.tsx';

/** Every page but home, in groups; the name on the left links home. */
export const MENU_GROUPS = [
  {
    label: 'Cellar',
    pages: [
      { to: '/cellar', label: 'Cellar' },
      { to: '/inventory', label: 'Inventory' },
      { to: '/stats', label: 'Stats' },
    ],
  },
  {
    label: 'Drunk',
    pages: [
      { to: '/consumed', label: 'Consumed' },
      { to: '/scores', label: 'Scores' },
    ],
  },
] as const;

/**
 * The bar across the top of every page, in the footer's colours: the name,
 * linking home, then a link to every page, the current one marked. On a
 * narrow screen the links fold behind a Menu button, and fold away again
 * once one is followed.
 */
export function SiteMenu() {
  const path = usePath();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [path]);

  return (
    <header className={`site-menu${open ? ' open' : ''}`}>
      <Link to="/" className="site-menu-name" aria-current={path === '/' ? 'page' : undefined}>
        WineObserver
      </Link>

      <button
        type="button"
        className="site-menu-toggle"
        aria-expanded={open}
        aria-controls="site-menu-links"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? 'Close' : 'Menu'}
      </button>

      <nav id="site-menu-links" className="site-menu-links" aria-label="Site">
        {MENU_GROUPS.map((group) => (
          <ul key={group.label} aria-label={group.label}>
            {group.pages.map((page) => (
              <li key={page.to}>
                <Link to={page.to} aria-current={path === page.to ? 'page' : undefined}>
                  {page.label}
                </Link>
              </li>
            ))}
          </ul>
        ))}
      </nav>
    </header>
  );
}
