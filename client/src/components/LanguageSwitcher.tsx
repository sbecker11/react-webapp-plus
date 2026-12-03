import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { currentLocale, SUPPORTED_LOCALES, type Locale } from '../i18n';
import { useServiceDown } from '../status/ServiceStatusContext';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const { user, updateProfile } = useAuth();
  const id = useId();
  const servicesDown = useServiceDown();

  function onChange(locale: Locale) {
    void i18n.changeLanguage(locale);
    // Signed in: also save it, so emails and other devices use the same language.
    // During an outage the choice still applies to this page; it just is not saved.
    if (user && !servicesDown) void updateProfile({ locale }).catch(() => undefined);
  }

  return (
    <div className="language-switcher">
      <label htmlFor={id} className="visually-hidden">
        {t('nav.language')}
      </label>
      <select id={id} value={currentLocale()} onChange={(e) => onChange(e.target.value as Locale)}>
        {SUPPORTED_LOCALES.map((locale) => (
          <option key={locale} value={locale}>
            {t(`languages.${locale}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
