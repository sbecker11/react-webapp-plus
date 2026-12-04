import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useServiceDown } from '../status/ServiceStatusContext';
import { ConfirmDialog } from './ConfirmDialog';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ServiceStatusNotice } from './ServiceStatusNotice';
import { ThemeSwitch } from './ThemeSwitch';

/** The frame around every page: header, navigation, theme switch, language switcher. */
export function Layout() {
  const { t } = useTranslation();
  const { user, sessionKnown, logout } = useAuth();
  const servicesDown = useServiceDown();
  // A page loaded during an outage cannot tell who is signed in. Until it can, it offers
  // neither "Log out" nor "Log in": either one would be a guess.
  const sessionPending = !user && !sessionKnown && servicesDown;
  const navigate = useNavigate();
  const appName = t('app.name');
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.title = appName;
  }, [appName]);

  /** Leaves whatever page is open for the home page, then asks. Nothing is sent yet. */
  function onLogoutClick() {
    navigate('/');
    setConfirmingLogout(true);
  }

  async function onConfirmLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/');
    } finally {
      setLoggingOut(false);
      setConfirmingLogout(false);
    }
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
                <button
                  type="button"
                  className="btn-link"
                  onClick={onLogoutClick}
                  disabled={servicesDown}
                >
                  {t('nav.logout')}
                </button>
              </>
            ) : sessionPending ? null : (
              <>
                <NavLink to="/login">{t('nav.login')}</NavLink>
                <NavLink to="/register">{t('nav.register')}</NavLink>
              </>
            )}
          </nav>
          <ThemeSwitch />
          <LanguageSwitcher />
        </div>
      </header>
      <ServiceStatusNotice />
      <main id="main" className="container">
        <Outlet />
      </main>
      {/* An outage that starts while the question is open withdraws it: logging out cannot work. */}
      {confirmingLogout && !servicesDown && (
        <ConfirmDialog
          title={t('logout.confirmTitle')}
          confirmLabel={t('nav.logout')}
          cancelLabel={t('common.cancel')}
          busy={loggingOut}
          onConfirm={() => void onConfirmLogout()}
          onCancel={() => setConfirmingLogout(false)}
        />
      )}
    </div>
  );
}
