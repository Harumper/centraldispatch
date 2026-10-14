// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert } from './DocHelpers';

/**
 * Docker in CentralDispatch: the app drives the managed Traefik/WAF containers;
 * there is NO Traefik Docker provider (inert since A1/EXP-01) — applications are
 * declared as services/routes, never discovered from labels.
 */
export default function DockerSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-content-primary mb-2">{t('docs:docker.title')}</h2>
        <p className="text-content-secondary">{t('docs:docker.subtitle')}</p>
      </div>

      <Alert type="info">{t('docs:docker.alertAutoDiscovery')}</Alert>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:docker.configuration')}</h3>
        <ol className="list-decimal list-inside space-y-2 text-neutral">
          <li>{t('docs:docker.configStep1')}</li>
          <li>{t('docs:docker.configStep2')}</li>
          <li>{t('docs:docker.configStep3')}</li>
        </ol>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:docker.dockerLabels')}</h3>
        <p className="text-content-secondary">{t('docs:docker.dockerAccessDesc')}</p>
      </div>

      <Alert type="warning">
        <strong>{t('docs:docker.alertExposedByDefault')}</strong> — {t('docs:docker.alertExposeDesc')}
      </Alert>
    </div>
  );
}
