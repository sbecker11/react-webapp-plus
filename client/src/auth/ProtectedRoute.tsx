import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useServiceDown } from '../status/ServiceStatusContext';
import { useAuth } from './AuthContext';

/**
 * Wraps routes that need a signed-in user. This is a convenience for the visitor;
 * the real access check is on the server (requireUser).
 */
export function ProtectedRoute() {
  const { t } = useTranslation();
  const { status, user, sessionKnown } = useAuth();
  const servicesDown = useServiceDown();
  const location = useLocation();

  // Did this page have a signed-in user at some point? If so and the user is now gone,
  // they logged out while here, and the right place to send them is home, not the login form.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (user) wasSignedIn.current = true;
  }, [user]);

  if (status === 'loading') return <p className="muted">{t('common.loading')}</p>;
  if (!user) {
    // Nobody could say who is signed in because a service is down. Stay here: the session is
    // checked again when the service is back, and a signed-in visitor then sees this page.
    if (!sessionKnown && servicesDown) return <p className="muted">{t('serviceStatus.waiting')}</p>;
    if (wasSignedIn.current) return <Navigate to="/" replace />;
    // Arrived signed out: remember where the visitor was headed so login can send them back.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
