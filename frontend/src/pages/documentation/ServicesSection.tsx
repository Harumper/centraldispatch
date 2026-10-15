// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert } from './DocHelpers';
import TlsPostureDoc from './TlsPostureDoc';

const HEALTH_METHODS = [
  { label: 'TCP', color: 'badge-success', descKey: 'methodTcp' },
  { label: 'HEAD', color: 'bg-blue-500/20 text-blue-300', descKey: 'methodHead' },
  { label: 'GET', color: 'bg-purple-500/20 text-purple-300', descKey: 'methodGet' },
  { label: 'ICMP', color: 'badge-info', descKey: 'methodIcmp' },
  { label: 'NONE', color: 'badge-neutral', descKey: 'methodNone' },
] as const;

const STATUSES = [
  { label: 'ONLINE', color: 'badge-success' },
  { label: 'OFFLINE', color: 'badge-danger' },
  { label: 'UNKNOWN', color: 'badge-neutral' },
  { label: 'MAINTENANCE', color: 'badge-warning' },
] as const;

export default function ServicesSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-content-primary mb-2">{t('docs:services.title')}</h2>
        <p className="text-content-secondary">{t('docs:services.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:services.healthCheckMethods')}</h3>
        <div className="space-y-2">
          {HEALTH_METHODS.map(({ label, color, descKey }) => (
            <div key={label} className="flex items-center gap-3 p-3 bg-surface-secondary rounded-lg border border-border">
              <span className={`px-2 py-0.5 ${color} rounded text-sm font-mono`}>{label}</span>
              <span className="text-content-secondary text-sm">{t(`docs:services.${descKey}`)}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:services.statuses')}</h3>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(({ label, color }) => (
            <span key={label} className={`px-3 py-1 ${color} rounded-full text-sm`}>{label}</span>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:services.automatedHealthChecks')}</h3>
        <p className="text-neutral mb-3">{t('docs:services.automatedHealthChecksDesc')}</p>
        <div className="space-y-2 text-sm text-content-secondary">
          <div className="flex items-start gap-2">
            <span className="text-link mt-0.5">&#x2022;</span>
            <span>{t('docs:services.bulletInterval', { interval: t('docs:services.bulletIntervalStrong') })}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link mt-0.5">&#x2022;</span>
            <span>{t('docs:services.bulletOffline', { threshold: t('docs:services.bulletOfflineStrong') })}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link mt-0.5">&#x2022;</span>
            <span>{t('docs:services.bulletNotifications')}</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:services.serviceArchiving')}</h3>
        <p className="text-neutral mb-3">{t('docs:services.serviceArchivingDesc')}</p>
        <Alert type="info">
          <span>{t('docs:services.serviceArchivingAlertBefore')} <strong>{t('docs:services.serviceArchivingAlertBold')}</strong>{t('docs:services.serviceArchivingAlertAfter')}</span>
        </Alert>
      </div>
      <TlsPostureDoc />{/* Track 2: the backend TLS posture */}
    </div>
  );
}
