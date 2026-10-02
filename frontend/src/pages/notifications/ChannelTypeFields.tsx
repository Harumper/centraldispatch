// SPDX-License-Identifier: AGPL-3.0-or-later
interface EmailFieldsProps {
  isEdit: boolean;
  smtpHost: string;
  setSmtpHost: (v: string) => void;
  smtpPort: string | number;
  setSmtpPort: (v: string) => void;
  smtpSecure: boolean;
  setSmtpSecure: (v: boolean) => void;
  smtpUser: string;
  setSmtpUser: (v: string) => void;
  smtpPass: string;
  setSmtpPass: (v: string) => void;
  emailFrom: string;
  setEmailFrom: (v: string) => void;
  emailTo: string;
  setEmailTo: (v: string) => void;
}

export function EmailFields({
  isEdit, smtpHost, setSmtpHost, smtpPort, setSmtpPort,
  smtpSecure, setSmtpSecure, smtpUser, setSmtpUser,
  smtpPass, setSmtpPass, emailFrom, setEmailFrom, emailTo, setEmailTo,
}: EmailFieldsProps) {
  return (
    <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
      <h4 className="text-sm font-medium text-gray-300">SMTP Configuration</h4>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">SMTP Host *</label>
          <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)}
            placeholder="smtp.gmail.com"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
            required />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Port</label>
          <input type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)}
            placeholder="587"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">Username</label>
          <input type="text" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)}
            placeholder="user@gmail.com"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">
            Password {isEdit && '(leave empty to keep)'}
          </label>
          <input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)}
            placeholder="••••••••"
            className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input type="checkbox" id="smtpSecure" checked={smtpSecure}
          onChange={(e) => setSmtpSecure(e.target.checked)}
          className="rounded bg-gray-900 border-gray-600 text-primary-500" />
        <label htmlFor="smtpSecure" className="text-sm text-gray-300">Use TLS/SSL (port 465)</label>
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">From Address</label>
        <input type="text" value={emailFrom} onChange={(e) => setEmailFrom(e.target.value)}
          placeholder="CentralDispatch <alerts@example.com>"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Recipients * (comma separated)</label>
        <input type="text" value={emailTo} onChange={(e) => setEmailTo(e.target.value)}
          placeholder="admin@example.com, ops@example.com"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required />
      </div>
    </div>
  );
}

interface DiscordFieldsProps {
  isEdit: boolean;
  discordWebhookUrl: string;
  setDiscordWebhookUrl: (v: string) => void;
  discordUsername: string;
  setDiscordUsername: (v: string) => void;
}

export function DiscordFields({
  isEdit, discordWebhookUrl, setDiscordWebhookUrl, discordUsername, setDiscordUsername,
}: DiscordFieldsProps) {
  return (
    <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
      <h4 className="text-sm font-medium text-gray-300">Discord Configuration</h4>
      <div>
        <label className="block text-xs text-gray-400 mb-1">
          Webhook URL * {isEdit && '(leave empty to keep)'}
        </label>
        <input type="url" value={discordWebhookUrl}
          onChange={(e) => setDiscordWebhookUrl(e.target.value)}
          placeholder="https://discord.com/api/webhooks/..."
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required={!isEdit} />
        <p className="text-xs text-gray-500 mt-1">
          Create a webhook in Discord: Server Settings &rarr; Integrations &rarr; Webhooks
        </p>
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Bot Username</label>
        <input type="text" value={discordUsername}
          onChange={(e) => setDiscordUsername(e.target.value)}
          placeholder="CentralDispatch"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500" />
      </div>
    </div>
  );
}

interface SignalFieldsProps {
  signalApiUrl: string;
  setSignalApiUrl: (v: string) => void;
  signalSenderNumber: string;
  setSignalSenderNumber: (v: string) => void;
  signalRecipients: string;
  setSignalRecipients: (v: string) => void;
}

export function SignalFields({
  signalApiUrl, setSignalApiUrl, signalSenderNumber, setSignalSenderNumber,
  signalRecipients, setSignalRecipients,
}: SignalFieldsProps) {
  return (
    <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
      <h4 className="text-sm font-medium text-gray-300">Signal Configuration</h4>
      <p className="text-xs text-gray-500">
        Requires signal-cli-rest-api running. See:{' '}
        <a href="https://github.com/bbernhard/signal-cli-rest-api"
          target="_blank" rel="noreferrer" className="text-primary-400 hover:underline">
          github.com/bbernhard/signal-cli-rest-api
        </a>
      </p>
      <div>
        <label className="block text-xs text-gray-400 mb-1">API URL *</label>
        <input type="url" value={signalApiUrl} onChange={(e) => setSignalApiUrl(e.target.value)}
          placeholder="http://signal:8080"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">Sender Phone Number *</label>
        <input type="text" value={signalSenderNumber}
          onChange={(e) => setSignalSenderNumber(e.target.value)}
          placeholder="+33612345678"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">
          Recipients * (comma separated phone numbers)
        </label>
        <input type="text" value={signalRecipients}
          onChange={(e) => setSignalRecipients(e.target.value)}
          placeholder="+33698765432, +33611223344"
          className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
          required />
      </div>
    </div>
  );
}
