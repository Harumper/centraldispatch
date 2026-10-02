// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert } from './DocHelpers';

export default function NotificationsSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:notifications.title')}</h2>
        <p className="text-gray-400">{t('docs:notifications.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:notifications.channelTypes')}</h3>
        <div className="space-y-2">
          {([
            { label: 'Email', color: 'bg-blue-500/20 text-blue-300', descKey: 'channelEmailDesc' },
            { label: 'Discord', color: 'bg-purple-500/20 text-purple-300', descKey: 'channelDiscordDesc' },
            { label: 'Signal', color: 'bg-green-500/20 text-green-300', descKey: 'channelSignalDesc' },
          ] as const).map(({ label, color, descKey }) => (
            <div key={label} className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
              <span className={`px-2 py-0.5 ${color} rounded text-sm font-mono`}>{label}</span>
              <span className="text-gray-400 text-sm">{t(`docs:notifications.${descKey}`)}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:notifications.supportedEvents')}</h3>
        <div className="space-y-4">
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.containerEvents')}</div>
            <div className="flex flex-wrap gap-2">
              {['Update available', 'Updated', 'Failed', 'Stopped', 'Started'].map((e) => (
                <span key={e} className="text-xs px-2 py-1 rounded bg-blue-500/20 text-blue-300">{e}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.certificateEvents')}</div>
            <div className="flex flex-wrap gap-2">
              {['Expiring', 'Renewed', 'Failed'].map((e) => (
                <span key={e} className="text-xs px-2 py-1 rounded bg-amber-500/20 text-amber-300">{e}</span>
              ))}
              <p className="text-xs text-content-muted mt-2">{t('docs:notifications.certificateEventsNote')}</p>
          </div>
          </div>
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.backupEvents')}</div>
            <div className="flex flex-wrap gap-2">
              {['Completed', 'Failed'].map((e) => (
                <span key={e} className="text-xs px-2 py-1 rounded bg-green-500/20 text-green-300">{e}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.healthEvents')}</div>
            <div className="flex flex-wrap gap-2">
              {['Service unhealthy', 'Service recovered'].map((e) => (
                <span key={e} className="text-xs px-2 py-1 rounded bg-red-500/20 text-red-300">{e}</span>
              ))}
            </div>
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.localDnsEvents')}</div>
            <div className="space-y-1">
              {['TXT blocker missing', 'Sub-domains leaking publicly', 'Technitium unreachable'].map((e) => (
                <div key={e} className="text-sm text-gray-400">• {e}</div>
              ))}
            </div>
          </div>
          </div>
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.systemEvents')}</div>
            <div className="flex flex-wrap gap-2">
              <span className="text-xs px-2 py-1 rounded bg-gray-500/20 text-gray-300">{t('docs:notifications.severityError')}</span>
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:notifications.setup')}</h3>
        <ol className="list-decimal list-inside space-y-2 text-gray-300">
          <li>{t('docs:notifications.setupStep1')}</li>
          <li>{t('docs:notifications.setupStep2Before')} <strong>{t('docs:notifications.setupStep2Bold')}</strong> {t('docs:notifications.setupStep2After')}</li>
          <li>{t('docs:notifications.setupStep3')}</li>
        </ol>
      </div>

      <Alert type="info">
        <span>{t('docs:notifications.alertTransitionsBefore')} <strong>{t('docs:notifications.alertTransitionsBold')}</strong> {t('docs:notifications.alertTransitionsAfter')}</span>
      </Alert>
    </div>
  );
}
