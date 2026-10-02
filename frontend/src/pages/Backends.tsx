// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { CircleStackIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';
import { DataView } from '../components/DataView';
import BackendListItem from './backends/BackendListItem';
import BackendGridItem from './backends/BackendGridItem';

const AUTO_TAG = 'auto-created';
const EPHEMERAL_TAG = 'ephemeral';

export default function Backends() {
  const { t } = useTranslation(['backends', 'common']);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'reachable' | 'unreachable' | 'unused'>('all');
  const [tagFilter, setTagFilter] = useState('');
  const [showAuto, setShowAuto] = useState(false);
  const [showEphemeral, setShowEphemeral] = useState(false);

  // Fetch ephemeral backends too; they are hidden client-side unless toggled.
  const { data: backends, isLoading } = useQuery<Backend[]>({
    queryKey: ['backends', { includeEphemeral: true }],
    queryFn: () => backendApi.list({ includeEphemeral: true }).then((r: AxiosResponse) => r.data),
  });

  // Tags shown in the filter dropdown — auto-created and ephemeral tags are
  // hidden because they each have a dedicated toggle.
  const allTags = useMemo(() => {
    const s = new Set<string>();
    backends?.forEach((b) => b.tags?.forEach((tag) => {
      if (tag !== AUTO_TAG && tag !== EPHEMERAL_TAG) s.add(tag);
    }));
    return Array.from(s).sort();
  }, [backends]);

  const autoCount = useMemo(
    () => (backends || []).filter(b => !b.ephemeral && b.tags?.includes(AUTO_TAG)).length,
    [backends]
  );

  const ephemeralCount = useMemo(
    () => (backends || []).filter(b => b.ephemeral).length,
    [backends]
  );

  const filtered = useMemo(() => {
    if (!backends) return [];
    return backends.filter((b) => {
      if (b.ephemeral) {
        if (!showEphemeral) return false;
      } else if (!showAuto && b.tags?.includes(AUTO_TAG)) {
        return false;
      }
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
  }, [backends, search, statusFilter, tagFilter, showAuto, showEphemeral]);

  const selectClass = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <DataView
      title={t('backends:title')}
      subtitle={t('backends:subtitle')}
      icon={CircleStackIcon}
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
          {autoCount > 0 && (
            <label className="flex items-center gap-2 px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm cursor-pointer text-content-secondary hover:text-content-primary">
              <input
                type="checkbox"
                checked={showAuto}
                onChange={(e) => setShowAuto(e.target.checked)}
                className="rounded bg-surface-tertiary border-border-secondary text-primary-500"
              />
              <span>{t('backends:filters.showAuto', { defaultValue: 'Show auto-created ({{n}})', n: autoCount })}</span>
            </label>
          )}
          {ephemeralCount > 0 && (
            <label className="flex items-center gap-2 px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm cursor-pointer text-content-secondary hover:text-content-primary">
              <input
                type="checkbox"
                checked={showEphemeral}
                onChange={(e) => setShowEphemeral(e.target.checked)}
                className="rounded bg-surface-tertiary border-border-secondary text-amber-500"
              />
              <span>{t('backends:filters.showEphemeral', { defaultValue: 'Show temporary ({{n}})', n: ephemeralCount })}</span>
            </label>
          )}
        </>
      }
      emptyIcon={CircleStackIcon}
      emptyText={t('backends:noBackends')}
      viewKey="backends"
    />
  );
}
