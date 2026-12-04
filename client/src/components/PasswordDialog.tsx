import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { validateCurrentPassword } from '../lib/validation';
import { FormField } from './FormField';
import { Modal } from './Modal';

interface PasswordDialogProps {
  title: string;
  /** One sentence saying why the password is asked for. */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** Translation key of what the server said about the password, if it refused it. */
  errorKey?: string | null;
  /** True while the confirmed action is running; both buttons wait. */
  busy?: boolean;
  onConfirm(currentPassword: string): void;
  onCancel(): void;
}

/**
 * A modal that asks for the current password before a change is made. Render it only
 * while it is open. Focus starts in the password field, Enter confirms, and Escape or a
 * click outside cancels. The password lives only in this dialog and is gone when it closes.
 */
export function PasswordDialog({
  title,
  children,
  confirmLabel,
  cancelLabel,
  errorKey,
  busy = false,
  onConfirm,
  onCancel,
}: PasswordDialogProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<string | null>(null);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = validateCurrentPassword(password);
    setMissing(problem);
    if (!problem) onConfirm(password);
  }

  return (
    <Modal
      title={title}
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          {/* Outside the form in the page, but its submit button all the same. */}
          <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{children}</p>
      <form id={formId} onSubmit={onSubmit} noValidate className="form">
        <FormField
          label={t('fields.currentPassword')}
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          errorKey={missing ?? errorKey}
          data-autofocus
        />
      </form>
    </Modal>
  );
}
