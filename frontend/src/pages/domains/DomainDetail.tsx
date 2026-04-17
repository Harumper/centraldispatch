import { useState, useEffect, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { domainApi, traefikApi, ovhApi, dynhostApi, routeApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import GeneralTab from './GeneralTab';
import { DOMAIN_FORM_INITIAL } from './GeneralTab';
import type { DomainFormData } from './GeneralTab';
import RoutesTab from './RoutesTab';
import DynHostTab from './DynHostTab';
import CertificateTab from './CertificateTab';
import DomainSettingsTab from './DomainSettingsTab';
import {
  ArrowLeftIcon,
  GlobeAltIcon,
  AdjustmentsHorizontalIcon,
  DocumentTextIcon,
  ShieldCheckIcon,
  SignalIcon,
  ExclamationTriangleIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import { importApi } from '../../services/api';
import type { Domain, TraefikInstance, OvhCredential, Route } from '../../types/models';

type TabKey = 'general' | 'certificate' | 'dynhost' | 'routes' | 'advanced';

// Tab labels are translated inside the component via useTranslation
const TAB_KEYS: Array<{ key: TabKey; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'general', Icon: AdjustmentsHorizontalIcon },
  { key: 'certificate', Icon: ShieldCheckIcon },
  { key: 'dynhost', Icon: SignalIcon },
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
  const [activeTab, setActiveTab] = useState<TabKey>('general');
  const [formData, setFormData] = useState<DomainFormData>(DOMAIN_FORM_INITIAL);
  const [domainRoutes, setDomainRoutes] = useState<Route[]>([]);
  const [wildcardAnalysis, setWildcardAnalysis] = useState<WildcardAnalysis | null>(null);
  const [isAnalyzingWildcards, setIsAnalyzingWildcards] = useState(false);

  const { data: domain, isLoading } = useQuery<Domain>({
    queryKey: ['domain', id],
    queryFn: () => domainApi.getDomain(id!).then((res) => res.data),
    enabled: !!id,
  });

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  const { data: ovhCredentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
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
        provider: domain.provider,
        traefikId: domain.traefikId || '',
        autoSync: domain.autoSync,
        certificateType: domain.certificateType || 'LETSENCRYPT',
        ovhCredentialId: domain.ovhCredentialId || '',
        wildcardSans: domain.wildcardSans || [],
        wwwRedirect: domain.wwwRedirect || 'NONE',
        forceHttps: domain.forceHttps !== false,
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
      toast.success('Domain updated');
      queryClient.invalidateQueries({ queryKey: ['domain', id] });
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => domainApi.deleteDomain(id!),
    onSuccess: () => {
      toast.success('Domain deleted');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      navigate('/domains');
    },
  });

  const syncWildcardsMutation = useMutation({
    mutationFn: () => domainApi.syncWildcards(id!),
    onSuccess: (res) => {
      const data = res.data as WildcardAnalysis & { added?: string[] };
      if (data.added?.length) {
        toast.success(`Wildcards added: ${data.added.join(', ')}`);
        setFormData(prev => ({ ...prev, wildcardSans: data.currentWildcards || prev.wildcardSans }));
        domainApi.analyzeWildcards(id!)
          .then((res) => setWildcardAnalysis(res.data))
          .catch(() => {});
      } else {
        toast.success('Wildcards already up to date');
      }
    },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Sync failed'),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveFormData();
  };

  const saveFormData = () => {
    updateMutation.mutate({
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    });
  };

  const handleExport = async (format: 'yaml' | 'json') => {
    if (!domain) return;
    try {
      const res = format === 'json'
        ? await importApi.exportJson({ domainId: domain.id })
        : await importApi.export({ domainId: domain.id });
      const mime = format === 'json' ? 'application/json' : 'text/yaml';
      const body = format === 'json' ? JSON.stringify(res.data, null, 2) : (res.data as string);
      const blob = new Blob([body], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${domain.name}-${new Date().toISOString().split('T')[0]}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${domain.name} as ${format.toUpperCase()}`);
    } catch {
      toast.error('Export failed');
    }
  };

  const handleDelete = async () => {
    if (!domain) return;
    if (await confirm({
      title: 'Delete domain',
      message: `Delete "${domain.name}"? All routes and DNS records will be deleted.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })) {
      deleteMutation.mutate();
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 flex justify-center py-24">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
      </div>
    );
  }

  if (!domain) {
    return (
      <div className="p-8">
        <button onClick={() => navigate('/domains')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')}
        </button>
        <div className="text-center py-24 text-content-secondary">{t('common:errors.notFound')}</div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/domains')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')}
      </button>

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-6">
          <div className="p-3 rounded-xl bg-cyan-500/20">
            <GlobeAltIcon className="h-7 w-7 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{domain.name}</h1>
            {domain.traefikId && instances && (
              <p className="text-sm text-content-secondary mt-0.5">
                Assigned to <span className="text-content-secondary">{instances.find(i => i.id === domain.traefikId)?.name || 'Unknown instance'}</span>
              </p>
            )}
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{domain.provider}</span>
              <span className="text-xs px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">{domain.certificateType}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => handleExport('yaml')} title="Export this domain as YAML"
            className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
            <ArrowDownTrayIcon className="h-4 w-4 mr-1.5" />YAML
          </button>
          <button onClick={() => handleExport('json')} title="Export this domain as JSON"
            className="flex items-center px-3 py-1.5 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
            <ArrowDownTrayIcon className="h-4 w-4 mr-1.5" />JSON
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-border/50">
        {TAB_KEYS.map(({ key, Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-white' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
            }`}>
            <Icon className="h-4 w-4" />
            {t(`domains:tabs.${key}`)}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'general' && (
          <GeneralTab formData={formData} setFormData={setFormData} editingDomain={domain}
            instances={instances} ovhCredentials={ovhCredentials} onSubmit={handleSubmit} onCancel={() => navigate('/domains')} />
        )}
        {activeTab === 'certificate' && (
          <CertificateTab domain={domain} formData={formData} setFormData={setFormData}
            wildcardAnalysis={wildcardAnalysis} isAnalyzingWildcards={isAnalyzingWildcards}
            onSyncWildcards={() => syncWildcardsMutation.mutate()} isSyncingWildcards={syncWildcardsMutation.isPending}
            onSaveCertConfig={saveFormData} />
        )}
        {activeTab === 'dynhost' && (
          <DynHostTab domain={domain} publicIp={publicIp ?? null}
            onSwitchTab={(tab: string) => setActiveTab(tab as TabKey)} />
        )}
        {activeTab === 'routes' && <RoutesTab domain={domain} domainRoutes={domainRoutes} />}
        {activeTab === 'advanced' && (
          <DomainSettingsTab onDelete={handleDelete} hasRoutes={domainRoutes.length > 0} />
        )}
      </div>
    </div>
  );
}
