// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert } from './DocHelpers';

const HEALTH_METHODS = [
  { label: 'TCP', color: 'bg-green-500/20 text-green-300', descKey: 'methodTcp' },
  { label: 'HEAD', color: 'bg-blue-500/20 text-blue-300', descKey: 'methodHead' },
  { label: 'GET', color: 'bg-purple-500/20 text-purple-300', descKey: 'methodGet' },
  { label: 'ICMP', color: 'bg-cyan-500/20 text-cyan-300', descKey: 'methodIcmp' },
  { label: 'NONE', color: 'bg-gray-500/20 text-gray-300', descKey: 'methodNone' },
] as const;

const STATUSES = [
  { label: 'ONLINE', color: 'bg-green-500/20 text-green-300' },
  { label: 'OFFLINE', color: 'bg-red-500/20 text-red-300' },
  { label: 'UNKNOWN', color: 'bg-gray-500/20 text-gray-300' },
  { label: 'MAINTENANCE', color: 'bg-amber-500/20 text-amber-300' },
] as const;

export default function ServicesSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:services.title')}</h2>
        <p className="text-gray-400">{t('docs:services.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:services.healthCheckMethods')}</h3>
        <div className="space-y-2">
          {HEALTH_METHODS.map(({ label, color, descKey }) => (
            <div key={label} className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
              <span className={`px-2 py-0.5 ${color} rounded text-sm font-mono`}>{label}</span>
              <span className="text-gray-400 text-sm">{t(`docs:services.${descKey}`)}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:services.statuses')}</h3>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(({ label, color }) => (
            <span key={label} className={`px-3 py-1 ${color} rounded-full text-sm`}>{label}</span>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:services.automatedHealthChecks')}</h3>
        <p className="text-gray-300 mb-3">{t('docs:services.automatedHealthChecksDesc')}</p>
        <div className="space-y-2 text-sm text-gray-400">
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:services.bulletInterval', { interval: t('docs:services.bulletIntervalStrong') })}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:services.bulletOffline', { threshold: t('docs:services.bulletOfflineStrong') })}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:services.bulletNotifications')}</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:services.serviceArchiving')}</h3>
        <p className="text-gray-300 mb-3">{t('docs:services.serviceArchivingDesc')}</p>
        <Alert type="info">
          <span>{t('docs:services.serviceArchivingAlertBefore')} <strong>{t('docs:services.serviceArchivingAlertBold')}</strong>{t('docs:services.serviceArchivingAlertAfter')}</span>
        </Alert>
      </div>
    </div>
  );
}
