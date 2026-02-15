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
  return (
    <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
      <h4 className="text-sm font-medium text-gray-300">SMTP Configuration</h4>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">SMTP Host *</label>
          <input type="text" value={smtpHost}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpHost(e.target.value)}
            placeholder="smtp.gmail.com"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
            required />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Port</label>
          <input type="number" value={smtpPort}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpPort(e.target.value)}
            placeholder="587"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">Username</label>
          <input type="text" value={smtpUser}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpUser(e.target.value)}
            placeholder="user@gmail.com"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Password {isEdit && '(leave empty to keep)'}</label>
          <input type="password" value={smtpPass}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpPass(e.target.value)}
            placeholder="--------"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input type="checkbox" id="smtpSecure" checked={smtpSecure}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSmtpSecure(e.target.checked)}
          className="rounded bg-gray-900 border-gray-600 text-primary-500" />
        <label htmlFor="smtpSecure" className="text-sm text-gray-300">Use TLS/SSL (port 465)</label>
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">From Address</label>
        <input type="text" value={emailFrom}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmailFrom(e.target.value)}
          placeholder="Traefik Manager <alerts@example.com>"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Recipients * (comma separated)</label>
        <input type="text" value={emailTo}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmailTo(e.target.value)}
          placeholder="admin@example.com, ops@example.com"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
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
  return (
    <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
      <h4 className="text-sm font-medium text-gray-300">Discord Configuration</h4>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Webhook URL * {isEdit && '(leave empty to keep)'}</label>
        <input type="url" value={discordWebhookUrl}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDiscordWebhookUrl(e.target.value)}
          placeholder="https://discord.com/api/webhooks/..."
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required={!isEdit} />
        <p className="text-xs text-gray-500 mt-1">Create a webhook in Discord: Server Settings &rarr; Integrations &rarr; Webhooks</p>
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Bot Username</label>
        <input type="text" value={discordUsername}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDiscordUsername(e.target.value)}
          placeholder="Traefik Manager"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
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
  return (
    <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
      <h4 className="text-sm font-medium text-gray-300">Signal Configuration</h4>
      <p className="text-xs text-gray-500">
        Requires signal-cli-rest-api running. See:{' '}
        <a href="https://github.com/bbernhard/signal-cli-rest-api" target="_blank" rel="noreferrer" className="text-primary-400 hover:underline">
          github.com/bbernhard/signal-cli-rest-api
        </a>
      </p>
      <div>
        <label className="block text-xs text-gray-400 mb-1">API URL *</label>
        <input type="url" value={signalApiUrl}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSignalApiUrl(e.target.value)}
          placeholder="http://signal:8080"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Sender Phone Number *</label>
        <input type="text" value={signalSenderNumber}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSignalSenderNumber(e.target.value)}
          placeholder="+33612345678"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Recipients * (comma separated phone numbers)</label>
        <input type="text" value={signalRecipients}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSignalRecipients(e.target.value)}
          placeholder="+33698765432, +33611223344"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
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
  return (
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-2">Channel Type</label>
      <div className="grid grid-cols-3 gap-2">
        {(['EMAIL', 'DISCORD', 'SIGNAL'] as const).map((t) => {
          const Icon = channelTypeIcons[t];
          const isSelected = type === t;
          return (
            <button key={t} type="button" onClick={() => setType(t)}
              className={`flex items-center justify-center gap-2 p-3 rounded-lg border ${
                isSelected ? 'border-primary-500 bg-primary-500/10 text-primary-400' : 'border-gray-700 text-gray-400 hover:border-gray-600'
              }`}>
              {Icon && <Icon className="w-5 h-5" />}
              <span>{t}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
