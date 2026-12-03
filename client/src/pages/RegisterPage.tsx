import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { GoogleSignIn } from '../components/GoogleSignIn';
import { useServiceDown } from '../status/ServiceStatusContext';
import { isValid, validateEmail, validateNewPassword, validateRequired } from '../lib/validation';

export function RegisterPage() {
  const { t } = useTranslation();
  const { status, user, register } = useAuth();
  const servicesDown = useServiceDown();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') return <p className="muted">{t('common.loading')}</p>;
  // Also how a successful registration moves on: the user appears, this redirects.
  if (user) return <Navigate to="/profile" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = {
      displayName: validateRequired(displayName),
      email: validateEmail(email),
      password: validateNewPassword(password),
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password });
    } catch (error) {
      setFormError(errorKey(error));
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <h1>{t('register.title')}</h1>
      <GoogleSignIn onError={setFormError} />
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{t(formError)}</Alert>}
        <FormField
          label={t('fields.displayName')}
          name="displayName"
          autoComplete="name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          errorKey={fieldErrors.displayName}
        />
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
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          errorKey={fieldErrors.password}
          hint={t('fields.passwordHint')}
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
          {t('register.submit')}
        </button>
      </form>
      <p className="muted">
        {t('register.haveAccount')} <Link to="/login">{t('register.loginLink')}</Link>
      </p>
    </section>
  );
}
