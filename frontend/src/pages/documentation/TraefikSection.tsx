import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

export default function TraefikSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:traefik.title')}</h2>
        <p className="text-gray-400">{t('docs:traefik.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:traefik.roles')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-gray-800 rounded-lg p-4 border border-primary-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-primary-500" />
              <span className="font-medium text-white">{t('docs:traefik.master')}</span>
            </div>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>&#x2022; {t('docs:traefik.masterBullet1')}</li>
              <li>&#x2022; {t('docs:traefik.masterBullet2')}</li>
              <li>&#x2022; {t('docs:traefik.masterBullet3')}</li>
              <li>&#x2022; {t('docs:traefik.masterBullet4')}</li>
            </ul>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-orange-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-orange-500" />
              <span className="font-medium text-white">{t('docs:traefik.dispatcher')}</span>
            </div>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>&#x2022; {t('docs:traefik.dispatcherBullet1')}</li>
              <li>&#x2022; {t('docs:traefik.dispatcherBullet2')}</li>
              <li>&#x2022; {t('docs:traefik.dispatcherBullet3')}</li>
              <li>&#x2022; {t('docs:traefik.dispatcherBullet4')}</li>
            </ul>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:traefik.entryPoints')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:traefik.entryPointsDesc')}</p>
        <CodeBlock title={t('docs:traefik.entryPointsTitle')}>
{`web:        port 80   (HTTP)     -> Redirect to HTTPS
websecure:  port 443  (HTTPS)    -> TLS termination
ssh:        port 22   (TCP)      -> TCP passthrough
netbird:    port 33073 (UDP)     -> UDP passthrough`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:traefik.lifecycle')}</h3>
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <span className="px-2 py-1 bg-gray-700 text-gray-300 rounded">PENDING</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-blue-500/20 text-blue-300 rounded">Deploy</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-green-500/20 text-green-300 rounded">RUNNING</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-red-500/20 text-red-300 rounded">STOPPED</span>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:traefik.containerUpdates')}</h3>
        <p className="text-gray-300 mb-3">{t('docs:traefik.containerUpdatesDesc')}</p>
        <div className="space-y-2 text-sm text-gray-400">
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">1.</span>
            <span><strong className="text-gray-300">{t('docs:traefik.stepPreflight')}</strong> — {t('docs:traefik.stepPreflightDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">2.</span>
            <span><strong className="text-gray-300">{t('docs:traefik.stepPull')}</strong> — {t('docs:traefik.stepPullDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">3.</span>
            <span><strong className="text-gray-300">{t('docs:traefik.stepStop')}</strong> — {t('docs:traefik.stepStopDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">4.</span>
            <span><strong className="text-gray-300">{t('docs:traefik.stepRemoveDeploy')}</strong> — {t('docs:traefik.stepRemoveDeployDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">5.</span>
            <span><strong className="text-gray-300">{t('docs:traefik.stepVerify')}</strong> — {t('docs:traefik.stepVerifyDesc')}</span>
          </div>
        </div>
        <Alert type="info">
          <span>{t('docs:traefik.alertRollbackBefore')} <strong>{t('docs:traefik.alertRollbackBold')}</strong> {t('docs:traefik.alertRollbackAfter')}</span>
        </Alert>
      </div>
    </div>
  );
}
