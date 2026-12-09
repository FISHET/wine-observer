import { useState, type FormEvent } from 'react';

import { MAX_EXPECTED_LENGTH } from '../storage.ts';

export type EnPrimeurChange = { expected: string | null } | 'arrived';

/**
 * An en primeur wine's release, in the wine pop-up: when it's expected, with
 * buttons to add or change the date, or to mark it arrived (it stays in the
 * account, as ordinary bottles).
 */
export function EnPrimeurControls({
  name,
  expected,
  onSave,
}: {
  name: string;
  expected: string | null;
  onSave: (change: EnPrimeurChange) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (change: EnPrimeurChange) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(change);
      setDraft(null);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ep-controls">
      <p>
        <strong>En primeur</strong> · {expected ? `Expected ${expected}` : 'Release not known'}
      </p>
      {draft === null ? (
        <div className="wine-popup-actions">
          <button type="button" className="popup-button" onClick={() => setDraft(expected ?? '')} disabled={saving}>
            {expected ? 'Change date' : 'Add date'}
          </button>
          <button type="button" className="popup-button" onClick={() => void save('arrived')} disabled={saving}>
            Arrived
          </button>
        </div>
      ) : (
        <form
          className="ep-form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void save({ expected: draft.trim() === '' ? null : draft });
          }}
        >
          <input
            aria-label={`Expected release of ${name}`}
            placeholder="Spring 2027"
            value={draft}
            maxLength={MAX_EXPECTED_LENGTH}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="popup-button" disabled={saving}>
            Save
          </button>
          <button type="button" className="link" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </form>
      )}
      {error && <p className="rack-error">{error}</p>}
    </div>
  );
}
