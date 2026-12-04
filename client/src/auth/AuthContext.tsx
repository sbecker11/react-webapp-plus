import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authApi from '../api/auth';
import type { ProfileChanges, User } from '../api/auth';
import i18n, { currentLocale, type Locale } from '../i18n';
import { currentTheme, setTheme } from '../lib/theme';
import { useServiceDown, useServiceStatus } from '../status/ServiceStatusContext';

interface AuthContextValue {
  /** 'loading' while a check for an existing session is running. */
  status: 'loading' | 'ready';
  user: User | null;
  /**
   * False when the session check could not get an answer, so `user` being null does not
   * mean "signed out". It is asked again when the services it needs are back.
   */
  sessionKnown: boolean;
  /** null when the server has no Google client id, i.e. Google sign-in is off. */
  googleClientId: string | null;
  register(input: { email: string; password: string; displayName: string }): Promise<void>;
  login(email: string, password: string): Promise<void>;
  loginWithGoogle(credential: string): Promise<void>;
  logout(): Promise<void>;
  updateProfile(changes: ProfileChanges): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** A signed-in user's saved language wins over the browser's. */
function applyLanguageOf(user: User | null): void {
  if (user && user.locale !== currentLocale()) void i18n.changeLanguage(user.locale);
}

/** So does their saved theme. Signed out, the browser keeps showing the last one. */
function applyThemeOf(user: User | null): void {
  if (user) setTheme(user.theme);
}

/** Holds who is signed in. The session itself lives in an httpOnly cookie the page cannot read. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [sessionKnown, setSessionKnown] = useState(false);
  const { check: checkServices } = useServiceStatus();
  const servicesDown = useServiceDown();

  // Every caller has just heard from the server who is signed in, so the session is known.
  const setUser = useCallback((next: User | null) => {
    applyLanguageOf(next);
    applyThemeOf(next);
    setUserState(next);
    setSessionKnown(true);
  }, []);

  // The services came back while the session is still unknown: ask again. The status is
  // changed during this render, not in an effect, so no route ever sees "ready, nobody
  // signed in, nothing down" in between and sends a signed-in visitor to the login form.
  const [wereDown, setWereDown] = useState(servicesDown);
  if (wereDown !== servicesDown) {
    setWereDown(servicesDown);
    if (!servicesDown && !sessionKnown) setStatus('loading');
  }

  useEffect(() => {
    if (status !== 'loading') return;
    let cancelled = false;
    void (async () => {
      const [session, config] = await Promise.all([
        authApi.fetchCurrentUser().then(
          (currentUser) => ({ known: true, user: currentUser }),
          () => ({ known: false, user: null }),
        ),
        authApi.fetchPublicConfig().catch(() => null),
      ]);
      // No answer about the session. Learn whether a service is down before the routes
      // decide where this visitor belongs.
      if (!session.known) await checkServices();
      if (cancelled) return;
      if (session.known) setUser(session.user);
      if (config) setGoogleClientId(config.googleClientId);
      setStatus('ready');
    })();
    return () => {
      cancelled = true;
    };
  }, [status, setUser, checkServices]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionKnown,
      googleClientId,
      async register(input) {
        // A new account starts with the language and theme the page is showing.
        setUser(await authApi.register({ ...input, locale: currentLocale(), theme: currentTheme() }));
      },
      async login(email, password) {
        setUser(await authApi.login({ email, password }));
      },
      async loginWithGoogle(credential) {
        setUser(await authApi.loginWithGoogle({ credential, locale: currentLocale(), theme: currentTheme() }));
      },
      async logout() {
        await authApi.logout();
        setUser(null);
      },
      async updateProfile(changes) {
        setUser(await authApi.updateProfile(changes));
      },
    }),
    [status, user, sessionKnown, googleClientId, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
