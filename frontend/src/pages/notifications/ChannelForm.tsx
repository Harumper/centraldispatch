// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { NotificationChannelType } from '../../types';

interface EmailFormProps {
  smtpHost: string; setSmtpHost: (v: string) => void;
  smtpPort: number | string; setSmtpPort: (v: number | string) => void;
  smtpSecure: boolean; setSmtpSecure: (v: boolean) => void;
  smtpUser: string; setSmtpUser: (v: string) => void;
  smtpPass: string; setSmtpPass: (v: string) => void;
  emailFrom: string; setEmailFrom: (v: string) => void;
  emailTo: string; setEmailTo: (v: string) => void;
  isEdit: boolean;
}

export function EmailForm({
  smtpHost, setSmtpHost, smtpPort, setSmtpPort, smtpSecure, setSmtpSecure,
  smtpUser, setSmtpUser, smtpPass, setSmtpPass, emailFrom, setEmailFrom,
  emailTo, setEmailTo, isEdit,
}: EmailFormProps) {
  const { t } = useTranslation(['notifications']);

  return (
    <div className="space-y-3 p-4 bg-surface-primary rounded-lg">
      <h4 className="text-sm font-medium text-content-secondary">{t('notifications:config.smtpConfiguration')}</h4>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.smtpHost')} *</label>
          <input type="text" value={smtpHost}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpHost(e.target.value)}
            placeholder="smtp.gmail.com"
            className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500"
            required />
        </div>
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.smtpPort')}</label>
          <input type="number" value={smtpPort}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpPort(e.target.value)}
            placeholder="587"
            className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.username')}</label>
          <input type="text" value={smtpUser}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpUser(e.target.value)}
            placeholder="user@gmail.com"
            className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500" />
        </div>
        <div>
          <label className="block text-xs text-content-secondary mb-1">{isEdit ? t('notifications:config.passwordKeep') : t('notifications:config.password')}</label>
          <input type="password" value={smtpPass}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpPass(e.target.value)}
            placeholder="--------"
            className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input type="checkbox" id="smtpSecure" checked={smtpSecure}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpSecure(e.target.checked)}
          className="rounded bg-surface-primary border-border-secondary text-primary-500" />
        <label htmlFor="smtpSecure" className="text-sm text-content-secondary">{t('notifications:config.useTls')}</label>
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.fromAddress')}</label>
        <input type="text" value={emailFrom}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmailFrom(e.target.value)}
          placeholder="CentralDispatch <alerts@example.com>"
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500" />
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.recipientsComma')} *</label>
        <input type="text" value={emailTo}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmailTo(e.target.value)}
          placeholder="admin@example.com, ops@example.com"
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500"
          required />
      </div>
    </div>
  );
}

interface DiscordFormProps {
  discordWebhookUrl: string; setDiscordWebhookUrl: (v: string) => void;
  discordUsername: string; setDiscordUsername: (v: string) => void;
  isEdit: boolean;
}

export function DiscordForm({ discordWebhookUrl, setDiscordWebhookUrl, discordUsername, setDiscordUsername, isEdit }: DiscordFormProps) {
  const { t } = useTranslation(['notifications']);

  return (
    <div className="space-y-3 p-4 bg-surface-primary rounded-lg">
      <h4 className="text-sm font-medium text-content-secondary">{t('notifications:config.discordConfiguration')}</h4>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{isEdit ? t('notifications:config.webhookKeep') : t('notifications:config.webhookUrl')} *</label>
        <input type="url" value={discordWebhookUrl}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDiscordWebhookUrl(e.target.value)}
          placeholder="https://discord.com/api/webhooks/..."
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500"
          required={!isEdit} />
        <p className="text-xs text-content-muted mt-1">{t('notifications:config.discordWebhookHint')}</p>
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.botUsername')}</label>
        <input type="text" value={discordUsername}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDiscordUsername(e.target.value)}
          placeholder="CentralDispatch"
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500" />
      </div>
    </div>
  );
}

interface SignalFormProps {
  signalApiUrl: string; setSignalApiUrl: (v: string) => void;
  signalSenderNumber: string; setSignalSenderNumber: (v: string) => void;
  signalRecipients: string; setSignalRecipients: (v: string) => void;
}

export function SignalForm({ signalApiUrl, setSignalApiUrl, signalSenderNumber, setSignalSenderNumber, signalRecipients, setSignalRecipients }: SignalFormProps) {
  const { t } = useTranslation(['notifications']);

  return (
    <div className="space-y-3 p-4 bg-surface-primary rounded-lg">
      <h4 className="text-sm font-medium text-content-secondary">{t('notifications:config.signalConfiguration')}</h4>
      <p className="text-xs text-content-muted">
        {t('notifications:config.signalDescription')}{' '}
        <a href="https://github.com/bbernhard/signal-cli-rest-api" target="_blank" rel="noreferrer" className="text-primary-400 hover:underline">
          github.com/bbernhard/signal-cli-rest-api
        </a>
      </p>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.apiUrl')} *</label>
        <input type="url" value={signalApiUrl}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSignalApiUrl(e.target.value)}
          placeholder="http://signal:8080"
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500"
          required />
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.senderPhone')} *</label>
        <input type="text" value={signalSenderNumber}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSignalSenderNumber(e.target.value)}
          placeholder="+33612345678"
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500"
          required />
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.recipientsPhoneComma')} *</label>
        <input type="text" value={signalRecipients}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSignalRecipients(e.target.value)}
          placeholder="+33698765432, +33611223344"
          className="w-full bg-surface-secondary border border-border rounded px-2 py-1.5 text-sm text-content-primary focus:outline-none focus:border-primary-500"
          required />
      </div>
    </div>
  );
}

interface ChannelTypeSelectorProps {
  type: NotificationChannelType;
  setType: (v: NotificationChannelType) => void;
  channelTypeIcons: Record<string, React.ComponentType<{ className?: string }>>;
}

export function ChannelTypeSelector({ type, setType, channelTypeIcons }: ChannelTypeSelectorProps) {
  const { t } = useTranslation(['notifications']);

  return (
    <div>
      <label className="block text-sm font-medium text-content-secondary mb-2">{t('notifications:modal.channelType')}</label>
      <div className="grid grid-cols-3 gap-2">
        {(['EMAIL', 'DISCORD', 'SIGNAL'] as const).map((ct) => {
          const Icon = channelTypeIcons[ct];
          const isSelected = type === ct;
          return (
            <button key={ct} type="button" onClick={() => setType(ct)}
              className={`flex items-center justify-center gap-2 p-3 rounded-lg border ${
                isSelected ? 'border-primary-500 bg-primary-500/10 text-primary-400' : 'border-border text-content-secondary hover:border-border-secondary'
              }`}>
              {Icon && <Icon className="w-5 h-5" />}
              <span>{ct}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
