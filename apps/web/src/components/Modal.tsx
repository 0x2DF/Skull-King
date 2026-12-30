import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

const FOCUSABLE = 'button:not(:disabled), input, select, textarea, a[href]';

/** A dialog that takes focus, keeps Tab inside, and gives focus back when it closes. */
export function Modal({
  label,
  onClose,
  tapToClose = false,
  className = '',
  children,
}: {
  label: string;
  /** Called on Escape; leave out for dialogs that cannot be dismissed. */
  onClose?: () => void;
  /** Close on a click or tap anywhere, for dialogs that are only there to be read. */
  tapToClose?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // The body itself, not the first button: a stray Enter must not pick an option.
    body.current?.focus();
    return () => before?.focus?.();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return onClose?.();
    if (e.key !== 'Tab') return;
    const items = [...(body.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    const wrapTo = e.shiftKey
      ? (at === first || at === body.current) && last
      : (at === last && first) || (!first && body.current);
    if (wrapTo) {
      wrapTo.focus();
      e.preventDefault();
    }
  };

  return (
    <div
      className={`modal ${className}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onKeyDown={onKeyDown}
      onClick={tapToClose ? onClose : undefined}
    >
      <div className="modal-body" ref={body} tabIndex={-1}>
        {children}
      </div>
    </div>
  );
}
