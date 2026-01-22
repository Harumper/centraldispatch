import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BellIcon,
  PlusIcon,
  TrashIcon,
  PencilIcon,
  EnvelopeIcon,
  ChatBubbleLeftRightIcon,
  DevicePhoneMobileIcon,
  CheckCircleIcon,
  XCircleIcon,
  BeakerIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { notificationsApi } from '../services/api';

const channelTypeIcons = {
  EMAIL: EnvelopeIcon,
  DISCORD: ChatBubbleLeftRightIcon,
  SIGNAL: DevicePhoneMobileIcon,
};

const channelTypeColors = {
  EMAIL: 'text-blue-400 bg-blue-500/20',
  DISCORD: 'text-purple-400 bg-purple-500/20',
  SIGNAL: 'text-green-400 bg-green-500/20',
};

const eventCategories = {
  Container: ['CONTAINER_UPDATE_AVAILABLE', 'CONTAINER_UPDATED', 'CONTAINER_UPDATE_FAILED', 'CONTAINER_STOPPED', 'CONTAINER_STARTED'],
  Certificate: ['CERTIFICATE_EXPIRING', 'CERTIFICATE_RENEWED', 'CERTIFICATE_RENEWAL_FAILED'],
  Backup: ['BACKUP_COMPLETED', 'BACKUP_FAILED'],
  Health: ['SERVICE_UNHEALTHY', 'SERVICE_RECOVERED'],
  System: ['SYSTEM_ERROR'],
};

export default function Notifications() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editChannel, setEditChannel] = useState(null);
  const [expandedLogs, setExpandedLogs] = useState(false);

  // Fetch channels
  const { data: channels, isLoading } = useQuery({
    queryKey: ['notification-channels'],
    queryFn: () => notificationsApi.listChannels().then((r) => r.data),
  });

  // Fetch events
  const { data: events } = useQuery({
    queryKey: ['notification-events'],
    queryFn: () => notificationsApi.getEvents().then((r) => r.data),
  });

  // Fetch stats
  const { data: stats } = useQuery({
    queryKey: ['notification-stats'],
    queryFn: () => notificationsApi.getStats().then((r) => r.data),
  });

  // Fetch logs
  const { data: logsData } = useQuery({
    queryKey: ['notification-logs'],
    queryFn: () => notificationsApi.getLogs({ limit: 20 }).then((r) => r.data),
  });

  // Toggle mutation
  const toggleMutation = useMutation({
    mutationFn: (id) => notificationsApi.toggleChannel(id),
    onSuccess: () => {
      toast.success('Channel toggled');
      queryClient.invalidateQueries(['notification-channels']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to toggle'),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id) => notificationsApi.deleteChannel(id),
    onSuccess: () => {
      toast.success('Channel deleted');
      queryClient.invalidateQueries(['notification-channels']);
      queryClient.invalidateQueries(['notification-stats']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete'),
  });

  // Test mutation
  const testMutation = useMutation({
    mutationFn: (id) => notificationsApi.testChannel(id),
    onSuccess: (response) => {
      if (response.data.success) {
        toast.success('Test notification sent successfully');
      } else {
        toast.error(`Test failed: ${response.data.error || 'Unknown error'}`);
      }
      queryClient.invalidateQueries(['notification-logs']);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to send test'),
  });

  const formatDate = (date) => {
    if (!date) return 'Never';
    return new Date(date).toLocaleString();
  };

  const getEventLabel = (eventValue) => {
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
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <BellIcon className="w-5 h-5 text-primary-400" />
              <div className="text-sm text-gray-400">Channels</div>
            </div>
            <div className="text-2xl font-bold text-white">
              {stats.channels.enabled}/{stats.channels.total}
            </div>
            <div className="text-xs text-gray-500">enabled</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <EnvelopeIcon className="w-5 h-5 text-blue-400" />
              <div className="text-sm text-gray-400">Sent</div>
            </div>
            <div className="text-2xl font-bold text-white">{stats.logs.total}</div>
            <div className="text-xs text-gray-500">total notifications</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircleIcon className="w-5 h-5 text-green-400" />
              <div className="text-sm text-gray-400">Success Rate</div>
            </div>
            <div className="text-2xl font-bold text-green-400">{stats.logs.successRate}%</div>
            <div className="text-xs text-gray-500">{stats.logs.successful} successful</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <XCircleIcon className="w-5 h-5 text-red-400" />
              <div className="text-sm text-gray-400">Failed</div>
            </div>
            <div className="text-2xl font-bold text-red-400">{stats.logs.failed}</div>
            <div className="text-xs text-gray-500">notifications</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <ClockIcon className="w-5 h-5 text-amber-400" />
              <div className="text-sm text-gray-400">Events</div>
            </div>
            <div className="text-2xl font-bold text-amber-400">{events?.length || 0}</div>
            <div className="text-xs text-gray-500">event types available</div>
          </div>
        </div>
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

                      {/* Toggle */}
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

                    {/* Events subscribed */}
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

                    {/* Last used info */}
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

                    {/* Actions */}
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
                        onClick={() => {
                          if (confirm(`Delete channel "${channel.name}"? This cannot be undone.`)) {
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

        {/* Sidebar - Recent Activity & Event types */}
        <div className="space-y-6">
          {/* Recent logs */}
          <div className="bg-gray-800 rounded-xl border border-gray-700">
            <div className="flex items-center justify-between p-4 border-b border-gray-700">
              <h3 className="text-lg font-medium text-white">Recent Activity</h3>
              <button
                onClick={() => setExpandedLogs(!expandedLogs)}
                className="text-xs text-primary-400 hover:text-primary-300"
              >
                {expandedLogs ? 'Show less' : 'Show all'}
              </button>
            </div>

            {logsData?.logs?.length > 0 ? (
              <div className="divide-y divide-gray-700">
                {(expandedLogs ? logsData.logs : logsData.logs.slice(0, 5)).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-3 p-3"
                  >
                    {log.success ? (
                      <CheckCircleIcon className="w-4 h-4 text-green-400 flex-shrink-0 mt-0.5" />
                    ) : (
                      <XCircleIcon className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-white truncate">{log.subject}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`px-1.5 py-0.5 text-xs rounded ${channelTypeColors[log.channel?.type] || 'bg-gray-700'}`}>
                          {log.channel?.name || 'Unknown'}
                        </span>
                        <span className="text-xs text-gray-500">
                          {formatDate(log.createdAt)}
                        </span>
                      </div>
                      {log.error && (
                        <p className="text-xs text-red-400 mt-1 truncate">{log.error}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-gray-500 text-sm">
                No recent activity
              </div>
            )}
          </div>

          {/* Available Event Types */}
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
            <h3 className="text-lg font-medium text-white mb-4">Available Events</h3>
            <div className="space-y-4">
              {Object.entries(eventCategories).map(([category, categoryEvents]) => (
                <div key={category}>
                  <div className="text-xs font-medium text-gray-500 uppercase mb-2">
                    {category}
                  </div>
                  <div className="space-y-1">
                    {categoryEvents.map((eventValue) => {
                      const event = events?.find((e) => e.value === eventValue);
                      if (!event) return null;
                      return (
                        <div
                          key={eventValue}
                          className="flex items-center gap-2 text-sm text-gray-400 py-1"
                        >
                          <div className="w-1.5 h-1.5 rounded-full bg-gray-600"></div>
                          {event.label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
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
            queryClient.invalidateQueries(['notification-channels']);
            queryClient.invalidateQueries(['notification-stats']);
          }}
        />
      )}
    </div>
  );
}

function ChannelModal({ channel, events, onClose, onSaved }) {
  const isEdit = !!channel;
  const [type, setType] = useState(channel?.type || 'EMAIL');
  const [name, setName] = useState(channel?.name || '');
  const [description, setDescription] = useState(channel?.description || '');
  const [enabled, setEnabled] = useState(channel?.enabled ?? true);
  const [selectedEvents, setSelectedEvents] = useState(channel?.events || []);

  // Email fields
  const [smtpHost, setSmtpHost] = useState(channel?.smtpHost || '');
  const [smtpPort, setSmtpPort] = useState(channel?.smtpPort || 587);
  const [smtpSecure, setSmtpSecure] = useState(channel?.smtpSecure || false);
  const [smtpUser, setSmtpUser] = useState(channel?.smtpUser || '');
  const [smtpPass, setSmtpPass] = useState('');
  const [emailFrom, setEmailFrom] = useState(channel?.emailFrom || '');
  const [emailTo, setEmailTo] = useState(channel?.emailTo?.join(', ') || '');

  // Discord fields
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState('');
  const [discordUsername, setDiscordUsername] = useState(channel?.discordUsername || 'Traefik Manager');

  // Signal fields
  const [signalApiUrl, setSignalApiUrl] = useState(channel?.signalApiUrl || '');
  const [signalSenderNumber, setSignalSenderNumber] = useState(channel?.signalSenderNumber || '');
  const [signalRecipients, setSignalRecipients] = useState(channel?.signalRecipients?.join(', ') || '');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const data = {
        name: name.trim(),
        type,
        enabled,
        description: description.trim() || undefined,
        events: selectedEvents,
      };

      if (type === 'EMAIL') {
        data.smtpHost = smtpHost;
        data.smtpPort = parseInt(smtpPort) || 587;
        data.smtpSecure = smtpSecure;
        data.smtpUser = smtpUser || undefined;
        if (smtpPass) data.smtpPass = smtpPass;
        data.emailFrom = emailFrom;
        data.emailTo = emailTo.split(',').map((e) => e.trim()).filter(Boolean);
      } else if (type === 'DISCORD') {
        if (discordWebhookUrl) data.discordWebhookUrl = discordWebhookUrl;
        data.discordUsername = discordUsername;
      } else if (type === 'SIGNAL') {
        data.signalApiUrl = signalApiUrl;
        data.signalSenderNumber = signalSenderNumber;
        data.signalRecipients = signalRecipients.split(',').map((r) => r.trim()).filter(Boolean);
      }

      if (isEdit) {
        await notificationsApi.updateChannel(channel.id, data);
        toast.success('Channel updated');
      } else {
        await notificationsApi.createChannel(data);
        toast.success('Channel created');
      }
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save channel');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleEvent = (eventValue) => {
    if (selectedEvents.includes(eventValue)) {
      setSelectedEvents(selectedEvents.filter((e) => e !== eventValue));
    } else {
      setSelectedEvents([...selectedEvents, eventValue]);
    }
  };

  const toggleAllEvents = () => {
    const allEvents = events.map((e) => e.value);
    if (selectedEvents.length === allEvents.length) {
      setSelectedEvents([]);
    } else {
      setSelectedEvents(allEvents);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 overflow-y-auto py-8">
      <div className="bg-gray-800 rounded-xl p-6 w-full max-w-2xl border border-gray-700 m-4">
        <h2 className="text-xl font-bold text-white mb-4">
          {isEdit ? 'Edit Channel' : 'Add Notification Channel'}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Type selector */}
          {!isEdit && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Channel Type
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['EMAIL', 'DISCORD', 'SIGNAL'].map((t) => {
                  const Icon = channelTypeIcons[t];
                  const isSelected = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`flex items-center justify-center gap-2 p-3 rounded-lg border ${
                        isSelected
                          ? 'border-primary-500 bg-primary-500/10 text-primary-400'
                          : 'border-gray-700 text-gray-400 hover:border-gray-600'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span>{t}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Production Alerts"
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Critical alerts for the ops team"
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
            />
          </div>

          {/* Type-specific fields */}
          {type === 'EMAIL' && (
            <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
              <h4 className="text-sm font-medium text-gray-300">SMTP Configuration</h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">SMTP Host *</label>
                  <input
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Port</label>
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    placeholder="587"
                    className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Username</label>
                  <input
                    type="text"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="user@gmail.com"
                    className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Password {isEdit && '(leave empty to keep)'}
                  </label>
                  <input
                    type="password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="smtpSecure"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                  className="rounded bg-gray-900 border-gray-600 text-primary-500"
                />
                <label htmlFor="smtpSecure" className="text-sm text-gray-300">
                  Use TLS/SSL (port 465)
                </label>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">From Address</label>
                <input
                  type="text"
                  value={emailFrom}
                  onChange={(e) => setEmailFrom(e.target.value)}
                  placeholder="Traefik Manager <alerts@example.com>"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Recipients * (comma separated)</label>
                <input
                  type="text"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="admin@example.com, ops@example.com"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  required
                />
              </div>
            </div>
          )}

          {type === 'DISCORD' && (
            <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
              <h4 className="text-sm font-medium text-gray-300">Discord Configuration</h4>
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Webhook URL * {isEdit && '(leave empty to keep)'}
                </label>
                <input
                  type="url"
                  value={discordWebhookUrl}
                  onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  required={!isEdit}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Create a webhook in Discord: Server Settings → Integrations → Webhooks
                </p>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Bot Username</label>
                <input
                  type="text"
                  value={discordUsername}
                  onChange={(e) => setDiscordUsername(e.target.value)}
                  placeholder="Traefik Manager"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                />
              </div>
            </div>
          )}

          {type === 'SIGNAL' && (
            <div className="space-y-3 p-4 bg-gray-900 rounded-lg">
              <h4 className="text-sm font-medium text-gray-300">Signal Configuration</h4>
              <p className="text-xs text-gray-500">
                Requires signal-cli-rest-api running. See:{' '}
                <a
                  href="https://github.com/bbernhard/signal-cli-rest-api"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary-400 hover:underline"
                >
                  github.com/bbernhard/signal-cli-rest-api
                </a>
              </p>
              <div>
                <label className="block text-xs text-gray-400 mb-1">API URL *</label>
                <input
                  type="url"
                  value={signalApiUrl}
                  onChange={(e) => setSignalApiUrl(e.target.value)}
                  placeholder="http://signal:8080"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Sender Phone Number *</label>
                <input
                  type="text"
                  value={signalSenderNumber}
                  onChange={(e) => setSignalSenderNumber(e.target.value)}
                  placeholder="+33612345678"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Recipients * (comma separated phone numbers)
                </label>
                <input
                  type="text"
                  value={signalRecipients}
                  onChange={(e) => setSignalRecipients(e.target.value)}
                  placeholder="+33698765432, +33611223344"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary-500"
                  required
                />
              </div>
            </div>
          )}

          {/* Events */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-medium text-gray-300">
                Events to notify
              </label>
              <button
                type="button"
                onClick={toggleAllEvents}
                className="text-xs text-primary-400 hover:text-primary-300"
              >
                {selectedEvents.length === events.length ? 'Deselect All' : 'Select All'}
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-3 p-3 bg-gray-900 rounded-lg">
              {Object.entries(eventCategories).map(([category, categoryEvents]) => (
                <div key={category}>
                  <div className="text-xs font-medium text-gray-500 uppercase mb-1">
                    {category}
                  </div>
                  <div className="space-y-1">
                    {categoryEvents.map((eventValue) => {
                      const event = events.find((e) => e.value === eventValue);
                      if (!event) return null;
                      return (
                        <label
                          key={eventValue}
                          className={`flex items-center gap-2 p-2 rounded cursor-pointer ${
                            selectedEvents.includes(eventValue)
                              ? 'bg-primary-500/10 border border-primary-500/50'
                              : 'hover:bg-gray-800'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedEvents.includes(eventValue)}
                            onChange={() => toggleEvent(eventValue)}
                            className="rounded bg-gray-900 border-gray-600 text-primary-500"
                          />
                          <span className="text-sm text-gray-300">{event.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Enabled toggle */}
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="enabled"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded bg-gray-900 border-gray-600 text-primary-500"
            />
            <label htmlFor="enabled" className="text-sm text-gray-300">
              Channel enabled
            </label>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-4 border-t border-gray-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-white"></div>
                  Saving...
                </>
              ) : (
                <>
                  <BellIcon className="w-4 h-4" />
                  {isEdit ? 'Update Channel' : 'Create Channel'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
