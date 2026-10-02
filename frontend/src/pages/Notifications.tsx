// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { BellIcon } from '@heroicons/react/24/outline';
import { notificationsApi } from '../services/api';
import type { NotificationChannel } from '../types/models';
import { DataView } from '../components/DataView';
import ChannelListItem from './notifications/ChannelListItem';
import ChannelGridItem from './notifications/ChannelGridItem';

export default function Notifications() {
  const { t } = useTranslation(['notifications', 'common']);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const { data: channels, isLoading } = useQuery<NotificationChannel[]>({
    queryKey: ['notification-channels'],
    queryFn: () => notificationsApi.listChannels().then((r) => r.data),
  });

  const filtered = useMemo(() => {
    if (!channels) return [];
    return channels.filter((c) => {
      if (search && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (typeFilter && c.type !== typeFilter) return false;
      return true;
    });
  }, [channels, search, typeFilter]);

  const sc = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <DataView
      title={t('notifications:title')}
      subtitle={t('notifications:subtitle')}
      icon={BellIcon}
      addButton={{ label: t('notifications:addChannel'), to: '/notifications/new' }}
      data={filtered}
      isLoading={isLoading}
      keyExtractor={(c) => c.id}
      renderListItem={(c) => <ChannelListItem channel={c} />}
      renderGridItem={(c) => <ChannelGridItem channel={c} />}
      searchPlaceholder={t('notifications:searchPlaceholder', 'Search channels...')}
      searchValue={search}
      onSearch={setSearch}
      filterSlot={
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={sc}>
          <option value="">{t('common:filters.allTypes')}</option>
          <option value="EMAIL">Email</option>
          <option value="DISCORD">Discord</option>
          <option value="SIGNAL">Signal</option>
        </select>
      }
      emptyIcon={BellIcon}
      emptyText={t('notifications:noChannels')}
      emptyHint={t('notifications:noChannelsHint')}
      viewKey="notifications"
    />
  );
}
