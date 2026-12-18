import { useEffect, useRef, useState } from 'react';

import { MessagesButton } from './messages.tsx';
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
 * Keeps the CSS variable --menu-height at the pinned menu's height as it
 * wraps, opens and closes, so the tables' sticky headers sit just under it.
 * Cleared when the menu goes (the home page has none).
 */
function useMenuHeight() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      root.setProperty('--menu-height', `${menu.getBoundingClientRect().height}px`);
    });
    observer.observe(menu);
    return () => {
      observer.disconnect();
      root.removeProperty('--menu-height');
    };
  }, []);

  return ref;
}

/**
 * The bar across the top of every page, in the footer's colours: the name,
 * linking home, then Messages when the page has any, then a link to every
 * page, the current one marked. On a narrow screen the links fold behind a Menu button, and fold away again
 * once one is followed.
 */
export function SiteMenu() {
  const path = usePath();
  const [open, setOpen] = useState(false);
  const ref = useMenuHeight();
  const page = MENU_GROUPS.flatMap((g): readonly { to: string; label: string }[] => g.pages).find((p) => p.to === path)?.label ?? null;

  useEffect(() => setOpen(false), [path]);

  return (
    <header ref={ref} className={`site-menu${open ? ' open' : ''}`}>
      <Link to="/" className="site-menu-name" aria-current={path === '/' ? 'page' : undefined}>
        WineObserver
      </Link>

      <MessagesButton page={page} path={path} />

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
