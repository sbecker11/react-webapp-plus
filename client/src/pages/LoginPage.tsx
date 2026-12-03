import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { GoogleSignIn } from '../components/GoogleSignIn';
import { useServiceDown } from '../status/ServiceStatusContext';
import { isValid, validateEmail, validateRequired } from '../lib/validation';

export function LoginPage() {
  const { t } = useTranslation();
  const { status, user, login } = useAuth();
  const location = useLocation();
  const servicesDown = useServiceDown();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Set by ProtectedRoute when it bounced the visitor here.
  const from = (location.state as { from?: string } | null)?.from ?? '/profile';

  if (status === 'loading') return <p className="muted">{t('common.loading')}</p>;
  // Also how a successful login moves on: the user appears, this redirects.
  if (user) return <Navigate to={from} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = { email: validateEmail(email), password: validateRequired(password) };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (error) {
      setFormError(errorKey(error));
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <h1>{t('login.title')}</h1>
      <GoogleSignIn onError={setFormError} />
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{t(formError)}</Alert>}
        <FormField
          label={t('fields.email')}
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          errorKey={fieldErrors.email}
        />
        <FormField
          label={t('fields.password')}
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          errorKey={fieldErrors.password}
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
          {t('login.submit')}
        </button>
      </form>
      <p>
        <Link to="/forgot-password">{t('login.forgot')}</Link>
      </p>
      <p className="muted">
        {t('login.noAccount')} <Link to="/register">{t('login.registerLink')}</Link>
      </p>
    </section>
  );
}
