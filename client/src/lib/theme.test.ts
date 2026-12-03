import { describe, expect, it, vi } from 'vitest';
import { applySavedTheme, currentTheme, setTheme } from './theme';

function systemPrefersDark(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: dark && query === '(prefers-color-scheme: dark)',
  }));
}

describe('theme', () => {
  it('follows the system when nothing has been chosen', () => {
    systemPrefersDark(true);
    applySavedTheme();

    // No attribute: the stylesheet follows the system by itself.
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(currentTheme()).toBe('dark');

    systemPrefersDark(false);
    expect(currentTheme()).toBe('light');
  });

  it('applies a saved choice at startup, whatever the system prefers', () => {
    systemPrefersDark(true);
    localStorage.setItem('theme', 'light');

    applySavedTheme();

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(currentTheme()).toBe('light');
  });

  it('saves and applies a new choice', () => {
    setTheme('dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(currentTheme()).toBe('dark');
  });

  it('ignores a saved value it does not recognise', () => {
    systemPrefersDark(false);
    localStorage.setItem('theme', 'purple');

    applySavedTheme();

    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(currentTheme()).toBe('light');
  });
});
