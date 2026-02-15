import { useState, useEffect, FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { domainApi, traefikApi, ovhApi, dynhostApi, certificateApi, routeApi } from '../services/api';
import {
  PlusIcon,
  GlobeAltIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import type { Domain, TraefikInstance, OvhCredential, Route } from '../types/models';
import DomainFormModal from './domains/DomainFormModal';
import DomainCard from './domains/DomainCard';
import type { DomainWithCounts } from './domains/DomainCard';
import { DOMAIN_FORM_INITIAL } from './domains/GeneralTab';
import type { DomainFormData } from './domains/GeneralTab';

type ModalTab = 'general' | 'routes' | 'dynhost' | 'certificate';

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
  currentWildcards?: string[];
}

export default function Domains() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingDomain, setEditingDomain] = useState<Domain | null>(null);
  const [activeTab, setActiveTab] = useState<ModalTab>('general');
  const [formData, setFormData] = useState<DomainFormData>(DOMAIN_FORM_INITIAL);
  const [domainRoutes, setDomainRoutes] = useState<Route[]>([]);
  const [wildcardAnalysis, setWildcardAnalysis] = useState<WildcardAnalysis | null>(null);
  const [isAnalyzingWildcards, setIsAnalyzingWildcards] = useState(false);

  const { data: domains, isLoading } = useQuery<DomainWithCounts[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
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
    refetchInterval: 60000,
  });

  // Load routes and wildcard analysis when editing
  useEffect(() => {
    if (editingDomain?.id) {
      routeApi.getRoutes({ domainId: editingDomain.id })
        .then((res) => setDomainRoutes(res.data))
        .catch(() => setDomainRoutes([]));

      if (editingDomain.certificateType === 'LETSENCRYPT') {
        setIsAnalyzingWildcards(true);
        domainApi.analyzeWildcards(editingDomain.id)
          .then((res) => setWildcardAnalysis(res.data))
          .catch(() => setWildcardAnalysis(null))
          .finally(() => setIsAnalyzingWildcards(false));
      }
    } else {
      setDomainRoutes([]);
      setWildcardAnalysis(null);
    }
  }, [editingDomain?.id]);

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => domainApi.createDomain(data),
    onSuccess: () => {
      toast.success('Domain created');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      setShowModal(false);
      resetForm();
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to create');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      domainApi.updateDomain(id, data),
    onSuccess: () => {
      toast.success('Domain updated');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      setShowModal(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => domainApi.deleteDomain(id),
    onSuccess: () => {
      toast.success('Domain deleted');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to delete');
    },
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) => ovhApi.syncDomain(id),
    onSuccess: () => {
      toast.success('Sync completed');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Sync failed');
    },
  });

  const syncWildcardsMutation = useMutation({
    mutationFn: (domainId: string) => domainApi.syncWildcards(domainId),
    onSuccess: (res) => {
      const data = res.data as WildcardAnalysis & { added?: string[] };
      if (data.added && data.added.length > 0) {
        toast.success(`Wildcards ajoutés: ${data.added.join(', ')}`);
        setFormData((prev) => ({
          ...prev,
          wildcardSans: data.currentWildcards || prev.wildcardSans,
        }));
        if (editingDomain?.id) {
          domainApi.analyzeWildcards(editingDomain.id)
            .then((res) => setWildcardAnalysis(res.data))
            .catch(() => {});
        }
        queryClient.invalidateQueries({ queryKey: ['domains'] });
      } else {
        toast.success('Wildcards déjà à jour');
      }
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Échec de la synchronisation');
    },
  });

  const resetForm = () => {
    setFormData({ ...DOMAIN_FORM_INITIAL });
    setEditingDomain(null);
    setActiveTab('general');
    setWildcardAnalysis(null);
  };

  const handleEdit = (domain: DomainWithCounts) => {
    setEditingDomain(domain);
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
    });
    setShowModal(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const data = {
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    };

    if (editingDomain) {
      updateMutation.mutate({ id: editingDomain.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleClose = () => {
    setShowModal(false);
    resetForm();
  };

  const downloadCaRoot = async () => {
    try {
      const response = await certificateApi.downloadCaRoot();
      const blob = new Blob([response.data], { type: 'application/x-pem-file' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'traefik-manager-ca.pem';
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CA root downloaded');
    } catch {
      toast.error('Failed to download CA root');
    }
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Domains</h1>
          <p className="text-gray-400 mt-1">Manage your domains, DynHost and certificates</p>
          {publicIp && (
            <p className="text-sm text-gray-500 mt-1">
              Public IP: <span className="text-primary-400 font-mono">{publicIp}</span>
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={downloadCaRoot}
            className="flex items-center px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white"
            title="Download CA root certificate for local SSL"
          >
            <ArrowDownTrayIcon className="h-5 w-5 mr-2" />
            CA Root
          </button>
          <button
            onClick={() => { resetForm(); setShowModal(true); }}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Domain
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : domains && domains.length > 0 ? (
        <div className="grid gap-4">
          {domains.map((domain) => (
            <DomainCard
              key={domain.id}
              domain={domain}
              onEdit={handleEdit}
              onDelete={(id) => deleteMutation.mutate(id)}
              onSync={(id) => syncMutation.mutate(id)}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 bg-gray-800 rounded-xl border border-gray-700">
          <GlobeAltIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
          <p className="text-gray-400">No domains yet</p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 text-primary-400 hover:text-primary-300"
          >
            Add your first domain
          </button>
        </div>
      )}

      {showModal && (
        <DomainFormModal
          editingDomain={editingDomain}
          formData={formData}
          setFormData={setFormData}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          instances={instances}
          ovhCredentials={ovhCredentials}
          publicIp={publicIp}
          wildcardAnalysis={wildcardAnalysis}
          isAnalyzingWildcards={isAnalyzingWildcards}
          onSyncWildcards={(domainId) => syncWildcardsMutation.mutate(domainId)}
          isSyncingWildcards={syncWildcardsMutation.isPending}
          domainRoutes={domainRoutes}
          setDomainRoutes={setDomainRoutes}
          onSubmit={handleSubmit}
          onClose={handleClose}
        />
      )}
    </div>
  );
}
