import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { confirmPasswordReset } from '../api/auth';
import { errorKey } from '../api/client';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { useServiceDown } from '../status/ServiceStatusContext';
import { isValid, validateNewPassword } from '../lib/validation';

/** Where the emailed link lands: /reset-password?token=... */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const servicesDown = useServiceDown();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    const errors = {
      password: validateNewPassword(password),
      confirmation: confirmation === password ? null : 'validation.passwordMismatch',
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await confirmPasswordReset({ token, password });
      setDone(true);
    } catch (caught) {
      setFormError(errorKey(caught));
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <section className="card">
        <h1>{t('reset.title')}</h1>
        <Alert kind="error">{t('reset.missingToken')}</Alert>
        <p>
          <Link to="/forgot-password">{t('reset.requestNew')}</Link>
        </p>
      </section>
    );
  }

  if (done) {
    return (
      <section className="card">
        <h1>{t('reset.title')}</h1>
        <Alert kind="success">{t('reset.done')}</Alert>
        <p>
          <Link className="btn btn-primary" to="/login">
            {t('nav.login')}
          </Link>
        </p>
      </section>
    );
  }

  return (
    <section className="card">
      <h1>{t('reset.title')}</h1>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && (
          <Alert kind="error">
            {t(formError)} <Link to="/forgot-password">{t('reset.requestNew')}</Link>
          </Alert>
        )}
        <FormField
          label={t('fields.newPassword')}
          name="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          errorKey={fieldErrors.password}
          hint={t('fields.passwordHint')}
        />
        <FormField
          label={t('fields.confirmPassword')}
          name="confirmation"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          errorKey={fieldErrors.confirmation}
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
          {t('reset.submit')}
        </button>
      </form>
    </section>
  );
}
