import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { LanguageSwitcher } from './LanguageSwitcher';

/** The frame around every page: header, navigation, language switcher. */
export function Layout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const appName = t('app.name');

  useEffect(() => {
    document.title = appName;
  }, [appName]);

  async function onLogout() {
    await logout();
    navigate('/');
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t('nav.skip')}
      </a>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            {appName}
          </Link>
          <nav aria-label={t('nav.main')} className="nav-links">
            <NavLink to="/" end>
              {t('nav.home')}
            </NavLink>
            {user ? (
              <>
                <NavLink to="/profile">{t('nav.profile')}</NavLink>
                <button type="button" className="btn-link" onClick={() => void onLogout()}>
                  {t('nav.logout')}
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login">{t('nav.login')}</NavLink>
                <NavLink to="/register">{t('nav.register')}</NavLink>
              </>
            )}
          </nav>
          <LanguageSwitcher />
        </div>
      </header>
      <main id="main" className="container">
        <Outlet />
      </main>
    </div>
  );
}
