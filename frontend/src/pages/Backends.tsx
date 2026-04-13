import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';
import { DataView } from '../components/DataView';
import BackendListItem from './backends/BackendListItem';
import BackendGridItem from './backends/BackendGridItem';

export default function Backends() {
  const { t } = useTranslation(['backends', 'common']);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'reachable' | 'unreachable' | 'unused'>('all');
  const [tagFilter, setTagFilter] = useState('');

  const { data: backends, isLoading } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((r: AxiosResponse) => r.data),
  });

  const allTags = useMemo(() => {
    const s = new Set<string>();
    backends?.forEach((b) => b.tags?.forEach((tag) => s.add(tag)));
    return Array.from(s).sort();
  }, [backends]);

  const filtered = useMemo(() => {
    if (!backends) return [];
    return backends.filter((b) => {
      if (search) {
        const q = search.toLowerCase();
        if (!b.name.toLowerCase().includes(q) && !b.host.toLowerCase().includes(q)) return false;
      }
      if (tagFilter && !b.tags?.includes(tagFilter)) return false;
      if (statusFilter === 'reachable' && !b.reachable) return false;
      if (statusFilter === 'unreachable' && b.reachable) return false;
      if (statusFilter === 'unused' && (b._count?.services || 0) > 0) return false;
      return true;
    });
  }, [backends, search, statusFilter, tagFilter]);

  const selectClass = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <DataView
      title={t('backends:title')}
      subtitle={t('backends:subtitle')}
      icon={ServerStackIcon}
      addButton={{ label: t('backends:addBackend'), to: '/backends/new' }}
      data={filtered}
      isLoading={isLoading}
      keyExtractor={(b) => b.id}
      renderListItem={(b) => <BackendListItem backend={b} />}
      renderGridItem={(b) => <BackendGridItem backend={b} />}
      searchPlaceholder={t('backends:searchPlaceholder')}
      searchValue={search}
      onSearch={setSearch}
      filterSlot={
        <>
          <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className={selectClass}>
            <option value="">{t('backends:filters.allTags')}</option>
            {allTags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className={selectClass}>
            <option value="all">{t('backends:filters.all')}</option>
            <option value="reachable">{t('backends:filters.reachable')}</option>
            <option value="unreachable">{t('backends:filters.unreachable')}</option>
            <option value="unused">{t('backends:filters.unused')}</option>
          </select>
        </>
      }
      emptyIcon={ServerStackIcon}
      emptyText={t('backends:noBackends')}
      viewKey="backends"
    />
  );
}
