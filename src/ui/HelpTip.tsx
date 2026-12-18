import { useId, useState, type ReactNode } from 'react';

/**
 * A small question-mark button whose help shows in a tooltip on hover or
 * keyboard focus. A click (or tap, where there is no hover) pins it open
 * until the next click, Esc or leaving the button.
 */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [pinned, setPinned] = useState(false);

  return (
    <span className={`help-tip${pinned ? ' open' : ''}`} onMouseLeave={() => setPinned(false)}>
      <button
        type="button"
        className="help-tip-button"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={pinned}
        onClick={() => setPinned((p) => !p)}
        onBlur={() => setPinned(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setPinned(false);
        }}
      >
        ?
      </button>
      <span id={id} role="tooltip" className="help-tip-text">
        {children}
      </span>
    </span>
  );
}
