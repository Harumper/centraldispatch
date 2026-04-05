import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { notificationsApi } from '../../services/api';
import { channelTypeIcons, channelTypeColors } from './constants';
import ChannelGeneralTab from './ChannelGeneralTab';
import ChannelConfigTab from './ChannelConfigTab';
import ChannelEventsTab from './ChannelEventsTab';
import ChannelLogsTab from './ChannelLogsTab';
import { useConfirm } from '../../components/ConfirmModal';
import {
  ArrowLeftIcon,
  AdjustmentsHorizontalIcon,
  CogIcon,
  BellIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  BeakerIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { NotificationChannel, NotificationEvent } from '../../types/models';

interface NotificationEventOption {
  value: NotificationEvent;
  label: string;
}

type TabKey = 'general' | 'config' | 'events' | 'logs' | 'advanced';

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: AdjustmentsHorizontalIcon,
  config: CogIcon,
  events: BellIcon,
  logs: DocumentTextIcon,
  advanced: ExclamationTriangleIcon,
};

export default function ChannelDetail() {
  const { t } = useTranslation(['notifications', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<TabKey>('general');

  const { data: channel, isLoading } = useQuery<NotificationChannel>({
    queryKey: ['notification-channel', id],
    queryFn: () => notificationsApi.getChannel(id!).then((r) => r.data),
    enabled: !!id,
  });

  const { data: events } = useQuery<NotificationEventOption[]>({
    queryKey: ['notification-events'],
    queryFn: () => notificationsApi.getEvents().then((r) => r.data),
  });

  const refreshQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['notification-channel', id] });
    queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
  };

  const testMutation = useMutation({
    mutationFn: () => notificationsApi.testChannel(id!),
    onSuccess: (response) => {
      if (response.data.success) {
        toast.success('Test notification sent successfully');
      } else {
        toast.error(`Test failed: ${response.data.error || 'Unknown error'}`);
      }
      queryClient.invalidateQueries({ queryKey: ['notification-logs', id] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to send test'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => notificationsApi.deleteChannel(id!),
    onSuccess: () => {
      toast.success('Channel deleted');
      queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
      navigate('/notifications');
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to delete'),
  });

  const handleDelete = async () => {
    if (!channel) return;
    if (await confirm({
      title: 'Delete Channel',
      message: `Delete channel "${channel.name}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })) {
      deleteMutation.mutate();
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 flex justify-center py-24">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="p-8 max-w-5xl mx-auto">
        <button onClick={() => navigate('/notifications')}
          className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')} {t('notifications:title')}
        </button>
        <div className="text-center py-24 text-content-secondary">{t('common:errors.notFound')}</div>
      </div>
    );
  }

  const Icon = channelTypeIcons[channel.type];
  const colorClass = channelTypeColors[channel.type];

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/notifications')}
        className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')} {t('notifications:title')}
      </button>

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl ${colorClass}`}>
            <Icon className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{channel.name}</h1>
            <div className="flex items-center gap-2 mt-1.5">
              <span className={`text-xs px-2 py-0.5 rounded ${colorClass}`}>{channel.type}</span>
              {channel.enabled ? (
                <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300 border border-green-500/50">Active</span>
              ) : (
                <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary border border-border">Disabled</span>
              )}
            </div>
          </div>
        </div>
        <button onClick={() => testMutation.mutate()} disabled={testMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary text-content-secondary transition-colors">
          <BeakerIcon className={`h-4 w-4 ${testMutation.isPending ? 'animate-pulse' : ''}`} /> {t('notifications:testNotification')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-border/50">
        {(['general', 'config', 'events', 'logs', 'advanced'] as TabKey[]).map((key) => {
          const TabIcon = TAB_ICONS[key];
          const tabLabelKey = key === 'config' ? 'configuration' : key;
          return (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                activeTab === key ? 'bg-primary-600 text-content-primary' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
              }`}>
              <TabIcon className="h-4 w-4" />
              {t(`notifications:tabs.${tabLabelKey}`)}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'general' && <ChannelGeneralTab channel={channel} onRefresh={refreshQueries} />}
        {activeTab === 'config' && <ChannelConfigTab channel={channel} onRefresh={refreshQueries} />}
        {activeTab === 'events' && <ChannelEventsTab channel={channel} events={events || []} onRefresh={refreshQueries} />}
        {activeTab === 'logs' && <ChannelLogsTab channelId={channel.id} />}
        {activeTab === 'advanced' && (
          <div>
            <div className="flex items-center gap-2 mb-4">
              <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
              <h3 className="text-red-400 font-medium">{t('common:dangerZone')}</h3>
            </div>
            <div className="border border-red-500/20 rounded-lg p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-content-secondary">Delete this channel</p>
                  <p className="text-xs text-content-muted mt-0.5">This action cannot be undone. All logs for this channel will also be deleted.</p>
                </div>
                <button onClick={handleDelete} disabled={deleteMutation.isPending}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 text-content-primary rounded-lg hover:bg-red-700 transition-colors">
                  <TrashIcon className="h-4 w-4" /> {t('common:delete')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
