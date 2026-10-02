// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { notificationsApi } from '../../services/api';
import { channelTypeColors } from './constants';
import type { NotificationChannel } from '../../types/models';

interface ChannelGeneralTabProps {
  channel: NotificationChannel;
  onRefresh: () => void;
}

export default function ChannelGeneralTab({ channel, onRefresh }: ChannelGeneralTabProps) {
  const { t } = useTranslation(['notifications', 'common']);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description || '');
  const [enabled, setEnabled] = useState(channel.enabled);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => notificationsApi.updateChannel(channel.id, data),
    onSuccess: () => {
      toast.success(t('notifications:modal.channelUpdated'));
      setEditing(false);
      onRefresh();
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('common:errors.saveFailed')),
  });

  const handleSave = () => {
    updateMutation.mutate({ name: name.trim(), description: description.trim() || undefined, enabled });
  };

  const handleCancel = () => {
    setName(channel.name);
    setDescription(channel.description || '');
    setEnabled(channel.enabled);
    setEditing(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('notifications:general.generalInformation')}</h3>
        {!editing && (
          <button onClick={() => setEditing(true)}
            className="text-sm text-primary-400 hover:text-primary-300">{t('common:edit')}</button>
        )}
      </div>

      <div className="space-y-5">
        {/* Name */}
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('notifications:general.name')}</label>
          {editing ? (
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50" />
          ) : (
            <div className="p-4 bg-surface-tertiary rounded-lg text-content-primary">{channel.name}</div>
          )}
        </div>

        {/* Description */}
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('notifications:general.description')}</label>
          {editing ? (
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={t('notifications:wizardInfo.descriptionPlaceholder', { defaultValue: 'Optional description' })}
              className="w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50" />
          ) : (
            <div className="p-4 bg-surface-tertiary rounded-lg text-content-secondary">
              {channel.description || <span className="text-content-muted">{t('notifications:general.noDescription')}</span>}
            </div>
          )}
        </div>

        {/* Type (read-only) */}
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('notifications:general.type')}</label>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <span className={`text-xs px-2 py-0.5 rounded ${channelTypeColors[channel.type]}`}>{channel.type}</span>
          </div>
        </div>

        {/* Enabled */}
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('common:status.active')}</label>
          {editing ? (
            <div className="flex items-center gap-3 p-4 bg-surface-tertiary rounded-lg">
              <button type="button" onClick={() => setEnabled(!enabled)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  enabled ? 'bg-green-600' : 'bg-gray-600'
                }`}>
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  enabled ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
              <span className="text-sm text-content-secondary">{enabled ? t('common:enabled') : t('common:disabled')}</span>
            </div>
          ) : (
            <div className="p-4 bg-surface-tertiary rounded-lg">
              {channel.enabled ? (
                <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-400">{t('common:status.active')}</span>
              ) : (
                <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{t('common:disabled')}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Save / Cancel */}
      {editing && (
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
          <button onClick={handleCancel} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
          <button onClick={handleSave} disabled={updateMutation.isPending || !name.trim()}
            className="px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors">
            {updateMutation.isPending ? t('common:saving') : t('common:save')}
          </button>
        </div>
      )}
    </div>
  );
}
