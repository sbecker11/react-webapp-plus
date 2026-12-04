import { describe, expect, it, vi } from 'vitest';
import { applySavedTheme, currentTheme, setTheme, subscribeToTheme } from './theme';

function systemPrefersDark(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: dark && query === '(prefers-color-scheme: dark)',
  }));
}

describe('theme', () => {
  it('is dark when nothing has been chosen, whatever the system prefers', () => {
    systemPrefersDark(false);

    applySavedTheme();

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(currentTheme()).toBe('dark');
  });

  it('applies a saved choice at startup, whatever the system prefers', () => {
    systemPrefersDark(true);
    localStorage.setItem('theme', 'light');

    applySavedTheme();

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(currentTheme()).toBe('light');
  });

  it('saves and applies a new choice', () => {
    setTheme('light');

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
    expect(currentTheme()).toBe('light');
  });

  it('falls back to dark for a saved value it does not recognise', () => {
    localStorage.setItem('theme', 'purple');

    applySavedTheme();

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(currentTheme()).toBe('dark');
  });

  it('tells its subscribers when the theme changes, and only then', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToTheme(listener);

    setTheme('light');
    setTheme('light');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setTheme('dark');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
