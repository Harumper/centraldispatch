import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BellIcon, PlusIcon, TrashIcon, PencilIcon, BeakerIcon, ClockIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { notificationsApi } from '../services/api';
import { useConfirm } from '../components/ConfirmModal';
import { channelTypeIcons, channelTypeColors } from './notifications/constants';
import ChannelModal from './notifications/ChannelModal';
import NotificationSidebar from './notifications/NotificationSidebar';
import StatsBar from './notifications/StatsBar';
import type { NotificationChannel, NotificationLog, NotificationEvent } from '../types/models';
import { formatDate } from '../utils/formatDate';

interface NotificationEventOption {
  value: NotificationEvent;
  label: string;
}

interface NotificationStats {
  channels: { total: number; enabled: number };
  logs: { total: number; successful: number; failed: number; successRate: number };
}

interface LogsResponse {
  logs: Array<NotificationLog & { channel?: Pick<NotificationChannel, 'name' | 'type'> }>;
}

export default function Notifications() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [showCreate, setShowCreate] = useState(false);
  const [editChannel, setEditChannel] = useState<NotificationChannel | null>(null);
  const [expandedLogs, setExpandedLogs] = useState(false);

  const { data: channels, isLoading } = useQuery<NotificationChannel[]>({
    queryKey: ['notification-channels'],
    queryFn: () => notificationsApi.listChannels().then((r) => r.data),
  });

  const { data: events } = useQuery<NotificationEventOption[]>({
    queryKey: ['notification-events'],
    queryFn: () => notificationsApi.getEvents().then((r) => r.data),
  });

  const { data: stats } = useQuery<NotificationStats>({
    queryKey: ['notification-stats'],
    queryFn: () => notificationsApi.getStats().then((r) => r.data),
  });

  const { data: logsData } = useQuery<LogsResponse>({
    queryKey: ['notification-logs'],
    queryFn: () => notificationsApi.getLogs({ limit: 20 }).then((r) => r.data),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.toggleChannel(id),
    onSuccess: () => {
      toast.success('Channel toggled');
      queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to toggle'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.deleteChannel(id),
    onSuccess: () => {
      toast.success('Channel deleted');
      queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
      queryClient.invalidateQueries({ queryKey: ['notification-stats'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to delete'),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.testChannel(id),
    onSuccess: (response) => {
      if (response.data.success) {
        toast.success('Test notification sent successfully');
      } else {
        toast.error(`Test failed: ${response.data.error || 'Unknown error'}`);
      }
      queryClient.invalidateQueries({ queryKey: ['notification-logs'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to send test'),
  });


  const getEventLabel = (eventValue: string): string => {
    const event = events?.find((e) => e.value === eventValue);
    return event?.label || eventValue.replace(/_/g, ' ');
  };

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Notifications</h1>
          <p className="text-gray-400">
            Configure alerting channels (Email, Discord, Signal)
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          Add Channel
        </button>
      </div>

      {/* Stats */}
      {stats && (
        <StatsBar
          channels={stats.channels}
          logs={stats.logs}
          eventCount={events?.length || 0}
        />
      )}

      {/* Main content - 2 column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Channels list - 2 columns */}
        <div className="lg:col-span-2">
          <h2 className="text-lg font-semibold text-white mb-4">Notification Channels</h2>
          {isLoading ? (
            <div className="flex justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
            </div>
          ) : channels?.length === 0 ? (
            <div className="text-center py-12 bg-gray-800 rounded-xl border border-gray-700">
              <BellIcon className="w-12 h-12 mx-auto mb-4 text-gray-600" />
              <p className="text-gray-400">No notification channels configured</p>
              <p className="text-sm text-gray-500 mb-4">Add a channel to start receiving alerts</p>
              <button
                onClick={() => setShowCreate(true)}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
              >
                Add Your First Channel
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {channels?.map((channel) => {
                const Icon = channelTypeIcons[channel.type];
                const colorClass = channelTypeColors[channel.type];

                return (
                  <div
                    key={channel.id}
                    className="bg-gray-800 rounded-xl p-4 border border-gray-700"
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${colorClass}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-white">{channel.name}</span>
                            {channel.enabled ? (
                              <span className="px-2 py-0.5 text-xs rounded bg-green-500/20 text-green-400">
                                Active
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-xs rounded bg-gray-700 text-gray-400">
                                Disabled
                              </span>
                            )}
                          </div>
                          <span className={`px-2 py-0.5 text-xs rounded ${colorClass}`}>
                            {channel.type}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => toggleMutation.mutate(channel.id)}
                        disabled={toggleMutation.isPending}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          channel.enabled ? 'bg-green-600' : 'bg-gray-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            channel.enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {channel.description && (
                      <p className="text-sm text-gray-500 mb-3">{channel.description}</p>
                    )}

                    {channel.events?.length > 0 && (
                      <div className="mb-3">
                        <div className="text-xs text-gray-500 mb-1">Subscribed to {channel.events.length} event(s):</div>
                        <div className="flex flex-wrap gap-1">
                          {channel.events.slice(0, 3).map((event) => (
                            <span
                              key={event}
                              className="px-2 py-0.5 text-xs bg-gray-700 text-gray-300 rounded"
                            >
                              {getEventLabel(event)}
                            </span>
                          ))}
                          {channel.events.length > 3 && (
                            <span className="px-2 py-0.5 text-xs bg-gray-700 text-gray-400 rounded">
                              +{channel.events.length - 3} more
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-2 text-xs text-gray-500 mb-3">
                      <ClockIcon className="w-3 h-3" />
                      Last used: {formatDate(channel.lastUsedAt)}
                    </div>

                    {channel.lastError && (
                      <div className="flex items-center gap-1 text-xs text-red-400 mb-3 bg-red-500/10 p-2 rounded">
                        <ExclamationTriangleIcon className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate">{channel.lastError}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-3 border-t border-gray-700">
                      <button
                        onClick={() => testMutation.mutate(channel.id)}
                        disabled={testMutation.isPending}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs text-gray-400 hover:text-primary-400 hover:bg-primary-500/10 rounded-lg transition-colors"
                      >
                        <BeakerIcon className="w-4 h-4" />
                        Test
                      </button>
                      <button
                        onClick={() => setEditChannel(channel)}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
                      >
                        <PencilIcon className="w-4 h-4" />
                        Edit
                      </button>
                      <button
                        onClick={async () => {
                          if (await confirm({ title: 'Delete Channel', message: `Delete channel "${channel.name}"? This cannot be undone.`, confirmLabel: 'Delete', variant: 'danger' })) {
                            deleteMutation.mutate(channel.id);
                          }
                        }}
                        disabled={deleteMutation.isPending}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors ml-auto"
                      >
                        <TrashIcon className="w-4 h-4" />
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <NotificationSidebar
          logs={logsData?.logs || []}
          events={events || []}
          expandedLogs={expandedLogs}
          onToggleExpanded={() => setExpandedLogs(!expandedLogs)}
          formatDate={formatDate}
        />
      </div>

      {/* Create/Edit Modal */}
      {(showCreate || editChannel) && (
        <ChannelModal
          channel={editChannel}
          events={events || []}
          onClose={() => {
            setShowCreate(false);
            setEditChannel(null);
          }}
          onSaved={() => {
            setShowCreate(false);
            setEditChannel(null);
            queryClient.invalidateQueries({ queryKey: ['notification-channels'] });
            queryClient.invalidateQueries({ queryKey: ['notification-stats'] });
          }}
        />
      )}
    </div>
  );
}
