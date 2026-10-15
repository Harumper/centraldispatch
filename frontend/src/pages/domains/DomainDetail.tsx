// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, FormEvent } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { domainApi, traefikApi, dynhostApi, routeApi } from '../../services/api';
import type { AxiosError } from 'axios';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import GeneralTab from './GeneralTab';
import { DOMAIN_FORM_INITIAL, pickDomainFormFields } from './domainFormDefaults';
import type { DomainFormData } from './GeneralTab';
import RoutesTab from './RoutesTab';
import DnsTab from './DnsTab';
import LocalCheckBadge from './LocalCheckBadge';
import DynHostTab from './DynHostTab';
import CertificateTab from './CertificateTab';
import DomainWafTab from './DomainWafTab';
import DomainSettingsTab from './DomainSettingsTab';
import {
  GlobeAltIcon,
  AdjustmentsHorizontalIcon,
  DocumentTextIcon,
  ShieldCheckIcon,
  SignalIcon,
  ExclamationTriangleIcon,
  ArrowDownTrayIcon,
  ShieldExclamationIcon,
} from '@heroicons/react/24/outline';
import ExportModal from '../../components/ExportModal';
import DetailLayout from '../../components/DetailLayout';
import type { Domain, TraefikInstance, Route } from '../../types/models';
import { deletionMessage } from '../../lib/deletionImpact';

type TabKey = 'general' | 'certificate' | 'waf' | 'dynhost' | 'dns' | 'routes' | 'advanced';

// Tab labels are translated inside the component via useTranslation
const TAB_KEYS: Array<{ key: TabKey; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'general', Icon: AdjustmentsHorizontalIcon },
  { key: 'certificate', Icon: ShieldCheckIcon },
  { key: 'waf', Icon: ShieldExclamationIcon }, // Track 2 brique 4: the WAF per domain
  { key: 'dynhost', Icon: SignalIcon },
  { key: 'dns', Icon: GlobeAltIcon },
  { key: 'routes', Icon: DocumentTextIcon },
  { key: 'advanced', Icon: ExclamationTriangleIcon },
];

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
  currentWildcards?: string[];
}

export default function DomainDetail() {
  const { t } = useTranslation(['domains', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [searchParams] = useSearchParams();
  // `?tab=dns` deep-links straight to a tab (Settings › DNS local-zones rows).
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TabKey>(TAB_KEYS.some(k => k.key === requestedTab) ? requestedTab as TabKey : 'general');
  const [formData, setFormData] = useState<DomainFormData>(DOMAIN_FORM_INITIAL);
  const [domainRoutes, setDomainRoutes] = useState<Route[]>([]);
  const [wildcardAnalysis, setWildcardAnalysis] = useState<WildcardAnalysis | null>(null);
  const [isAnalyzingWildcards, setIsAnalyzingWildcards] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const { data: domain, isLoading } = useQuery<Domain>({
    queryKey: ['domain', id],
    queryFn: () => domainApi.getDomain(id!).then((res) => res.data),
    enabled: !!id,
  });

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  const { data: publicIp } = useQuery<string>({
    queryKey: ['public-ip'],
    queryFn: () => dynhostApi.getPublicIp().then((res) => res.data.ip),
  });

  // Load form data when domain is fetched
  useEffect(() => {
    if (domain) {
      setFormData({
        name: domain.name,
        description: domain.description || '',
        traefikId: domain.traefikId || '',
        certificateType: domain.certificateType || 'LETSENCRYPT',
        certMode: domain.certMode || 'DNS_WILDCARD',
        wildcardSans: domain.wildcardSans || [],
        wwwRedirect: domain.wwwRedirect || 'NONE',
        forceHttps: domain.forceHttps !== false,
        disableLanOnly: domain.disableLanOnly === true,
        acmeCredentialId: domain.acmeCredentialId || '',
      });

      routeApi.getRoutes({ domainId: domain.id })
        .then((res) => setDomainRoutes(res.data))
        .catch(() => setDomainRoutes([]));

      if (domain.certificateType === 'LETSENCRYPT') {
        setIsAnalyzingWildcards(true);
        domainApi.analyzeWildcards(domain.id)
          .then((res) => setWildcardAnalysis(res.data))
          .catch(() => setWildcardAnalysis(null))
          .finally(() => setIsAnalyzingWildcards(false));
      }
    }
  }, [domain]);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => domainApi.updateDomain(id!, data),
    onSuccess: () => {
      toast.success(t('domains:detail.updated'));
      queryClient.invalidateQueries({ queryKey: ['domain', id] });
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
    onError: (error: { response?: { data?: { error?: string } } }) =>
      toast.error(error.response?.data?.error || t('domains:detail.updateFailed')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => domainApi.deleteDomain(id!),
    onSuccess: () => {
      toast.success(t('domains:detail.deleted'));
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      navigate('/domains');
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:detail.deleteFailed'))),
  });

  const syncWildcardsMutation = useMutation({
    mutationFn: () => domainApi.syncWildcards(id!),
    onSuccess: (res) => {
      const data = res.data as WildcardAnalysis & { added?: string[] };
      if (data.added?.length) {
        toast.success(t('domains:detail.wildcardsAdded', { list: data.added.join(', ') }));
        setFormData(prev => ({ ...prev, wildcardSans: data.currentWildcards || prev.wildcardSans }));
        domainApi.analyzeWildcards(id!)
          .then((res) => setWildcardAnalysis(res.data))
          .catch(() => {});
      } else {
        toast.success(t('domains:detail.wildcardsUpToDate'));
      }
    },
    onError: (error: AxiosError<{ error?: string }>) => toast.error(error.response?.data?.error || t('domains:detail.syncFailed')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveFormData();
  };

  const saveFormData = () => {
    // Allowlisted fields only (strict backend schema).
    updateMutation.mutate({
      ...pickDomainFormFields(formData),
      traefikId: formData.traefikId || null,
    });
  };

  const handleDelete = async () => {
    if (!domain) return;
    if (await confirm({
      title: t('domains:detail.deleteTitle'),
      message: deletionMessage({
        intro: t('domains:detail.deleteIntro', { name: domain.name }),
        impacts: [
          { count: domainRoutes.length, singular: t('domains:detail.impactRoute'), plural: t('domains:detail.impactRoutes'), effect: t('domains:detail.effectRoutesDeleted') },
          { count: domain.records?.length ?? 0, singular: t('domains:detail.impactRecord'), plural: t('domains:detail.impactRecords'), effect: t('domains:detail.effectDeleted') },
          { count: domain.dynHost ? 1 : 0, singular: t('domains:detail.impactDynhost'), plural: t('domains:detail.impactDynhosts'), effect: t('domains:detail.effectDeleted') },
        ],
        notes: domain.localZone ? [t('domains:detail.zoneKeptNote')] : [],
        footer: t('domains:detail.cannotUndo'),
      }),
      confirmLabel: t('common:delete'),
      variant: 'danger',
    })) {
      deleteMutation.mutate();
    }
  };

  const back = { label: t('common:back'), onClick: () => navigate('/domains') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!domain) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const assignedInstance = domain.traefikId && instances ? (instances.find(i => i.id === domain.traefikId)?.name || t('domains:detail.unknownInstance')) : null;

  return (
    <DetailLayout
      back={back}
      icon={<div className="p-3 rounded-xl bg-info-bg"><GlobeAltIcon className="h-7 w-7 text-cyan-400" /></div>}
      title={domain.name}
      subtitle={assignedInstance && <>{t('domains:detail.assignedTo')} <span className="text-content-secondary">{assignedInstance}</span></>}
      badges={<>
        <span className="text-xs px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">{domain.certificateType}</span>
        {domain.localZone && <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">{t('domains:detail.localDnsBadge')}</span>}
        <LocalCheckBadge localZone={domain.localZone} localCheckStatus={domain.localCheckStatus} localCheckedAt={domain.localCheckedAt} onClick={() => setActiveTab('dns')} />
      </>}
      actions={
        <button onClick={() => setExportOpen(true)}
          className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
          <ArrowDownTrayIcon className="h-4 w-4 mr-1.5" />{t('domains:detail.export')}
        </button>
      }
      belowHeader={<ExportModal isOpen={exportOpen} onClose={() => setExportOpen(false)} lockedDomain={{ id: domain.id, name: domain.name }} hideFilters />}
      tabs={{ items: TAB_KEYS.map(({ key, Icon }) => ({ key, label: t(`domains:tabs.${key}`), icon: Icon })), active: activeTab, onChange: (k) => setActiveTab(k as TabKey) }}
    >
      {activeTab === 'general' && (
        <GeneralTab formData={formData} setFormData={setFormData} editingDomain={domain}
          instances={instances}
          onSubmit={handleSubmit} onCancel={() => navigate('/domains')} />
      )}
      {activeTab === 'certificate' && (
        <CertificateTab domain={domain} routes={domainRoutes} formData={formData} setFormData={setFormData}
          wildcardAnalysis={wildcardAnalysis} isAnalyzingWildcards={isAnalyzingWildcards}
          onSyncWildcards={() => syncWildcardsMutation.mutate()} isSyncingWildcards={syncWildcardsMutation.isPending}
          onSaveCertConfig={saveFormData} />
      )}
      {activeTab === 'waf' && <DomainWafTab domain={domain} />}
      {activeTab === 'dynhost' && (
        <DynHostTab domain={domain} publicIp={publicIp ?? null} />
      )}
      {activeTab === 'dns' && <DnsTab domain={domain} />}
      {activeTab === 'routes' && <RoutesTab domain={domain} domainRoutes={domainRoutes} />}
      {activeTab === 'advanced' && (
        <DomainSettingsTab onDelete={handleDelete} />
      )}
    </DetailLayout>
  );
}
