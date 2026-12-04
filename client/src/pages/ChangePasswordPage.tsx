import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError, errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { isValid, validateCurrentPassword, validateNewPassword } from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ChangePasswordPage() {
  const { t } = useTranslation();
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  // Typed twice so a slip of the finger is caught here; only one copy is sent.
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // The question before the change, and the announcement after it.
  const [confirming, setConfirming] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  // Stays on the page after the announcement is closed, until the form is edited again.
  const [changed, setChanged] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;

  /** Wraps a field's setter: any edit means the "changed" message no longer describes the form. */
  function editing(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setChanged(false);
    };
  }

  /** Checks the fields, then asks. Nothing is sent until the question is answered. */
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = {
      currentPassword: validateCurrentPassword(currentPassword),
      newPassword: validateNewPassword(newPassword),
      confirmation: confirmation === newPassword ? null : 'validation.passwordMismatch',
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setChanged(false);
    setConfirming(true);
  }

  async function onConfirm() {
    setSubmitting(true);
    try {
      await updateProfile({ newPassword, currentPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setChanged(true);
      setAnnouncing(true);
    } catch (caught) {
      // Nothing was saved. A wrong current password is said next to that field.
      if (caught instanceof ApiError && caught.code === 'wrong_current_password') {
        setFieldErrors((errors) => ({ ...errors, currentPassword: errorKey(caught) }));
      } else {
        setFormError(errorKey(caught));
      }
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  }

  return (
    <section className="card">
      <h1>{t('changePassword.title')}</h1>
      {!user.googleLinked ? (
        <form onSubmit={onSubmit} noValidate className="form">
          {formError && <Alert kind="error">{t(formError)}</Alert>}
          {changed && <Alert kind="success">{t('changePassword.done')}</Alert>}
          <FormField
            label={t('fields.currentPassword')}
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={editing(setCurrentPassword)}
            errorKey={fieldErrors.currentPassword}
          />
          <FormField
            label={t('fields.newPassword')}
            name="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={editing(setNewPassword)}
            errorKey={fieldErrors.newPassword}
            hint={t('fields.passwordHint')}
          />
          <FormField
            label={t('fields.confirmPassword')}
            name="confirmation"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={editing(setConfirmation)}
            errorKey={fieldErrors.confirmation}
          />
          <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
            {t('changePassword.submit')}
          </button>
        </form>
      ) : (
        // An account that signs in with Google has no password here to change.
        <p className="hint">{t('changePassword.googleManaged')}</p>
      )}
      <p>
        <Link to="/profile">{t('changePassword.back')}</Link>
      </p>

      {/* An outage that starts while the question is open withdraws it: the change cannot work. */}
      {confirming && !servicesDown && (
        <ConfirmDialog
          title={t('changePassword.confirmTitle')}
          confirmLabel={t('changePassword.submit')}
          cancelLabel={t('common.cancel')}
          busy={submitting}
          onConfirm={() => void onConfirm()}
          onCancel={() => setConfirming(false)}
        >
          {t('changePassword.confirmBody')}
        </ConfirmDialog>
      )}
      {announcing && (
        <Modal
          title={t('changePassword.doneTitle')}
          onClose={() => setAnnouncing(false)}
          actions={
            <button type="button" className="btn btn-primary" onClick={() => setAnnouncing(false)}>
              {t('common.ok')}
            </button>
          }
        >
          <p>{t('changePassword.done')}</p>
        </Modal>
      )}
    </section>
  );
}
