// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import { traefikApi, containerUpdatesApi } from '../services/api';
import LogsModal from '../components/LogsModal';
import type { TraefikInstance } from '../types/models';
import { DataView } from '../components/DataView';
import InstanceListItem from './containers/InstanceListItem';
import InstanceGridItem from './containers/InstanceGridItem';
import PendingUpdatesSection from './containers/PendingUpdatesSection';
import UpdateProgressModal from '../components/updateProgressModal';

export default function Containers() {
  const { t } = useTranslation(['containers', 'common']);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [logsInstance, setLogsInstance] = useState<TraefikInstance | null>(null);
  const [updateJob, setUpdateJob] = useState<{ jobId: string; instanceId: string; instanceName: string } | null>(null);

  // Reuses the proven flow from InstanceDetail.handleUpdate. The confirm() is
  // already done in PendingUpdatesSection before it calls onStartUpdate, so we
  // do not re-confirm here.
  const handleStartUpdate = async (instanceId: string, instanceName: string) => {
    try {
      const res = await containerUpdatesApi.updateInstance(instanceId);
      const { jobId } = res.data as { jobId: string };
      setUpdateJob({ jobId, instanceId, instanceName });
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(message || 'Failed to start update');
    }
  };

  const deployMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deploy(id),
    onSuccess: () => { toast.success(t('containers:deployed', 'Deployed')); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: () => toast.error(t('containers:deployFailed', 'Deploy failed')),
  });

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
        renderListItem={(i) => <InstanceListItem instance={i} onDeploy={(id) => deployMutation.mutate(id)} onLogs={setLogsInstance} />}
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
        <PendingUpdatesSection onStartUpdate={handleStartUpdate} />
      </div>

      {logsInstance && (
        <LogsModal instance={logsInstance} onClose={() => setLogsInstance(null)} />
      )}

      {updateJob && (
        <UpdateProgressModal
          instanceId={updateJob.instanceId}
          instanceName={updateJob.instanceName}
          jobId={updateJob.jobId}
          onClose={() => setUpdateJob(null)}
        />
      )}
    </>
  );
}
