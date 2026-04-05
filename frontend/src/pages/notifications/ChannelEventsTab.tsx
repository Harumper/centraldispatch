import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { notificationsApi } from '../../services/api';
import { eventCategories } from './constants';
import type { NotificationChannel, NotificationEvent } from '../../types/models';

interface NotificationEventOption {
  value: NotificationEvent;
  label: string;
}

interface ChannelEventsTabProps {
  channel: NotificationChannel;
  events: NotificationEventOption[];
  onRefresh: () => void;
}

export default function ChannelEventsTab({ channel, events, onRefresh }: ChannelEventsTabProps) {
  const { t } = useTranslation(['notifications', 'common']);
  const [selectedEvents, setSelectedEvents] = useState<NotificationEvent[]>(channel.events || []);
  const [hasChanges, setHasChanges] = useState(false);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => notificationsApi.updateChannel(channel.id, data),
    onSuccess: () => {
      toast.success(t('notifications:events.eventsUpdated'));
      setHasChanges(false);
      onRefresh();
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('common:errors.saveFailed')),
  });

  const toggleEvent = (eventValue: NotificationEvent) => {
    setSelectedEvents(prev => {
      const next = prev.includes(eventValue) ? prev.filter(e => e !== eventValue) : [...prev, eventValue];
      setHasChanges(true);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedEvents(events.map(e => e.value));
    setHasChanges(true);
  };

  const deselectAll = () => {
    setSelectedEvents([]);
    setHasChanges(true);
  };

  const handleSave = () => {
    updateMutation.mutate({ events: selectedEvents });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('notifications:events.subscribeEvents')}</h3>
        <div className="flex items-center gap-3">
          <button onClick={selectAll} className="text-xs text-primary-400 hover:text-primary-300">{t('notifications:events.selectAll')}</button>
          <span className="text-content-muted">|</span>
          <button onClick={deselectAll} className="text-xs text-content-secondary hover:text-content-secondary">{t('notifications:events.deselectAll')}</button>
        </div>
      </div>

      <div className="space-y-6">
        {Object.entries(eventCategories).map(([category, categoryEvents]) => (
          <div key={category}>
            <div className="text-xs font-medium text-content-muted uppercase mb-2">{category}</div>
            <div className="space-y-1">
              {categoryEvents.map((eventValue) => {
                const event = events.find(e => e.value === eventValue);
                if (!event) return null;
                const isSelected = selectedEvents.includes(eventValue as NotificationEvent);
                return (
                  <label key={eventValue}
                    className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                      isSelected ? 'bg-primary-500/10 border border-primary-500/50' : 'bg-surface-tertiary border border-transparent hover:bg-surface-tertiary/50'
                    }`}>
                    <input type="checkbox" checked={isSelected}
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

      <div className="flex items-center justify-between mt-6 pt-4 border-t border-border">
        <p className="text-sm text-content-muted">{selectedEvents.length} event{selectedEvents.length !== 1 ? 's' : ''} selected</p>
        <button onClick={handleSave} disabled={updateMutation.isPending || !hasChanges}
          className="px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors">
          {updateMutation.isPending ? t('common:saving') : t('common:save')}
        </button>
      </div>
    </div>
  );
}
