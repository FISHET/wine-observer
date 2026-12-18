import { useState, type ReactNode } from 'react';

type Props = {
  label: string;
  value: string;
  /** A short qualifier under the figure: "14 more on order". */
  note?: ReactNode;
  /**
   * Hides the figure behind dots until it's clicked, for one not everyone
   * looking at the screen needs to see (the total value). Hidden again on
   * a second click, and whenever the page loads.
   */
  concealed?: boolean;
};

/** A single headline figure with its label. */
export function StatTile({ label, value, note, concealed = false }: Props) {
  const [shown, setShown] = useState(false);

  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      {concealed ? (
        <button
          type="button"
          className="stat-value stat-reveal"
          aria-pressed={shown}
          aria-label={shown ? `${value}. Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          title={shown ? 'Click to hide' : 'Click to show'}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? value : '••••••'}
        </button>
      ) : (
        <span className="stat-value">{value}</span>
      )}
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}
