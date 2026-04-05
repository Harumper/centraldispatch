import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { notificationsApi } from '../../services/api';
import type { NotificationChannel } from '../../types/models';

interface ChannelConfigTabProps {
  channel: NotificationChannel;
  onRefresh: () => void;
}

function MaskedValue({ value, label }: { value: string | null | undefined; label: string }) {
  return (
    <div>
      <label className="block text-sm text-gray-400 mb-1">{label}</label>
      <div className="p-4 bg-gray-900/50 rounded-lg text-gray-300 font-mono text-sm">
        {value ? '********' : <span className="text-gray-500">Not set</span>}
      </div>
    </div>
  );
}

function ReadOnlyField({ value, label }: { value: string | number | null | undefined; label: string }) {
  return (
    <div>
      <label className="block text-sm text-gray-400 mb-1">{label}</label>
      <div className="p-4 bg-gray-900/50 rounded-lg text-gray-300 text-sm">
        {value ?? <span className="text-gray-500">Not set</span>}
      </div>
    </div>
  );
}

const inputClass = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function ChannelConfigTab({ channel, onRefresh }: ChannelConfigTabProps) {
  const [editing, setEditing] = useState(false);

  // Email fields
  const [smtpHost, setSmtpHost] = useState(channel.smtpHost || '');
  const [smtpPort, setSmtpPort] = useState<number | string>(channel.smtpPort || 587);
  const [smtpSecure, setSmtpSecure] = useState(channel.smtpSecure);
  const [smtpUser, setSmtpUser] = useState(channel.smtpUser || '');
  const [smtpPass, setSmtpPass] = useState('');
  const [emailFrom, setEmailFrom] = useState(channel.emailFrom || '');
  const [emailTo, setEmailTo] = useState(channel.emailTo?.join(', ') || '');

  // Discord fields
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState('');
  const [discordUsername, setDiscordUsername] = useState(channel.discordUsername || 'Traefik Manager');

  // Signal fields
  const [signalApiUrl, setSignalApiUrl] = useState(channel.signalApiUrl || '');
  const [signalSenderNumber, setSignalSenderNumber] = useState(channel.signalSenderNumber || '');
  const [signalRecipients, setSignalRecipients] = useState(channel.signalRecipients?.join(', ') || '');

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => notificationsApi.updateChannel(channel.id, data),
    onSuccess: () => {
      toast.success('Configuration updated');
      setEditing(false);
      onRefresh();
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to update'),
  });

  const handleSave = () => {
    const data: Record<string, unknown> = {};
    if (channel.type === 'EMAIL') {
      data.smtpHost = smtpHost; data.smtpPort = parseInt(String(smtpPort)) || 587;
      data.smtpSecure = smtpSecure; data.smtpUser = smtpUser || undefined;
      if (smtpPass) data.smtpPass = smtpPass;
      data.emailFrom = emailFrom;
      data.emailTo = emailTo.split(',').map(e => e.trim()).filter(Boolean);
    } else if (channel.type === 'DISCORD') {
      if (discordWebhookUrl) data.discordWebhookUrl = discordWebhookUrl;
      data.discordUsername = discordUsername;
    } else if (channel.type === 'SIGNAL') {
      data.signalApiUrl = signalApiUrl; data.signalSenderNumber = signalSenderNumber;
      data.signalRecipients = signalRecipients.split(',').map(r => r.trim()).filter(Boolean);
    }
    updateMutation.mutate(data);
  };

  const handleCancel = () => {
    setSmtpHost(channel.smtpHost || ''); setSmtpPort(channel.smtpPort || 587);
    setSmtpSecure(channel.smtpSecure); setSmtpUser(channel.smtpUser || '');
    setSmtpPass(''); setEmailFrom(channel.emailFrom || '');
    setEmailTo(channel.emailTo?.join(', ') || '');
    setDiscordWebhookUrl(''); setDiscordUsername(channel.discordUsername || 'Traefik Manager');
    setSignalApiUrl(channel.signalApiUrl || ''); setSignalSenderNumber(channel.signalSenderNumber || '');
    setSignalRecipients(channel.signalRecipients?.join(', ') || '');
    setEditing(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
          {channel.type} Configuration
        </h3>
        {!editing && (
          <button onClick={() => setEditing(true)}
            className="text-sm text-primary-400 hover:text-primary-300">Edit</button>
        )}
      </div>

      <div className="space-y-5">
        {channel.type === 'EMAIL' && (
          editing ? (
            <EmailEditFields smtpHost={smtpHost} setSmtpHost={setSmtpHost} smtpPort={smtpPort} setSmtpPort={setSmtpPort}
              smtpSecure={smtpSecure} setSmtpSecure={setSmtpSecure} smtpUser={smtpUser} setSmtpUser={setSmtpUser}
              smtpPass={smtpPass} setSmtpPass={setSmtpPass} emailFrom={emailFrom} setEmailFrom={setEmailFrom}
              emailTo={emailTo} setEmailTo={setEmailTo} />
          ) : (
            <EmailReadFields channel={channel} />
          )
        )}
        {channel.type === 'DISCORD' && (
          editing ? (
            <DiscordEditFields webhookUrl={discordWebhookUrl} setWebhookUrl={setDiscordWebhookUrl}
              username={discordUsername} setUsername={setDiscordUsername} />
          ) : (
            <DiscordReadFields channel={channel} />
          )
        )}
        {channel.type === 'SIGNAL' && (
          editing ? (
            <SignalEditFields apiUrl={signalApiUrl} setApiUrl={setSignalApiUrl}
              senderNumber={signalSenderNumber} setSenderNumber={setSignalSenderNumber}
              recipients={signalRecipients} setRecipients={setSignalRecipients} />
          ) : (
            <SignalReadFields channel={channel} />
          )
        )}
      </div>

      {editing && (
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-700">
          <button onClick={handleCancel} className="px-4 py-2 text-gray-300 hover:text-white">Cancel</button>
          <button onClick={handleSave} disabled={updateMutation.isPending}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors">
            {updateMutation.isPending ? 'Saving...' : 'Save'}
          </button>
        </div>
      )}
    </div>
  );
}

function EmailReadFields({ channel }: { channel: NotificationChannel }) {
  return (
    <>
      <ReadOnlyField label="SMTP Host" value={channel.smtpHost} />
      <div className="grid grid-cols-2 gap-4">
        <ReadOnlyField label="Port" value={channel.smtpPort} />
        <ReadOnlyField label="TLS/SSL" value={channel.smtpSecure ? 'Yes' : 'No'} />
      </div>
      <ReadOnlyField label="Username" value={channel.smtpUser} />
      <MaskedValue label="Password" value={channel.smtpUser ? 'set' : null} />
      <ReadOnlyField label="From Address" value={channel.emailFrom} />
      <ReadOnlyField label="Recipients" value={channel.emailTo?.join(', ')} />
    </>
  );
}

interface EmailEditProps {
  smtpHost: string; setSmtpHost: (v: string) => void;
  smtpPort: number | string; setSmtpPort: (v: number | string) => void;
  smtpSecure: boolean; setSmtpSecure: (v: boolean) => void;
  smtpUser: string; setSmtpUser: (v: string) => void;
  smtpPass: string; setSmtpPass: (v: string) => void;
  emailFrom: string; setEmailFrom: (v: string) => void;
  emailTo: string; setEmailTo: (v: string) => void;
}

function EmailEditFields({ smtpHost, setSmtpHost, smtpPort, setSmtpPort, smtpSecure, setSmtpSecure,
  smtpUser, setSmtpUser, smtpPass, setSmtpPass, emailFrom, setEmailFrom, emailTo, setEmailTo }: EmailEditProps) {
  return (
    <>
      <div>
        <label className="block text-sm text-gray-400 mb-1">SMTP Host</label>
        <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)}
          placeholder="smtp.gmail.com" className={inputClass} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-gray-400 mb-1">Port</label>
          <input type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)}
            className={inputClass} />
        </div>
        <div className="flex items-end pb-1">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={smtpSecure} onChange={(e) => setSmtpSecure(e.target.checked)}
              className="rounded bg-gray-900 border-gray-600 text-primary-500" />
            <span className="text-sm text-gray-300">TLS/SSL</span>
          </label>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-gray-400 mb-1">Username</label>
          <input type="text" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)}
            className={inputClass} />
        </div>
        <div>
          <label className="block text-sm text-gray-400 mb-1">Password (leave empty to keep)</label>
          <input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)}
            placeholder="********" className={inputClass} />
        </div>
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1">From Address</label>
        <input type="text" value={emailFrom} onChange={(e) => setEmailFrom(e.target.value)}
          className={inputClass} />
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1">Recipients (comma separated)</label>
        <input type="text" value={emailTo} onChange={(e) => setEmailTo(e.target.value)}
          className={inputClass} />
      </div>
    </>
  );
}

function DiscordReadFields({ channel }: { channel: NotificationChannel }) {
  return (
    <>
      <MaskedValue label="Webhook URL" value={channel.discordWebhookUrl} />
      <ReadOnlyField label="Bot Username" value={channel.discordUsername} />
    </>
  );
}

interface DiscordEditProps {
  webhookUrl: string; setWebhookUrl: (v: string) => void;
  username: string; setUsername: (v: string) => void;
}

function DiscordEditFields({ webhookUrl, setWebhookUrl, username, setUsername }: DiscordEditProps) {
  return (
    <>
      <div>
        <label className="block text-sm text-gray-400 mb-1">Webhook URL (leave empty to keep)</label>
        <input type="url" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)}
          placeholder="https://discord.com/api/webhooks/..." className={inputClass} />
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1">Bot Username</label>
        <input type="text" value={username} onChange={(e) => setUsername(e.target.value)}
          className={inputClass} />
      </div>
    </>
  );
}

function SignalReadFields({ channel }: { channel: NotificationChannel }) {
  return (
    <>
      <ReadOnlyField label="API URL" value={channel.signalApiUrl} />
      <ReadOnlyField label="Sender Number" value={channel.signalSenderNumber} />
      <ReadOnlyField label="Recipients" value={channel.signalRecipients?.join(', ')} />
    </>
  );
}

interface SignalEditProps {
  apiUrl: string; setApiUrl: (v: string) => void;
  senderNumber: string; setSenderNumber: (v: string) => void;
  recipients: string; setRecipients: (v: string) => void;
}

function SignalEditFields({ apiUrl, setApiUrl, senderNumber, setSenderNumber, recipients, setRecipients }: SignalEditProps) {
  return (
    <>
      <div>
        <label className="block text-sm text-gray-400 mb-1">API URL</label>
        <input type="url" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)}
          placeholder="http://signal:8080" className={inputClass} />
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1">Sender Phone Number</label>
        <input type="text" value={senderNumber} onChange={(e) => setSenderNumber(e.target.value)}
          placeholder="+33612345678" className={inputClass} />
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1">Recipients (comma separated)</label>
        <input type="text" value={recipients} onChange={(e) => setRecipients(e.target.value)}
          placeholder="+33698765432, +33611223344" className={inputClass} />
      </div>
    </>
  );
}
