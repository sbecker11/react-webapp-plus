import { useId, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { currentTheme, setTheme, subscribeToTheme, THEMES, type Theme } from '../lib/theme';
import { useServiceDown } from '../status/ServiceStatusContext';

/**
 * Chooses the dark or light theme, from the header of every page. It is a menu, like the
 * language next to it. Takes effect at once and is kept in the browser, so it works signed
 * out too. Signed in, it is also saved on the account.
 */
export function ThemeSwitch() {
  const { t } = useTranslation();
  const id = useId();
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  // Signing in changes the theme too (to the account's), so read it from where it is kept.
  const theme = useSyncExternalStore(subscribeToTheme, currentTheme);

  function onChange(next: Theme) {
    setTheme(next);
    // Signed in: also save it, so other browsers use the same theme.
    // During an outage the choice still applies to this page; it just is not saved.
    if (user && !servicesDown) void updateProfile({ theme: next }).catch(() => undefined);
  }

  return (
    <div className="header-select">
      <label htmlFor={id} className="visually-hidden">
        {t('theme.label')}
      </label>
      <select id={id} value={theme} onChange={(e) => onChange(e.target.value as Theme)}>
        {THEMES.map((option) => (
          <option key={option} value={option}>
            {t(`theme.${option}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
