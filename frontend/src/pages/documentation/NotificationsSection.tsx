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
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-sm font-mono">Email</span>
            <span className="text-gray-400 text-sm">SMTP-based email delivery</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-sm font-mono">Discord</span>
            <span className="text-gray-400 text-sm">Webhook integration for Discord channels</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-sm font-mono">Signal</span>
            <span className="text-gray-400 text-sm">Messaging via Signal CLI API</span>
          </div>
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
          </div>
          <div>
            <div className="text-sm font-medium text-primary-400 mb-2">{t('docs:notifications.systemEvents')}</div>
            <div className="flex flex-wrap gap-2">
              <span className="text-xs px-2 py-1 rounded bg-gray-500/20 text-gray-300">Error</span>
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:notifications.setup')}</h3>
        <ol className="list-decimal list-inside space-y-2 text-gray-300">
          <li>Create a notification channel and provide the required credentials (SMTP settings, webhook URL, etc.)</li>
          <li>Use the <strong>Test Connection</strong> button to verify delivery</li>
          <li>Subscribe the channel to the event categories you want to monitor</li>
        </ol>
      </div>

      <Alert type="info">
        <span>{t('docs:notifications.alertTransitionsBefore')} <strong>{t('docs:notifications.alertTransitionsBold')}</strong> {t('docs:notifications.alertTransitionsAfter')}</span>
      </Alert>
    </div>
  );
}
