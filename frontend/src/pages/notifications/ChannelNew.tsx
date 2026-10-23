// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { BellIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { notificationsApi } from '../../services/api';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';
import { ChannelTypeSelector } from './ChannelForm';
import { TypeSpecificFields, EventSelector } from './ChannelNewFields';
import { channelTypeIcons } from './constants';
import type { NotificationChannelType, NotificationEvent } from '../../types';
import type { NotificationEventOption } from '../../lib/notificationEvents';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const INPUT_OK = 'border-border-secondary';
const INPUT_ERR = 'border-danger-border';

const DRAFT_KEY = 'channelNew.draft';

export interface ChannelDraftState {
  type: NotificationChannelType;
  name: string;
  description: string;
  enabled: boolean;
  selectedEvents: NotificationEvent[];
  smtpHost: string; smtpPort: string; smtpSecure: boolean;
  smtpUser: string; smtpPass: string; emailFrom: string; emailTo: string;
  discordWebhookUrl: string; discordUsername: string;
  signalApiUrl: string; signalSenderNumber: string; signalRecipients: string;
}

const INITIAL_DRAFT: ChannelDraftState = {
  type: 'EMAIL', name: '', description: '', enabled: true, selectedEvents: [],
  smtpHost: '', smtpPort: '587', smtpSecure: false,
  smtpUser: '', smtpPass: '', emailFrom: '', emailTo: '',
  discordWebhookUrl: '', discordUsername: 'CentralDispatch',
  signalApiUrl: '', signalSenderNumber: '', signalRecipients: '',
};

export interface ChannelFieldErrors { name?: string; typeConfig?: string }


export default function ChannelNew() {
  const { t } = useTranslation(['notifications', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [draft, setDraft, clearDraft] = useFormDraft<ChannelDraftState>(DRAFT_KEY, INITIAL_DRAFT, {
    sensitiveFields: ['smtpPass', 'discordWebhookUrl'],
  });
  const [errors, setErrors] = useState<ChannelFieldErrors>({});

  const isDirty = !!(draft.name || draft.description || draft.smtpHost || draft.discordWebhookUrl || draft.signalApiUrl);
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const { data: events = [] } = useQuery<NotificationEventOption[]>({
    queryKey: ['notification-events'],
    queryFn: () => notificationsApi.getEvents().then((r) => r.data),
  });

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => notificationsApi.createChannel(data),
    onSuccess: (r) => {
      toast.success(t('notifications:modal.channelCreated'));
      queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
      clearDraft();
      const newId = (r.data as { id?: string })?.id;
      navigate(newId ? `/notifications/${newId}` : '/notifications');
    },
    onError: (e) => toast.error(e.response?.data?.error || t('notifications:modal.failedSave')),
  });

  const validate = (): ChannelFieldErrors => {
    const e: ChannelFieldErrors = {};
    if (!draft.name.trim()) e.name = t('notifications:form.nameRequired');
    if (draft.type === 'EMAIL' && !draft.smtpHost.trim()) e.typeConfig = t('notifications:form.smtpHostRequired');
    if (draft.type === 'EMAIL' && !draft.emailTo.trim()) e.typeConfig = t('notifications:form.recipientsRequired');
    if (draft.type === 'DISCORD' && !draft.discordWebhookUrl.trim()) e.typeConfig = t('notifications:form.webhookRequired');
    if (draft.type === 'SIGNAL' && !draft.signalApiUrl.trim()) e.typeConfig = t('notifications:form.apiUrlRequired');
    if (draft.type === 'SIGNAL' && !draft.signalSenderNumber.trim()) e.typeConfig = t('notifications:form.senderRequired');
    return e;
  };

  const buildPayload = (): Record<string, unknown> => {
    const data: Record<string, unknown> = {
      name: draft.name.trim(), type: draft.type, enabled: draft.enabled,
      description: draft.description.trim() || undefined,
      events: draft.selectedEvents,
    };
    if (draft.type === 'EMAIL') {
      data.smtpHost = draft.smtpHost; data.smtpPort = parseInt(draft.smtpPort) || 587;
      data.smtpSecure = draft.smtpSecure; data.smtpUser = draft.smtpUser || undefined;
      if (draft.smtpPass) data.smtpPass = draft.smtpPass;
      data.emailFrom = draft.emailFrom;
      data.emailTo = draft.emailTo.split(',').map((x) => x.trim()).filter(Boolean);
    } else if (draft.type === 'DISCORD') {
      data.discordWebhookUrl = draft.discordWebhookUrl;
      data.discordUsername = draft.discordUsername;
    } else if (draft.type === 'SIGNAL') {
      data.signalApiUrl = draft.signalApiUrl; data.signalSenderNumber = draft.signalSenderNumber;
      data.signalRecipients = draft.signalRecipients.split(',').map((r) => r.trim()).filter(Boolean);
    }
    return data;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) return;
    createMutation.mutate(buildPayload());
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    navigate('/notifications');
  };

  const toggleEvent = (ev: NotificationEvent) => {
    const next = draft.selectedEvents.includes(ev)
      ? draft.selectedEvents.filter((x) => x !== ev)
      : [...draft.selectedEvents, ev];
    setDraft({ ...draft, selectedEvents: next });
  };

  const toggleAllEvents = () => {
    const all = events.map((e) => e.value as NotificationEvent);
    setDraft({ ...draft, selectedEvents: draft.selectedEvents.length === all.length ? [] : all });
  };

  const set = <K extends keyof ChannelDraftState>(key: K, value: ChannelDraftState[K]) => {
    setDraft({ ...draft, [key]: value });
    if (errors.name && key === 'name') setErrors({ ...errors, name: undefined });
    if (errors.typeConfig) setErrors({ ...errors, typeConfig: undefined });
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('notifications:newChannel')}
          description={t('notifications:newChannelDescription')}
          icon={BellIcon}
          crumbs={[{ label: t('notifications:title'), to: '/notifications' }, { label: t('notifications:newChannel') }]}
        />

        <form onSubmit={handleSubmit} className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6">
          <ChannelTypeSelector type={draft.type}
            setType={(v) => set('type', v)} channelTypeIcons={channelTypeIcons} />

          <div>
            <label htmlFor="channel-name" className="block text-sm text-content-secondary mb-1">{t('notifications:general.name')} *</label>
            <input id="channel-name" type="text" value={draft.name}
              onChange={(e) => set('name', e.target.value)} placeholder={t('notifications:form.namePlaceholder')}
              className={`${INPUT_CLASS} ${errors.name ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.name} aria-describedby={errors.name ? 'channel-name-error' : undefined} />
            {errors.name && <p id="channel-name-error" className="text-xs text-danger mt-1">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="channel-desc" className="block text-sm text-content-secondary mb-1">{t('notifications:general.description')}</label>
            <input id="channel-desc" type="text" value={draft.description}
              onChange={(e) => set('description', e.target.value)} placeholder={t('notifications:form.descriptionPlaceholder')}
              className={`${INPUT_CLASS} ${INPUT_OK}`} disabled={busy} />
          </div>

          <TypeSpecificFields draft={draft} set={set} busy={busy} errors={errors} />

          <EventSelector events={events} selected={draft.selectedEvents}
            onToggle={toggleEvent} onToggleAll={toggleAllEvents} />

          <div className="flex items-center gap-3">
            <input type="checkbox" id="channel-enabled" checked={draft.enabled}
              onChange={(e) => set('enabled', e.target.checked)}
              className="rounded bg-surface-primary border-border-secondary text-primary-500" />
            <label htmlFor="channel-enabled" className="text-sm text-content-secondary">{t('notifications:general.channelEnabled')}</label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <button type="submit" disabled={busy}
              className="px-6 py-2 bg-primary-700 hover:bg-primary-800 rounded-lg text-white disabled:opacity-50">
              {busy ? t('common:creating') : t('notifications:modal.createChannel')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
