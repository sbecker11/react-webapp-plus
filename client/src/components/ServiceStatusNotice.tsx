import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ServiceName } from '../api/health';
import { useServiceStatus } from '../status/ServiceStatusContext';
import { Modal } from './Modal';

/**
 * Tells the visitor which back-end services are down. A modal dialog announces each outage;
 * once it is dismissed, a line under the header stays for as long as the outage lasts, so
 * the switched-off buttons are never a mystery. Renders nothing while everything is up.
 */
export function ServiceStatusNotice() {
  const { t } = useTranslation();
  const { unavailable, check } = useServiceStatus();
  // The outages the visitor has already been told about and dismissed.
  const [acknowledged, setAcknowledged] = useState<ServiceName[]>([]);
  const [checking, setChecking] = useState(false);

  // Forget a dismissal once its service is back, so that its next outage is announced again.
  useEffect(() => {
    setAcknowledged((current) =>
      current.every((name) => unavailable.includes(name))
        ? current
        : current.filter((name) => unavailable.includes(name)),
    );
  }, [unavailable]);

  if (unavailable.length === 0) return null;

  const names = unavailable.map((name) => t(`serviceStatus.names.${name}`));

  // Open for any outage not yet dismissed, including one that starts during another.
  if (unavailable.every((name) => acknowledged.includes(name))) {
    return (
      <p className="service-banner" role="status">
        <span className="container">
          {t('serviceStatus.banner', { services: names.join(', ') })}{' '}
          <button type="button" className="btn-link" onClick={() => setAcknowledged([])}>
            {t('serviceStatus.details')}
          </button>
        </span>
      </p>
    );
  }

  async function checkNow() {
    setChecking(true);
    try {
      await check();
    } finally {
      setChecking(false);
    }
  }

  const dismiss = () => setAcknowledged(unavailable);
  const count = unavailable.length;

  return (
    <Modal
      role="alertdialog"
      title={t('serviceStatus.title', { count })}
      onClose={dismiss}
      actions={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void checkNow()}
            disabled={checking}
          >
            {t(checking ? 'serviceStatus.checking' : 'serviceStatus.checkNow')}
          </button>
          <button type="button" className="btn btn-primary" onClick={dismiss} data-autofocus>
            {t('serviceStatus.dismiss')}
          </button>
        </>
      }
    >
      <p>{t('serviceStatus.intro', { count })}</p>
      <ul className="service-list">
        {unavailable.map((name, i) => (
          <li key={name}>
            <strong>{names[i]}</strong>
            {' — '}
            {t(`serviceStatus.effects.${name}`)}
          </li>
        ))}
      </ul>
      <p>{t('serviceStatus.outro')}</p>
    </Modal>
  );
}
