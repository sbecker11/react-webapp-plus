import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { currentLocale, SUPPORTED_LOCALES, type Locale } from '../i18n';
import { validateRequired } from '../lib/validation';

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ProfilePage() {
  const { t } = useTranslation();
  const { user, updateProfile } = useAuth();
  const localeId = useId();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [locale, setLocale] = useState<Locale>(user?.locale ?? 'en');
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // The header's language switcher also saves the language; keep this form in step with it.
  const savedLocale = user?.locale;
  useEffect(() => {
    if (savedLocale) setLocale(savedLocale);
  }, [savedLocale]);

  if (!user) return null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const error = validateRequired(displayName);
    setNameError(error);
    if (error) return;

    setFormError(null);
    setSaved(false);
    setSubmitting(true);
    try {
      await updateProfile({ displayName: displayName.trim(), locale });
      setSaved(true);
    } catch (caught) {
      setFormError(errorKey(caught));
    } finally {
      setSubmitting(false);
    }
  }

  const memberSince = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'long' }).format(
    new Date(user.createdAt),
  );
  const methods = [
    user.hasPassword && t('profile.methodPassword'),
    user.googleLinked && t('profile.methodGoogle'),
  ].filter(Boolean);

  return (
    <section className="card">
      <h1>{t('profile.title')}</h1>
      <dl className="facts">
        <dt>{t('fields.email')}</dt>
        <dd>{user.email}</dd>
        <dt>{t('profile.signInMethods')}</dt>
        <dd>{methods.join(', ')}</dd>
        <dt>{t('profile.memberSince')}</dt>
        <dd>{memberSince}</dd>
      </dl>

      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{t(formError)}</Alert>}
        {saved && <Alert kind="success">{t('profile.saved')}</Alert>}
        <FormField
          label={t('fields.displayName')}
          name="displayName"
          autoComplete="name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          errorKey={nameError}
        />
        <div className="field">
          <label htmlFor={localeId}>{t('fields.language')}</label>
          <select id={localeId} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            {SUPPORTED_LOCALES.map((option) => (
              <option key={option} value={option}>
                {t(`languages.${option}`)}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {t('profile.save')}
        </button>
      </form>
    </section>
  );
}
