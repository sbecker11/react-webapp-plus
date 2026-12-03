import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { currentLocale } from '../i18n';
import { useServiceDown } from '../status/ServiceStatusContext';

// The slice of Google Identity Services this component uses.
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }): void;
          renderButton(element: HTMLElement, options: Record<string, unknown>): void;
        };
      };
    };
  }
}

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
let scriptLoading: Promise<void> | null = null;

/** Loads Google's script once per page, and only on pages that show the button. */
function loadGoogleScript(): Promise<void> {
  scriptLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GOOGLE_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoading = null;
      reject(new Error('Could not load Google Identity Services'));
    };
    document.head.appendChild(script);
  });
  return scriptLoading;
}

/**
 * "Continue with Google": one button for both registering and logging in.
 * Google hands the page a signed ID token; we pass it to our server, which verifies it
 * and starts a normal session. The page never sees a Google password.
 */
export function GoogleSignIn({ onError }: { onError: (errorKey: string) => void }) {
  const { t } = useTranslation();
  const { googleClientId, loginWithGoogle } = useAuth();
  const servicesDown = useServiceDown();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const locale = currentLocale();

  useEffect(() => {
    if (!googleClientId) return;
    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        const container = buttonRef.current;
        if (cancelled || !container || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: ({ credential }) => {
            loginWithGoogle(credential).catch((error: unknown) => onError(errorKey(error)));
          },
        });
        container.replaceChildren();
        window.google.accounts.id.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          locale,
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [googleClientId, locale, loginWithGoogle, onError]);

  return (
    <div className="google-sign-in">
      {!googleClientId ? (
        <p className="muted">{t('google.notConfigured')}</p>
      ) : loadFailed ? (
        <p className="muted">{t('google.loadFailed')}</p>
      ) : (
        // Google draws this button itself, so it cannot be given `disabled`. `inert` takes it
        // out of reach of mouse and keyboard while signing in cannot work.
        <div ref={buttonRef} className="google-button" inert={servicesDown} />
      )}
      <p className="divider">
        <span>{t('google.or')}</span>
      </p>
    </div>
  );
}
