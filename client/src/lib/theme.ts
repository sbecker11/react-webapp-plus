// Light or dark theme. With no choice saved the stylesheet follows the system setting by
// itself (styles/tokens.css). A choice made on the profile page is kept in this browser's
// localStorage and applied by putting data-theme="light|dark" on <html>.

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

function savedTheme(): Theme | null {
  const value = localStorage.getItem(STORAGE_KEY);
  return value === 'light' || value === 'dark' ? value : null;
}

function systemTheme(): Theme {
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
}

/** The theme on screen now: the saved choice, or the system's when none is saved. */
export function currentTheme(): Theme {
  return savedTheme() ?? systemTheme();
}

/** Call once at startup, before the first render, so the page never flashes the wrong theme. */
export function applySavedTheme(): void {
  const saved = savedTheme();
  if (saved) document.documentElement.dataset.theme = saved;
}

/** Switches theme now and remembers the choice for later visits. */
export function setTheme(theme: Theme): void {
  localStorage.setItem(STORAGE_KEY, theme);
  document.documentElement.dataset.theme = theme;
}
