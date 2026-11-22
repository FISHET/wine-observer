import { useEffect, useState } from 'react';

import type { Settings } from '../settings.ts';

export type SettingsState =
  | { phase: 'loading'; settings: null; error: null }
  | { phase: 'ready'; settings: Settings; error: null }
  | { phase: 'error'; settings: null; error: string };

/** The options in data/settings.json, read once per page load. */
export function useSettings(): SettingsState {
  const [state, setState] = useState<SettingsState>({ phase: 'loading', settings: null, error: null });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/settings')
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as (Settings & { error?: string }) | null;
        if (!response.ok || !body) throw new Error(body?.error ?? `Request failed: ${response.status}`);
        if (!cancelled) setState({ phase: 'ready', settings: body, error: null });
      })
      .catch((caught: Error) => {
        if (!cancelled) setState({ phase: 'error', settings: null, error: caught.message });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
