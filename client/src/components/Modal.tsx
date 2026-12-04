import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  /** 'alertdialog' for a message the page raises by itself rather than one the visitor asked for. */
  role?: 'dialog' | 'alertdialog';
  /** The message. */
  children: ReactNode;
  /** The buttons. Focus starts on whatever is marked data-autofocus, or else on the first button. */
  actions: ReactNode;
  /** Escape or a click outside the dialog. */
  onClose(): void;
}

/**
 * The shell of a modal dialog. Render it only while it is open.
 * Tab stays inside the dialog, Escape or a click outside closes it, and focus goes back to
 * whatever had it before when the dialog closes.
 */
export function Modal({ title, role = 'dialog', children, actions, onClose }: ModalProps) {
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    (dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog?.querySelector('button'))?.focus();
    return () => opener?.focus();
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    // Wrap Tab around the dialog's own fields and buttons so focus cannot reach the page behind.
    const stops = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('input, button') ?? []);
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="modal"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId}>{title}</h2>
        <div id={bodyId} className="modal-body">
          {children}
        </div>
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  );
}
