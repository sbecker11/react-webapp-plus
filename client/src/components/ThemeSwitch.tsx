import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { currentTheme, setTheme, type Theme } from '../lib/theme';

/**
 * Switches between the light and dark theme. Takes effect at once; there is nothing to save.
 * The label names the theme in use, so it changes with each click. Because the label already
 * carries the state, this is a plain button rather than an on/off switch: "Light theme, off"
 * would be ambiguous to a screen reader. The tooltip says what a click will do.
 */
export function ThemeSwitch() {
  const { t } = useTranslation();
  const labelId = useId();
  const [theme, setThemeState] = useState<Theme>(currentTheme);
  const dark = theme === 'dark';

  function toggle() {
    const next: Theme = dark ? 'light' : 'dark';
    setTheme(next);
    setThemeState(next);
  }

  return (
    <div className="switch-row">
      <span id={labelId}>{t(dark ? 'profile.darkTheme' : 'profile.lightTheme')}</span>
      <button
        type="button"
        aria-labelledby={labelId}
        title={t(dark ? 'profile.switchToLight' : 'profile.switchToDark')}
        className={dark ? 'switch switch-on' : 'switch'}
        onClick={toggle}
      >
        <span className="switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
