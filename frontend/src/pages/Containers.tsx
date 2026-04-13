import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../services/api';
import type { TraefikInstance } from '../types/models';
import { DataView } from '../components/DataView';
import InstanceListItem from './containers/InstanceListItem';
import InstanceGridItem from './containers/InstanceGridItem';
import PendingUpdatesSection from './containers/PendingUpdatesSection';

export default function Containers() {
  const { t } = useTranslation(['containers', 'common']);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const { data: instances, isLoading } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  const filtered = useMemo(() => {
    if (!instances) return [];
    return instances.filter((i) => {
      if (search && !i.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (roleFilter && i.role !== roleFilter) return false;
      if (statusFilter && i.status !== statusFilter) return false;
      return true;
    });
  }, [instances, search, roleFilter, statusFilter]);

  const sc = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <>
      <DataView
        title={t('containers:title')}
        subtitle={t('containers:subtitle')}
        icon={ServerStackIcon}
        addButton={{ label: t('containers:newInstance'), to: '/containers/new' }}
        data={filtered}
        isLoading={isLoading}
        keyExtractor={(i) => i.id}
        renderListItem={(i) => <InstanceListItem instance={i} />}
        renderGridItem={(i) => <InstanceGridItem instance={i} />}
        searchPlaceholder={t('containers:searchPlaceholder', 'Search instances...')}
        searchValue={search}
        onSearch={setSearch}
        filterSlot={
          <>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={sc}>
              <option value="">{t('common:filters.allRoles')}</option>
              <option value="MASTER">{t('common:roles.master')}</option>
              <option value="DISPATCHER">{t('common:roles.dispatcher')}</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={sc}>
              <option value="">{t('common:filters.allStatuses')}</option>
              <option value="RUNNING">{t('common:status.running')}</option>
              <option value="STOPPED">{t('common:status.stopped')}</option>
            </select>
          </>
        }
        emptyIcon={ServerStackIcon}
        emptyText={t('containers:noInstances')}
        viewKey="containers"
      />

      <div className="px-8 pb-8">
        <PendingUpdatesSection onStartUpdate={() => {}} />
      </div>
    </>
  );
}
