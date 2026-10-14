// SPDX-License-Identifier: AGPL-3.0-or-later
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';
import { CodeBlock } from './DocHelpers';

export default function TraefikSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-content-primary mb-2">{t('docs:traefik.title')}</h2>
        <p className="text-content-secondary">{t('docs:traefik.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:traefik.roles')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-surface-secondary rounded-lg p-4 border border-primary-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-primary-500" />
              <span className="font-medium text-content-primary">{t('docs:traefik.master')}</span>
            </div>
            <ul className="text-sm text-content-secondary space-y-1">
              <li>&#x2022; {t('docs:traefik.masterBullet1')}</li>
              <li>&#x2022; {t('docs:traefik.masterBullet2')}</li>
              <li>&#x2022; {t('docs:traefik.masterBullet3')}</li>
              <li>&#x2022; {t('docs:traefik.masterBullet4')}</li>
            </ul>
          </div>
          <div className="bg-surface-secondary rounded-lg p-4 border border-orange-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-orange-500" />
              <span className="font-medium text-content-primary">{t('docs:traefik.dispatcher')}</span>
            </div>
            <ul className="text-sm text-content-secondary space-y-1">
              <li>&#x2022; {t('docs:traefik.dispatcherBullet1')}</li>
              <li>&#x2022; {t('docs:traefik.dispatcherBullet2')}</li>
              <li>&#x2022; {t('docs:traefik.dispatcherBullet3')}</li>
              <li>&#x2022; {t('docs:traefik.dispatcherBullet4')}</li>
            </ul>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:traefik.entryPoints')}</h3>
        <p className="text-content-secondary mb-3">{t('docs:traefik.entryPointsDesc')}</p>
        <CodeBlock title={t('docs:traefik.entryPointsTitle')}>
{`web:        port 80   (HTTP)     -> Redirect to HTTPS
websecure:  port 443  (HTTPS)    -> TLS termination
ssh:        port 22   (TCP)      -> TCP passthrough
netbird:    port 33073 (UDP)     -> UDP passthrough`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:traefik.lifecycle')}</h3>
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <span className="px-2 py-1 bg-surface-tertiary text-neutral rounded">PENDING</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 bg-blue-500/20 text-blue-300 rounded">Deploy</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-success rounded">RUNNING</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-danger rounded">STOPPED</span>
        </div>
      </div>

    </div>
  );
}
