import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

/**
 * Wraps routes that need a signed-in user. This is a convenience for the visitor;
 * the real access check is on the server (requireUser).
 */
export function ProtectedRoute() {
  const { t } = useTranslation();
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <p className="muted">{t('common.loading')}</p>;
  // Remember where the visitor was headed so login can send them back.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
