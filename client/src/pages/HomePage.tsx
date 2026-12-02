import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function HomePage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  return (
    <section className="hero">
      <h1>{t('home.title')}</h1>
      <p className="lead">
        {user ? t('home.welcomeBack', { name: user.displayName }) : t('home.intro')}
      </p>
      <div className="actions">
        {user ? (
          <Link className="btn btn-primary" to="/profile">
            {t('home.goToProfile')}
          </Link>
        ) : (
          <>
            <Link className="btn btn-primary" to="/register">
              {t('home.getStarted')}
            </Link>
            <Link className="btn btn-secondary" to="/login">
              {t('home.haveAccount')}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
