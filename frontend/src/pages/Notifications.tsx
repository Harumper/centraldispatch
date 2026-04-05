import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { BellIcon, PlusIcon } from '@heroicons/react/24/outline';
import { notificationsApi } from '../services/api';
import { channelTypeIcons, channelTypeColors } from './notifications/constants';
import ChannelModal from './notifications/ChannelModal';
import type { NotificationChannel, NotificationEvent } from '../types/models';

interface NotificationEventOption {
  value: NotificationEvent;
  label: string;
}

export default function Notifications() {
  const { t } = useTranslation(['notifications', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);

  const { data: channels, isLoading } = useQuery<NotificationChannel[]>({
    queryKey: ['notification-channels'],
    queryFn: () => notificationsApi.listChannels().then((r) => r.data),
  });

  const { data: events } = useQuery<NotificationEventOption[]>({
    queryKey: ['notification-events'],
    queryFn: () => notificationsApi.getEvents().then((r) => r.data),
  });

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('notifications:title')}</h1>
          <p className="text-content-secondary mt-1">{t('notifications:subtitle')}</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          {t('notifications:addChannel')}
        </button>
      </div>

      {/* Channel Grid */}
      {isLoading ? (
        <div className="flex justify-center py-24">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : channels?.length === 0 ? (
        <div className="text-center py-24 bg-surface-secondary rounded-xl border border-border">
          <BellIcon className="w-12 h-12 mx-auto mb-4 text-content-muted" />
          <p className="text-content-secondary">{t('notifications:noChannels')}</p>
          <p className="text-sm text-content-muted mb-4">Add a channel to start receiving alerts</p>
          <button onClick={() => setShowCreate(true)}
            className="px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 transition-colors">
            {t('notifications:addChannel')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {channels?.map((channel) => {
            const Icon = channelTypeIcons[channel.type];
            const colorClass = channelTypeColors[channel.type];

            return (
              <button key={channel.id} onClick={() => navigate(`/notifications/${channel.id}`)}
                className="bg-surface-secondary rounded-xl p-5 border border-border hover:border-border-secondary transition-colors text-left">
                <div className="flex items-center gap-3 mb-3">
                  <div className={`p-2 rounded-lg ${colorClass}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-content-primary truncate">{channel.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded ${colorClass}`}>{channel.type}</span>
                      {channel.enabled ? (
                        <span className="px-2 py-0.5 text-xs rounded bg-green-500/20 text-green-400">Active</span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs rounded bg-surface-tertiary text-content-secondary">Disabled</span>
                      )}
                    </div>
                    {channel.description && (
                      <p className="text-sm text-content-muted mt-1 truncate">{channel.description}</p>
                    )}
                  </div>
                </div>
                <div className="text-xs text-content-muted">
                  {channel.events?.length || 0} event{channel.events?.length !== 1 ? 's' : ''} subscribed
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <ChannelModal
          channel={null}
          events={events || []}
          onClose={() => setShowCreate(false)}
          onSaved={() => {
            setShowCreate(false);
            queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
          }}
        />
      )}
    </div>
  );
}
