import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError, errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { PasswordDialog } from '../components/PasswordDialog';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { currentLocale, SUPPORTED_LOCALES, type Locale } from '../i18n';
import { useServiceDown } from '../status/ServiceStatusContext';
import { isValid, validateEmail, validateRequired } from '../lib/validation';

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ProfilePage() {
  const { t } = useTranslation();
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const localeId = useId();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [locale, setLocale] = useState<Locale>(user?.locale ?? 'en');
  const [email, setEmail] = useState(user?.email ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // The dialog that asks for the current password, and what the server said about it.
  const [askingPassword, setAskingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // The header's language switcher also saves the language; keep this form in step with it.
  const savedLocale = user?.locale;
  useEffect(() => {
    if (savedLocale) setLocale(savedLocale);
  }, [savedLocale]);

  if (!user) return null;

  // Google owns the name and email of an account that signs in with Google, and the account
  // has no password here. They are shown, not edited: to change them, change them at Google
  // and sign in again. Only the language is left to save. For every other account the
  // password is changed on its own page (ChangePasswordPage).
  const managedByGoogle = user.googleLinked;

  // Each value is compared with what is saved, so putting the old one back counts as no change.
  const nameChanged = !managedByGoogle && displayName.trim() !== user.displayName;
  const emailChanged = !managedByGoogle && email.trim().toLowerCase() !== user.email;
  const hasChanges = nameChanged || locale !== user.locale || emailChanged;
  // A new name or email is confirmed with the current password; a new language is not.
  const needsPassword = nameChanged || emailChanged;

  /** Wraps a field's setter: any edit means the "saved" message no longer describes the form. */
  function editing(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setSavedKey(null);
    };
  }

  /** Checks the fields, then either asks for the password or saves straight away. */
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string | null> = managedByGoogle
      ? {}
      : { displayName: validateRequired(displayName), email: validateEmail(email) };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSavedKey(null);
    if (needsPassword) {
      setPasswordError(null);
      setAskingPassword(true);
    } else {
      void save();
    }
  }

  async function save(currentPassword?: string) {
    setSubmitting(true);
    try {
      await updateProfile({
        ...(managedByGoogle ? {} : { displayName: displayName.trim() }),
        locale,
        ...(emailChanged ? { email: email.trim() } : {}),
        ...(currentPassword === undefined ? {} : { currentPassword }),
      });
      setAskingPassword(false);
      setSavedKey(emailChanged ? 'profile.savedSignedOut' : 'profile.saved');
    } catch (caught) {
      // Nothing was saved. Put the message next to the field it is about, when there is one.
      const code = caught instanceof ApiError ? caught.code : null;
      if (code === 'wrong_current_password' && currentPassword !== undefined) {
        // The dialog stays open for another try.
        setPasswordError(errorKey(caught));
        return;
      }
      setAskingPassword(false);
      if (code === 'email_taken') setFieldErrors((errors) => ({ ...errors, email: errorKey(caught) }));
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
        {managedByGoogle && (
          <>
            <dt>{t('fields.displayName')}</dt>
            <dd>{user.displayName}</dd>
            <dt>{t('fields.email')}</dt>
            <dd>{user.email}</dd>
          </>
        )}
        <dt>{t('profile.signInMethods')}</dt>
        <dd>{methods.join(', ')}</dd>
        <dt>{t('profile.memberSince')}</dt>
        <dd>{memberSince}</dd>
      </dl>

      <form onSubmit={onSubmit} noValidate className="form">
        {formError && <Alert kind="error">{t(formError)}</Alert>}
        {savedKey && <Alert kind="success">{t(savedKey)}</Alert>}
        {managedByGoogle ? (
          <p className="hint">
            {t('profile.googleManaged')}{' '}
            <a href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer">
              {t('profile.googleManagedLink')}
            </a>
          </p>
        ) : (
          <FormField
            label={t('fields.displayName')}
            name="displayName"
            autoComplete="name"
            value={displayName}
            onChange={editing(setDisplayName)}
            errorKey={fieldErrors.displayName}
          />
        )}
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
        {!managedByGoogle && (
          <FormField
            label={t('fields.email')}
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={editing(setEmail)}
            errorKey={fieldErrors.email}
          />
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting || !hasChanges || servicesDown}>
          {t('profile.save')}
        </button>
      </form>

      {!managedByGoogle && (
        <>
          <h2>{t('profile.passwordSection')}</h2>
          <p>
            <Link to="/profile/password">{t('profile.changePassword')}</Link>
          </p>
        </>
      )}

      <h2>{t('profile.appearance')}</h2>
      <ThemeSwitch />

      {/* An outage that starts while the question is open withdraws it: saving cannot work. */}
      {askingPassword && !servicesDown && (
        <PasswordDialog
          title={t('profile.passwordPromptTitle')}
          confirmLabel={t('profile.save')}
          cancelLabel={t('common.cancel')}
          errorKey={passwordError}
          busy={submitting}
          onConfirm={(currentPassword) => void save(currentPassword)}
          onCancel={() => setAskingPassword(false)}
        >
          {t('profile.passwordPromptBody')}
          {emailChanged && ` ${t('profile.passwordPromptSignOut')}`}
        </PasswordDialog>
      )}
    </section>
  );
}
