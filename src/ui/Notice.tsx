import { useState, type ReactNode } from 'react';

// From SVG Repo (svgrepo.com), CC0: no attribution required.
import closeIcon from './assets/cancel.svg';
import { isDismissed, rememberDismissed } from './dismissals.ts';

/**
 * Whether a notice has been closed, and how to close it. With `remember`, it
 * stays closed across reloads while that key stays the same: include what the
 * notice is about, such as the last sync time, so it shows again once that
 * changes. Without it, closing lasts until reload, or until the parent gives
 * the notice a new `key`, as a fresh sync does for its result.
 */
export function useDismissed(remember?: string): [boolean, () => void] {
  // Which key was closed here, so a new `remember` key (after a sync) shows
  // it again, and closing still works when the browser won't store anything.
  const key = remember ?? '';
  const [closedKey, setClosedKey] = useState<string | null>(null);
  const dismissed = closedKey === key || (remember !== undefined && isDismissed(remember));

  const dismiss = () => {
    if (remember) rememberDismissed(remember);
    setClosedKey(key);
  };
  return [dismissed, dismiss];
}

/** A notice's box, with a close button when `onDismiss` is given. */
export function NoticeBox({
  error = false,
  className,
  onDismiss,
  children,
}: {
  error?: boolean;
  className?: string;
  onDismiss?: () => void;
  children: ReactNode;
}) {
  const classes = ['notice', onDismiss && 'dismissible', error && 'error', className].filter(Boolean).join(' ');
  return (
    <div className={classes} role={error ? 'alert' : undefined}>
      <div className="notice-body">{children}</div>
      {onDismiss && (
        <button type="button" className="dismiss" onClick={onDismiss} aria-label="Dismiss" title="Dismiss">
          <img src={closeIcon} alt="" width={16} height={16} />
        </button>
      )}
    </div>
  );
}

export type NoticeProps = {
  error?: boolean;
  /** Keeps it closed across reloads while this key stays the same: see useDismissed. */
  remember?: string;
  /** Called when the reader closes it, for a notice that tracks what's been seen itself. */
  onDismiss?: () => void;
  children: ReactNode;
};

/**
 * A notice on the page itself, that the reader can close: the answer to
 * something they just did, such as a sync. Anything else goes in Messages
 * (see messages.tsx).
 */
export function Notice({ error = false, remember, onDismiss, children }: NoticeProps) {
  const [dismissed, dismiss] = useDismissed(remember);
  if (dismissed) return null;
  return (
    <NoticeBox
      error={error}
      onDismiss={() => {
        dismiss();
        onDismiss?.();
      }}
    >
      {children}
    </NoticeBox>
  );
}
