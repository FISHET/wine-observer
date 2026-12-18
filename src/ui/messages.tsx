import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { NoticeBox, useDismissed, type NoticeProps } from './Notice.tsx';

/**
 * Messages: what a page has to tell you that isn't the answer to something
 * you just did, such as a failed nightly sync, data left out, or bottles to
 * clear. Rather than stacking up above the page, they wait behind a Messages
 * button in the menu, with a count, and open in a pop-up. Each page's
 * messages are its own: they come and go with the page.
 *
 * A page shows one with <Message>, written where the notice would have been,
 * so it keeps the page's context (state, the bottle-moving context); it's
 * drawn into the pop-up through a portal.
 */
type MessagesState = {
  /** Every message showing now, by id, and whether it's an error. */
  showing: ReadonlyMap<string, { error: boolean }>;
  register: (id: string, error: boolean) => () => void;
  /** Where messages are drawn: the pop-up's body, once the menu has one. */
  container: HTMLElement | null;
  setContainer: (element: HTMLElement | null) => void;
  isOpen: boolean;
  open: () => void;
  close: () => void;
};

const MessagesContext = createContext<MessagesState | null>(null);

export function MessagesProvider({ children }: { children: ReactNode }) {
  const [showing, setShowing] = useState<ReadonlyMap<string, { error: boolean }>>(new Map());
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [isOpen, setOpen] = useState(false);

  const register = useCallback((id: string, error: boolean) => {
    setShowing((current) => new Map(current).set(id, { error }));
    return () =>
      setShowing((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
  }, []);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const value = useMemo(
    () => ({ showing, register, container, setContainer, isOpen, open, close }),
    [showing, register, container, isOpen, open, close],
  );
  return <MessagesContext.Provider value={value}>{children}</MessagesContext.Provider>;
}

export function useMessages(): MessagesState | null {
  return useContext(MessagesContext);
}

type MessageProps = Omit<NoticeProps, 'children'> & {
  /** False for a message that goes away by itself once dealt with, such as bottles to clear. */
  dismissible?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * One message, counted on the Messages button and drawn in its pop-up. Where
 * there's no pop-up (a page without the menu), it shows on the page instead.
 */
export function Message({ error = false, remember, onDismiss, dismissible = true, className, children }: MessageProps) {
  const id = useId();
  const messages = useMessages();
  const [dismissed, dismiss] = useDismissed(remember);
  const register = messages?.register;

  useEffect(() => {
    if (dismissed || !register) return;
    return register(id, error);
  }, [id, error, dismissed, register]);

  if (dismissed) return null;
  const box = (
    <NoticeBox
      error={error}
      className={className}
      onDismiss={
        dismissible
          ? () => {
              dismiss();
              onDismiss?.();
            }
          : undefined
      }
    >
      {children}
    </NoticeBox>
  );
  return messages?.container ? createPortal(box, messages.container) : box;
}

/**
 * The Messages button and its pop-up, for the menu. The button shows only
 * when there's something to read, with how many, marked when one is an
 * error. The pop-up is always there (closed), as it's where messages are
 * drawn. It closes itself when the page changes.
 */
export function MessagesButton({ page, path }: { page: string | null; path: string }) {
  const messages = useMessages();
  const dialog = useRef<HTMLDialogElement>(null);
  const count = messages?.showing.size ?? 0;
  const anyError = messages ? [...messages.showing.values()].some((m) => m.error) : false;
  const isOpen = messages?.isOpen ?? false;
  const close = messages?.close;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (isOpen && !element.open) element.showModal();
    if (!isOpen && element.open) element.close();
  }, [isOpen]);

  useEffect(() => close?.(), [path, close]);

  if (!messages) return null;
  const label = `${count} ${count === 1 ? 'message' : 'messages'}`;

  return (
    <>
      {count > 0 && (
        <button
          type="button"
          className="site-menu-messages"
          onClick={messages.open}
          aria-haspopup="dialog"
          aria-label={`Messages: ${label}${anyError ? ', with an error' : ''}`}
        >
          Messages
          <span className={`message-count${anyError ? ' error' : ''}`} aria-hidden="true">
            {count}
          </span>
        </button>
      )}

      <dialog
        ref={dialog}
        className="wine-popup messages-popup"
        aria-label={page ? `Messages for ${page}` : 'Messages'}
        onClose={messages.close}
        // The dialog element itself is only hit outside its content box: that's the backdrop.
        onClick={(event) => event.target === dialog.current && messages.close()}
      >
        <div className="wine-popup-head">
          <h2 className="messages-title">
            Messages{page && <span className="stat-note"> · {page}</span>}
          </h2>
          <button type="button" className="wine-popup-close" onClick={messages.close} aria-label="Close" title="Close">
            ×
          </button>
        </div>
        {count === 0 && <p className="stat-note">Nothing to read here now.</p>}
        <div ref={messages.setContainer} className="messages-list" />
      </dialog>
    </>
  );
}
