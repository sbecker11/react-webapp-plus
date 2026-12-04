import { useId, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { currentTheme, setTheme, subscribeToTheme, type Theme } from '../lib/theme';
import { useServiceDown } from '../status/ServiceStatusContext';

/**
 * Switches between the light and dark theme, from the header of every page. Takes effect at
 * once and is kept in the browser, so it works signed out too. Signed in, it is also saved
 * on the account.
 * The label names the theme in use, so it changes with each click. Because the label already
 * carries the state, this is a plain button rather than an on/off switch: "Light theme, off"
 * would be ambiguous to a screen reader. The tooltip says what a click will do.
 */
export function ThemeSwitch() {
  const { t } = useTranslation();
  const labelId = useId();
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  // Signing in changes the theme too (to the account's), so read it from where it is kept.
  const theme = useSyncExternalStore(subscribeToTheme, currentTheme);
  const dark = theme === 'dark';

  function toggle() {
    const next: Theme = dark ? 'light' : 'dark';
    setTheme(next);
    // Signed in: also save it, so other browsers use the same theme.
    // During an outage the choice still applies to this page; it just is not saved.
    if (user && !servicesDown) void updateProfile({ theme: next }).catch(() => undefined);
  }

  return (
    <div className="switch-row">
      <span id={labelId}>{t(dark ? 'theme.dark' : 'theme.light')}</span>
      <button
        type="button"
        aria-labelledby={labelId}
        title={t(dark ? 'theme.switchToLight' : 'theme.switchToDark')}
        className={dark ? 'switch switch-on' : 'switch'}
        onClick={toggle}
      >
        <span className="switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
