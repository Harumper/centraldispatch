import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { notificationsApi } from '../../services/api';
import { channelTypeIcons, eventCategories } from './constants';
import { EmailForm, DiscordForm, SignalForm, ChannelTypeSelector } from './ChannelForm';
import type { NotificationChannel, NotificationChannelType, NotificationEvent } from '../../types';

interface EventOption {
  value: NotificationEvent;
  label: string;
}

interface ChannelModalProps {
  channel: NotificationChannel | null;
  events: EventOption[];
  onClose: () => void;
  onSaved: () => void;
}

export default function ChannelModal({ channel, events, onClose, onSaved }: ChannelModalProps) {
  const { t } = useTranslation(['notifications', 'common']);
  const isEdit = !!channel;
  const [type, setType] = useState<NotificationChannelType>(channel?.type || 'EMAIL');
  const [name, setName] = useState<string>(channel?.name || '');
  const [description, setDescription] = useState<string>(channel?.description || '');
  const [enabled, setEnabled] = useState<boolean>(channel?.enabled ?? true);
  const [selectedEvents, setSelectedEvents] = useState<NotificationEvent[]>(channel?.events || []);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Email fields
  const [smtpHost, setSmtpHost] = useState<string>(channel?.smtpHost || '');
  const [smtpPort, setSmtpPort] = useState<number | string>(channel?.smtpPort || 587);
  const [smtpSecure, setSmtpSecure] = useState<boolean>(channel?.smtpSecure || false);
  const [smtpUser, setSmtpUser] = useState<string>(channel?.smtpUser || '');
  const [smtpPass, setSmtpPass] = useState<string>('');
  const [emailFrom, setEmailFrom] = useState<string>(channel?.emailFrom || '');
  const [emailTo, setEmailTo] = useState<string>(channel?.emailTo?.join(', ') || '');

  // Discord fields
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState<string>('');
  const [discordUsername, setDiscordUsername] = useState<string>(channel?.discordUsername || 'CentralDispatch');

  // Signal fields
  const [signalApiUrl, setSignalApiUrl] = useState<string>(channel?.signalApiUrl || '');
  const [signalSenderNumber, setSignalSenderNumber] = useState<string>(channel?.signalSenderNumber || '');
  const [signalRecipients, setSignalRecipients] = useState<string>(channel?.signalRecipients?.join(', ') || '');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const data: Record<string, unknown> = {
        name: name.trim(), type, enabled,
        description: description.trim() || undefined,
        events: selectedEvents,
      };
      if (type === 'EMAIL') {
        data.smtpHost = smtpHost; data.smtpPort = parseInt(String(smtpPort)) || 587;
        data.smtpSecure = smtpSecure; data.smtpUser = smtpUser || undefined;
        if (smtpPass) data.smtpPass = smtpPass;
        data.emailFrom = emailFrom;
        data.emailTo = emailTo.split(',').map(e => e.trim()).filter(Boolean);
      } else if (type === 'DISCORD') {
        if (discordWebhookUrl) data.discordWebhookUrl = discordWebhookUrl;
        data.discordUsername = discordUsername;
      } else if (type === 'SIGNAL') {
        data.signalApiUrl = signalApiUrl; data.signalSenderNumber = signalSenderNumber;
        data.signalRecipients = signalRecipients.split(',').map(r => r.trim()).filter(Boolean);
      }

      if (isEdit && channel) {
        await notificationsApi.updateChannel(channel.id, data);
        toast.success(t('notifications:modal.channelUpdated'));
      } else {
        await notificationsApi.createChannel(data);
        toast.success(t('notifications:modal.channelCreated'));
      }
      onSaved();
    } catch (err) {
      const error = err as { response?: { data?: { error?: string } } };
      toast.error(error.response?.data?.error || t('notifications:modal.failedSave'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleEvent = (eventValue: NotificationEvent): void => {
    setSelectedEvents(prev =>
      prev.includes(eventValue) ? prev.filter(e => e !== eventValue) : [...prev, eventValue]
    );
  };

  const toggleAllEvents = (): void => {
    const allEvents = events.map(e => e.value);
    setSelectedEvents(prev => prev.length === allEvents.length ? [] : allEvents);
  };

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50 overflow-y-auto py-8">
      <div className="bg-surface-secondary rounded-xl p-6 w-full max-w-2xl border border-border m-4">
        <h2 className="text-xl font-bold text-content-primary mb-4">
          {isEdit ? t('notifications:modal.editChannel') : t('notifications:modal.addChannel')}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isEdit && <ChannelTypeSelector type={type} setType={setType} channelTypeIcons={channelTypeIcons} />}

          <div>
            <label className="block text-sm font-medium text-content-secondary mb-1">{t('notifications:general.name')} <span className="text-red-400">*</span></label>
            <input type="text" value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
              placeholder="Production Alerts"
              className="w-full bg-surface-primary border border-border rounded-lg px-3 py-2 text-content-primary placeholder-content-muted focus:outline-none focus:border-primary-500"
              required />
          </div>

          <div>
            <label className="block text-sm font-medium text-content-secondary mb-1">{t('notifications:general.description')}</label>
            <input type="text" value={description} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDescription(e.target.value)}
              placeholder="Critical alerts for the ops team"
              className="w-full bg-surface-primary border border-border rounded-lg px-3 py-2 text-content-primary placeholder-content-muted focus:outline-none focus:border-primary-500" />
          </div>

          {type === 'EMAIL' && (
            <EmailForm smtpHost={smtpHost} setSmtpHost={setSmtpHost} smtpPort={smtpPort} setSmtpPort={setSmtpPort}
              smtpSecure={smtpSecure} setSmtpSecure={setSmtpSecure} smtpUser={smtpUser} setSmtpUser={setSmtpUser}
              smtpPass={smtpPass} setSmtpPass={setSmtpPass} emailFrom={emailFrom} setEmailFrom={setEmailFrom}
              emailTo={emailTo} setEmailTo={setEmailTo} isEdit={isEdit} />
          )}
          {type === 'DISCORD' && (
            <DiscordForm discordWebhookUrl={discordWebhookUrl} setDiscordWebhookUrl={setDiscordWebhookUrl}
              discordUsername={discordUsername} setDiscordUsername={setDiscordUsername} isEdit={isEdit} />
          )}
          {type === 'SIGNAL' && (
            <SignalForm signalApiUrl={signalApiUrl} setSignalApiUrl={setSignalApiUrl}
              signalSenderNumber={signalSenderNumber} setSignalSenderNumber={setSignalSenderNumber}
              signalRecipients={signalRecipients} setSignalRecipients={setSignalRecipients} />
          )}

          {/* Events */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-medium text-content-secondary">{t('notifications:events.eventsToNotify')}</label>
              <button type="button" onClick={toggleAllEvents} className="text-xs text-primary-400 hover:text-primary-300">
                {selectedEvents.length === events.length ? t('notifications:events.deselectAll') : t('notifications:events.selectAll')}
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-3 p-3 bg-surface-primary rounded-lg">
              {Object.entries(eventCategories).map(([category, categoryEvents]) => (
                <div key={category}>
                  <div className="text-xs font-medium text-content-muted uppercase mb-1">{category}</div>
                  <div className="space-y-1">
                    {categoryEvents.map((eventValue) => {
                      const event = events.find(e => e.value === eventValue);
                      if (!event) return null;
                      return (
                        <label key={eventValue}
                          className={`flex items-center gap-2 p-2 rounded cursor-pointer ${
                            selectedEvents.includes(eventValue as NotificationEvent)
                              ? 'bg-primary-500/10 border border-primary-500/50' : 'hover:bg-surface-secondary'
                          }`}>
                          <input type="checkbox" checked={selectedEvents.includes(eventValue as NotificationEvent)}
                            onChange={() => toggleEvent(eventValue as NotificationEvent)}
                            className="rounded bg-surface-primary border-border-secondary text-primary-500" />
                          <span className="text-sm text-content-secondary">{event.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input type="checkbox" id="enabled" checked={enabled}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEnabled(e.target.checked)}
              className="rounded bg-surface-primary border-border-secondary text-primary-500" />
            <label htmlFor="enabled" className="text-sm text-content-secondary">{t('notifications:general.channelEnabled')}</label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button type="button" onClick={onClose} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
            <button type="submit" disabled={isSubmitting || !name.trim()}
              className="px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
              {isSubmitting ? (
                <><div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-white"></div>{t('common:saving')}</>
              ) : (
                <><BellIcon className="w-4 h-4" />{isEdit ? t('notifications:modal.updateChannel') : t('notifications:modal.createChannel')}</>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
