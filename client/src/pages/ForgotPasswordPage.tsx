import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '../api/auth';
import { errorKey } from '../api/client';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { useServiceDown } from '../status/ServiceStatusContext';
import { validateEmail } from '../lib/validation';

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  // Sending the link needs the mail server as well.
  const servicesDown = useServiceDown('email');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const error = validateEmail(email);
    setEmailError(error);
    if (error) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (caught) {
      setFormError(errorKey(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <h1>{t('forgot.title')}</h1>
      {sent ? (
        // Deliberately the same message whether or not the email is registered.
        <Alert kind="success">{t('forgot.sent')}</Alert>
      ) : (
        <>
          <p>{t('forgot.intro')}</p>
          <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
            {formError && <Alert kind="error">{t(formError)}</Alert>}
            <FormField
              label={t('fields.email')}
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              errorKey={emailError}
            />
            <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
              {t('forgot.submit')}
            </button>
          </form>
        </>
      )}
      <p>
        <Link to="/login">{t('forgot.backToLogin')}</Link>
      </p>
    </section>
  );
}
