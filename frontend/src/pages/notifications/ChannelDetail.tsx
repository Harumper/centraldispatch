// SPDX-License-Identifier: AGPL-3.0-or-later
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
import { useConfirm } from '../../hooks/useConfirm';
import DetailLayout from '../../components/DetailLayout';
import {
  AdjustmentsHorizontalIcon,
  CogIcon,
  BellIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  BeakerIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { NotificationChannel } from '../../types/models';
import type { NotificationEventOption } from '../../lib/notificationEvents';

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
        toast.success(t('notifications:toasts.testSent'));
      } else {
        toast.error(t('notifications:toasts.testFailed', { error: response.data.error || t('common:errors.unknown') }));
      }
      queryClient.invalidateQueries({ queryKey: ['notification-logs', id] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('notifications:toasts.testSendFailed')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => notificationsApi.deleteChannel(id!),
    onSuccess: () => {
      toast.success(t('notifications:toasts.channelDeleted'));
      queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
      navigate('/notifications');
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('notifications:toasts.deleteFailed')),
  });

  const handleDelete = async () => {
    if (!channel) return;
    if (await confirm({
      title: t('notifications:deleteModal.title'),
      message: t('notifications:deleteModal.message', { name: channel.name }),
      confirmLabel: t('common:delete'),
      variant: 'danger',
    })) {
      deleteMutation.mutate();
    }
  };

  const back = { label: t('common:back'), onClick: () => navigate('/notifications') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!channel) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const Icon = channelTypeIcons[channel.type];
  const colorClass = channelTypeColors[channel.type];

  return (
    <DetailLayout
      maxWidth="5xl"
      back={back}
      icon={<div className={`p-3 rounded-xl ${colorClass}`}><Icon className="h-7 w-7" /></div>}
      title={channel.name}
      badges={<>
        <span className={`text-xs px-2 py-0.5 rounded ${colorClass}`}>{channel.type}</span>
        {channel.enabled ? (
          <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300 border border-green-500/50">{t('common:status.active')}</span>
        ) : (
          <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary border border-border">{t('common:disabled')}</span>
        )}
      </>}
      actions={
        <button onClick={() => testMutation.mutate()} disabled={testMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary text-content-secondary transition-colors">
          <BeakerIcon className={`h-4 w-4 ${testMutation.isPending ? 'animate-pulse' : ''}`} /> {t('notifications:testNotification')}
        </button>
      }
      tabs={{
        items: (['general', 'config', 'events', 'logs', 'advanced'] as TabKey[]).map((key) => ({
          key, icon: TAB_ICONS[key], label: t(`notifications:tabs.${key === 'config' ? 'configuration' : key}`),
        })),
        active: activeTab,
        onChange: (key) => setActiveTab(key as TabKey),
      }}
    >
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
                <p className="text-sm text-content-secondary">{t('notifications:advanced.deleteChannel')}</p>
                <p className="text-xs text-content-muted mt-0.5">{t('notifications:advanced.deleteWarning')}</p>
              </div>
              <button onClick={handleDelete} disabled={deleteMutation.isPending}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-content-primary rounded-lg hover:bg-red-700 transition-colors">
                <TrashIcon className="h-4 w-4" /> {t('common:delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </DetailLayout>
  );
}
