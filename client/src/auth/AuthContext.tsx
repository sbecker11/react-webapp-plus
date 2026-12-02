import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authApi from '../api/auth';
import type { User } from '../api/auth';
import i18n, { currentLocale, type Locale } from '../i18n';

interface AuthContextValue {
  /** 'loading' until the first check for an existing session finishes. */
  status: 'loading' | 'ready';
  user: User | null;
  /** null when the server has no Google client id, i.e. Google sign-in is off. */
  googleClientId: string | null;
  register(input: { email: string; password: string; displayName: string }): Promise<void>;
  login(email: string, password: string): Promise<void>;
  loginWithGoogle(credential: string): Promise<void>;
  logout(): Promise<void>;
  updateProfile(changes: { displayName?: string; locale?: Locale }): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** A signed-in user's saved language wins over the browser's. */
function applyLanguageOf(user: User | null): void {
  if (user && user.locale !== currentLocale()) void i18n.changeLanguage(user.locale);
}

/** Holds who is signed in. The session itself lives in an httpOnly cookie the page cannot read. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);

  const setUser = useCallback((next: User | null) => {
    applyLanguageOf(next);
    setUserState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      // If the server is unreachable, show the app signed out rather than a blank page.
      authApi.fetchCurrentUser().catch(() => null),
      authApi.fetchPublicConfig().catch(() => ({ googleClientId: null })),
    ]).then(([currentUser, config]) => {
      if (cancelled) return;
      setUser(currentUser);
      setGoogleClientId(config.googleClientId);
      setStatus('ready');
    });
    return () => {
      cancelled = true;
    };
  }, [setUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      googleClientId,
      async register(input) {
        setUser(await authApi.register({ ...input, locale: currentLocale() }));
      },
      async login(email, password) {
        setUser(await authApi.login({ email, password }));
      },
      async loginWithGoogle(credential) {
        setUser(await authApi.loginWithGoogle({ credential, locale: currentLocale() }));
      },
      async logout() {
        await authApi.logout();
        setUser(null);
      },
      async updateProfile(changes) {
        setUser(await authApi.updateProfile(changes));
      },
    }),
    [status, user, googleClientId, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
