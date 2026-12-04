// Light or dark theme, applied by putting data-theme="light|dark" on <html>. Dark is the
// default. A choice made with the header's theme menu is kept in this browser's
// localStorage, so a signed-out page remembers it, and on the account when someone is signed
// in, so it follows them to other browsers (AuthContext applies the account's theme).

export type Theme = 'light' | 'dark';

/** In the order the header's menu lists them. */
export const THEMES: readonly Theme[] = ['dark', 'light'];

/** Used when nothing has been chosen. The server's default for a new account is the same. */
export const DEFAULT_THEME: Theme = 'dark';

const STORAGE_KEY = 'theme';
const listeners = new Set<() => void>();

/** The theme on screen now: the one chosen in this browser, or the default. */
export function currentTheme(): Theme {
  const value = localStorage.getItem(STORAGE_KEY);
  return value === 'light' || value === 'dark' ? value : DEFAULT_THEME;
}

/** Call once at startup, before the first render, so the page never flashes the wrong theme. */
export function applySavedTheme(): void {
  document.documentElement.dataset.theme = currentTheme();
}

/** Switches theme now and remembers the choice for later visits to this browser. */
export function setTheme(theme: Theme): void {
  const changed = theme !== currentTheme();
  localStorage.setItem(STORAGE_KEY, theme);
  document.documentElement.dataset.theme = theme;
  if (changed) listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore: tells a component when the theme changes, whoever changed it. */
export function subscribeToTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
