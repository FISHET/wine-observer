/** Smooth, unless the reader has asked for less motion. */
function backToTop() {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}

/** The site footer, in the wine colour, on every page, with a way back to the top. */
export function Footer() {
  return (
    <footer className="site-footer">
      <div>
        <span className="site-footer-name">WineObserver</span>
        <span className="site-footer-credit">Thomas Fisher, {new Date().getFullYear()}</span>
      </div>
      <button type="button" className="back-to-top" onClick={backToTop} aria-label="Back to the top" title="Back to the top">
        ↑
      </button>
    </footer>
  );
}
