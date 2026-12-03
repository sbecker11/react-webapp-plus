import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError, errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { currentLocale, SUPPORTED_LOCALES, type Locale } from '../i18n';
import { useServiceDown } from '../status/ServiceStatusContext';
import {
  isValid,
  validateCurrentPassword,
  validateEmail,
  validateNewPassword,
  validateRequired,
} from '../lib/validation';

/** Server error codes that belong next to one field rather than above the form. */
const FIELD_FOR_ERROR: Record<string, string> = {
  wrong_current_password: 'currentPassword',
  email_taken: 'email',
};

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ProfilePage() {
  const { t } = useTranslation();
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const localeId = useId();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [locale, setLocale] = useState<Locale>(user?.locale ?? 'en');
  const [email, setEmail] = useState(user?.email ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The header's language switcher also saves the language; keep this form in step with it.
  const savedLocale = user?.locale;
  useEffect(() => {
    if (savedLocale) setLocale(savedLocale);
  }, [savedLocale]);

  if (!user) return null;

  // Email and password changes are confirmed with the current password. An account that
  // only signs in with Google has none, so it gets a pointer to the reset email instead.
  const canChangeSignIn = user.hasPassword;

  // Each value is compared with what is saved, so putting the old one back counts as no change.
  const emailChanged = canChangeSignIn && email.trim().toLowerCase() !== user.email;
  const passwordChanged = canChangeSignIn && newPassword !== '';
  const changesSignIn = emailChanged || passwordChanged;
  const hasChanges =
    displayName.trim() !== user.displayName || locale !== user.locale || changesSignIn;

  /** Wraps a field's setter: any edit means the "saved" message no longer describes the form. */
  function editing(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setSavedKey(null);
    };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string | null> = {
      displayName: validateRequired(displayName),
      email: canChangeSignIn ? validateEmail(email) : null,
      newPassword: passwordChanged ? validateNewPassword(newPassword) : null,
      currentPassword: changesSignIn ? validateCurrentPassword(currentPassword) : null,
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSavedKey(null);
    setSubmitting(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        locale,
        ...(emailChanged ? { email: email.trim() } : {}),
        ...(passwordChanged ? { newPassword } : {}),
        ...(changesSignIn ? { currentPassword } : {}),
      });
      setNewPassword('');
      setCurrentPassword('');
      setSavedKey(changesSignIn ? 'profile.savedSignedOut' : 'profile.saved');
    } catch (caught) {
      // Nothing was saved. Put the message next to the field it is about, when there is one.
      const field = caught instanceof ApiError ? FIELD_FOR_ERROR[caught.code] : undefined;
      if (field) setFieldErrors({ ...errors, [field]: errorKey(caught) });
      else setFormError(errorKey(caught));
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
        {!canChangeSignIn && (
          <>
            <dt>{t('fields.email')}</dt>
            <dd>{user.email}</dd>
          </>
        )}
        <dt>{t('profile.signInMethods')}</dt>
        <dd>{methods.join(', ')}</dd>
        <dt>{t('profile.memberSince')}</dt>
        <dd>{memberSince}</dd>
      </dl>

      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{t(formError)}</Alert>}
        {savedKey && <Alert kind="success">{t(savedKey)}</Alert>}
        <FormField
          label={t('fields.displayName')}
          name="displayName"
          autoComplete="name"
          value={displayName}
          onChange={editing(setDisplayName)}
          errorKey={fieldErrors.displayName}
        />
        <div className="field">
          <label htmlFor={localeId}>{t('fields.language')}</label>
          <select
            id={localeId}
            value={locale}
            onChange={(e) => {
              setLocale(e.target.value as Locale);
              setSavedKey(null);
            }}
          >
            {SUPPORTED_LOCALES.map((option) => (
              <option key={option} value={option}>
                {t(`languages.${option}`)}
              </option>
            ))}
          </select>
        </div>
        {canChangeSignIn ? (
          <>
            <FormField
              label={t('fields.email')}
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={editing(setEmail)}
              errorKey={fieldErrors.email}
            />
            <FormField
              label={t('fields.newPassword')}
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={editing(setNewPassword)}
              errorKey={fieldErrors.newPassword}
              hint={t('profile.newPasswordHint')}
            />
            <FormField
              label={t('fields.currentPassword')}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={editing(setCurrentPassword)}
              errorKey={fieldErrors.currentPassword}
              hint={t('profile.currentPasswordHint')}
            />
          </>
        ) : (
          <p className="hint">
            {t('profile.googleOnly')} <Link to="/forgot-password">{t('profile.googleOnlyLink')}</Link>
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting || !hasChanges || servicesDown}>
          {t('profile.save')}
        </button>
      </form>

      <h2>{t('profile.appearance')}</h2>
      <ThemeSwitch />
    </section>
  );
}
