// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi, domainApi, traefikApi, settingsApi } from '../services/api';
import { ArrowPathIcon, ServerIcon } from '@heroicons/react/24/outline';
import type { Service, Domain, TraefikInstance, AppSettings } from '../types/models';
import { servicePosture, POSTURE_ORDER, type ServicePosture, type PostureHead } from '../lib/servicePosture';
import { recoSummary } from '../lib/postureRecommend';
import { usePostureLabel } from './services/postureLook';
import type { AxiosResponse, AxiosError } from 'axios';
import { DataView } from '../components/DataView';
import type { GroupByConfig } from '../components/DataView';
import ServiceListItem from './services/ServiceListItem';
import ServiceGridItem from './services/ServiceGridItem';
import ArchivedSection from './services/ArchivedSection';

export default function Services() {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [postureFilter, setPostureFilter] = useState<PostureHead | 'reco:upgrade' | 'reco:alert' | ''>('');
  const postureLabel = usePostureLabel();
  const [archivedExpanded, setArchivedExpanded] = useState(false);

  const { data: services, isLoading } = useQuery<Service[]>({
    queryKey: ['services'],
    queryFn: () => serviceApi.getServices({ includeRoutes: true }).then((res: AxiosResponse) => res.data),
  });

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
  });

  // Track 2 brique 1: the same instances source as the canvas and the Transit view (no new endpoint).
  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });
  // Brique 2-bis: the configured freshness of a probe (global roles; scoped staff fall back to the default).
  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((res: AxiosResponse) => res.data), retry: false });
  const postures = useMemo(() => {
    const m = new Map<string, ServicePosture>();
    if (!services || !domains || !instances) return m;
    const byId = new Map(domains.map((d) => [d.id, d]));
    const now = new Date();
    for (const s of services) m.set(s.id, servicePosture(s, byId, instances, now, settings?.backendProbeFreshDays));
    return m;
  }, [services, domains, instances, settings?.backendProbeFreshDays]);
  // Brique 5: the recommender's summary per service — axis B, so only for services with an HTTP path (a transport applies).
  const recos = useMemo(() => {
    const m = new Map<string, 'alert' | 'upgrade' | null>();
    for (const s of services ?? []) if (postures.get(s.id)?.entries.some((e) => e.routeType === 'HTTP')) m.set(s.id, recoSummary(s, { freshDays: settings?.backendProbeFreshDays }));
    return m;
  }, [services, postures, settings?.backendProbeFreshDays]);

  useEffect(() => {
    if (searchParams.get('add') === 'true') navigate('/services/new', { replace: true });
  }, [searchParams, navigate]);

  useEffect(() => {
    const openServiceId = (location.state as { openServiceId?: string } | null)?.openServiceId;
    if (openServiceId) { window.history.replaceState({}, ''); navigate(`/services/${openServiceId}`); }
  }, [location.state, navigate]);

  const filtered = useMemo(() => {
    if (!services) return [];
    return services.filter((s) => {
      if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (domainFilter) {
        const domainIds = s.routes?.map((r) => r.domainId) || [];
        if (!domainIds.includes(domainFilter)) return false;
      }
      if (postureFilter.startsWith('reco:')) { if (recos.get(s.id) !== postureFilter.slice(5)) return false; } // brique 5: the global recap
      else if (postureFilter && postures.get(s.id)?.head !== postureFilter) return false; // the badge you see = the head
      return true;
    });
  }, [services, search, statusFilter, domainFilter, postureFilter, postures, recos]);

  const healthCheckMutation = useMutation({
    mutationFn: (id: string) => serviceApi.checkHealth(id),
    onSuccess: (data: AxiosResponse<{ status: string }>) => {
      toast.success(t('services:toasts.healthStatus', { status: data.data.status }));
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || t('services:toasts.healthCheckFailed')),
  });

  const checkAllHealthMutation = useMutation({
    mutationFn: () => serviceApi.checkAllHealth(),
    onSuccess: (data: AxiosResponse<{ status: string }[]>) => {
      const online = data.data.filter((s) => s.status === 'ONLINE').length;
      toast.success(t('services:toasts.healthCheckAll', { online, total: data.data.length }));
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || t('services:toasts.healthCheckFailed')),
  });

  // Build a domainId→name map for groupBy labels
  const domainMap = useMemo(() => {
    const m = new Map<string, string>();
    domains?.forEach((d) => m.set(d.id, d.name));
    return m;
  }, [domains]);

  const serviceGroupBy = useMemo<GroupByConfig<Service>>(() => ({
    key: (s) => {
      const firstDomainId = s.routes?.[0]?.domainId;
      return firstDomainId || '__no_domain__';
    },
    label: (k) => k === '__no_domain__' ? t('services:noDomain', 'No domain') : (domainMap.get(k) ?? k),
    icon: () => ServerIcon,
    iconColor: (k) => k === '__no_domain__' ? 'text-content-muted' : 'text-cyan-400',
    borderColor: (k) => k === '__no_domain__' ? 'border-border' : 'border-info-border',
    meta: (_k, items) => {
      const online = items.filter((s) => s.status === 'ONLINE').length;
      const total = items.length;
      const color = online === total ? 'text-green-400' : online === 0 ? 'text-red-400' : 'text-yellow-400';
      return [<span key="status" className={color}>{t('services:groupOnline', { online, total })}</span>];
    },
    defaultOpen: false,
  }), [domainMap, t]);

  const sc = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <>
      <DataView
        title={t('services:title')}
        subtitle={t('services:subtitle')}
        icon={ServerIcon}
        addButton={{ label: t('services:addService'), to: '/services/new', tourId: 'services-add' }}
        data={filtered}
        isLoading={isLoading}
        keyExtractor={(s) => s.id}
        renderListItem={(s) => <ServiceListItem service={s} posture={postures.get(s.id)} reco={recos.get(s.id)} onHealthCheck={(id) => healthCheckMutation.mutate(id)} isHealthChecking={healthCheckMutation.isPending} />}
        renderGridItem={(s) => <ServiceGridItem service={s} posture={postures.get(s.id)} reco={recos.get(s.id)} />}
        searchPlaceholder={t('services:searchPlaceholder', 'Search services...')}
        searchValue={search}
        onSearch={setSearch}
        filterSlot={
          <>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={sc}>
              <option value="">{t('common:filters.allStatuses')}</option>
              <option value="ONLINE">{t('common:status.online')}</option>
              <option value="OFFLINE">{t('common:status.offline')}</option>
              <option value="MAINTENANCE">{t('common:status.maintenance')}</option>
            </select>
            {domains && domains.length > 0 && (
              <select value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} className={sc}>
                <option value="">{t('common:filters.allDomains')}</option>
                {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}
            <select value={postureFilter} onChange={(e) => setPostureFilter(e.target.value as typeof postureFilter)} className={sc} aria-label={t('services:posture.filterAll')} data-testid="posture-filter">
              <option value="">{t('services:posture.filterAll')}</option>
              {[...POSTURE_ORDER, 'noRoute' as const, 'unknown' as const].map((h) => <option key={h} value={h}>{postureLabel(h)}</option>)}
              <optgroup label={t('services:reco.title')}>
                <option value="reco:upgrade">{t('services:reco.chip.upgrade')}</option>
                <option value="reco:alert">{t('services:reco.chip.alert')}</option>
              </optgroup>
            </select>
          </>
        }
        headerExtra={
          <button onClick={() => checkAllHealthMutation.mutate()} disabled={checkAllHealthMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-surface-tertiary border border-border rounded-lg hover:bg-surface-tertiary/80 transition-colors text-content-secondary disabled:opacity-50">
            <ArrowPathIcon className={`h-5 w-5 ${checkAllHealthMutation.isPending ? 'animate-spin' : ''}`} />
            {t('services:checkAllHealth')}
          </button>
        }
        groupBy={serviceGroupBy}
        emptyIcon={ServerIcon}
        emptyText={t('services:noServices')}
        viewKey="services"
      />

      <div className="px-8 pb-8">
        <ArchivedSection isExpanded={archivedExpanded} onToggle={() => setArchivedExpanded(!archivedExpanded)} />
      </div>
    </>
  );
}
