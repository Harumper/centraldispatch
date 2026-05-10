import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { domainApi, ovhApi, certificateApi, dnsApi } from '../services/api';
import { GlobeAltIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import type { DomainWithCounts } from './domains/types';
import { DataView } from '../components/DataView';
import DomainListItem from './domains/DomainListItem';
import DomainGridItem from './domains/DomainGridItem';

export default function Domains() {
  const { t } = useTranslation(['domains', 'common']);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [syncStatusFilter, setSyncStatusFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');

  const { data: domains, isLoading } = useQuery<DomainWithCounts[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
  });

  const { data: dnsZones } = useQuery<Array<Record<string, unknown>>>({
    queryKey: ['dns-zones'],
    queryFn: () => dnsApi.listZones().then((res) => res.data),
    staleTime: 30_000,
  });

  const localDnsSet = useMemo(() => {
    const s = new Set<string>();
    for (const z of dnsZones || []) {
      const name = (z.name as string | undefined)?.toLowerCase();
      if (name) s.add(name);
    }
    return s;
  }, [dnsZones]);

  const syncMutation = useMutation({
    mutationFn: (id: string) => ovhApi.syncDomain(id),
    onSuccess: () => { toast.success('Sync completed'); queryClient.invalidateQueries({ queryKey: ['domains'] }); },
    onError: (error: { response?: { data?: { error?: string } } }) => toast.error(error.response?.data?.error || 'Sync failed'),
  });

  const filtered = useMemo(() => {
    if (!domains) return [];
    return domains.filter((d) => {
      if (search && !d.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (syncStatusFilter && d.syncStatus !== syncStatusFilter) return false;
      if (providerFilter && d.provider !== providerFilter) return false;
      return true;
    });
  }, [domains, search, syncStatusFilter, providerFilter]);

  const downloadCaRoot = async () => {
    try {
      const response = await certificateApi.downloadCaRoot();
      const blob = new Blob([response.data], { type: 'application/x-pem-file' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'centraldispatch-ca.pem'; a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CA root downloaded');
    } catch { toast.error('Failed to download CA root'); }
  };

  const sc = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <DataView
      title={t('domains:title')}
      subtitle={t('domains:subtitle')}
      icon={GlobeAltIcon}
      addButton={{ label: t('domains:addDomain'), to: '/domains/new' }}
      data={filtered}
      isLoading={isLoading}
      keyExtractor={(d) => d.id}
      renderListItem={(d) => <DomainListItem domain={d} hasLocalDns={localDnsSet.has(d.name.toLowerCase())} onSync={(id) => syncMutation.mutate(id)} />}
      renderGridItem={(d) => <DomainGridItem domain={d} hasLocalDns={localDnsSet.has(d.name.toLowerCase())} />}
      searchPlaceholder={t('domains:searchPlaceholder', 'Search domains...')}
      searchValue={search}
      onSearch={setSearch}
      filterSlot={
        <>
          <select value={syncStatusFilter} onChange={(e) => setSyncStatusFilter(e.target.value)} className={sc}>
            <option value="">{t('domains:filters.allSyncStatuses', 'All sync states')}</option>
            <option value="OK">{t('domains:filters.syncOk', 'Sync OK')}</option>
            <option value="SYNC_FAILED">{t('domains:filters.syncFailed', 'Sync failed')}</option>
          </select>
          <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)} className={sc}>
            <option value="">{t('common:filters.allProviders')}</option>
            <option value="OVH">OVH</option>
            <option value="CLOUDFLARE">Cloudflare</option>
            <option value="MANUAL">Manual</option>
            <option value="LOCAL">Local</option>
          </select>
        </>
      }
      headerExtra={
        <button onClick={downloadCaRoot}
          className="flex items-center gap-2 px-4 py-2 bg-surface-tertiary border border-border rounded-lg hover:bg-surface-tertiary/80 transition-colors text-content-secondary">
          <ArrowDownTrayIcon className="h-5 w-5" />{t('domains:caRoot')}
        </button>
      }
      emptyIcon={GlobeAltIcon}
      emptyText={t('domains:noDomains')}
      viewKey="domains"
    />
  );
}
