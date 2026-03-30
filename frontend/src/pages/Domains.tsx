import { useState, FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { domainApi, traefikApi, ovhApi, certificateApi } from '../services/api';
import {
  PlusIcon,
  GlobeAltIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance, OvhCredential } from '../types/models';
import DomainCard from './domains/DomainCard';
import type { DomainWithCounts } from './domains/DomainCard';
import GeneralTab, { DOMAIN_FORM_INITIAL } from './domains/GeneralTab';
import type { DomainFormData } from './domains/GeneralTab';

export default function Domains() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showCreate, setShowCreate] = useState(false);
  const [formData, setFormData] = useState<DomainFormData>(DOMAIN_FORM_INITIAL);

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

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => domainApi.createDomain(data),
    onSuccess: () => {
      toast.success('Domain created');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      setShowCreate(false);
      setFormData({ ...DOMAIN_FORM_INITIAL });
    },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to create'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => domainApi.deleteDomain(id),
    onSuccess: () => {
      toast.success('Domain deleted');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to delete'),
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) => ovhApi.syncDomain(id),
    onSuccess: () => {
      toast.success('Sync completed');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Sync failed'),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    });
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
        </div>
        <div className="flex gap-2">
          <button onClick={downloadCaRoot}
            className="flex items-center px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white">
            <ArrowDownTrayIcon className="h-5 w-5 mr-2" />CA Root
          </button>
          <button onClick={() => { setFormData({ ...DOMAIN_FORM_INITIAL }); setShowCreate(true); }}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white">
            <PlusIcon className="h-5 w-5 mr-2" />Add Domain
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : domains && domains.length > 0 ? (
        <div className="grid gap-4">
          {domains.map((domain) => (
            <DomainCard key={domain.id} domain={domain}
              onEdit={(d) => navigate(`/domains/${d.id}`)}
              onDelete={(id) => deleteMutation.mutate(id)}
              onSync={(id) => syncMutation.mutate(id)}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 bg-gray-800 rounded-xl border border-gray-700">
          <GlobeAltIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
          <p className="text-gray-400">No domains yet</p>
          <button onClick={() => setShowCreate(true)} className="mt-4 text-primary-400 hover:text-primary-300">
            Add your first domain
          </button>
        </div>
      )}

      {/* Create Domain Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl w-full max-w-2xl border border-gray-700 max-h-[90vh] overflow-hidden flex flex-col">
            <div className="p-6 border-b border-gray-700">
              <h2 className="text-xl font-semibold text-white">New Domain</h2>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <GeneralTab
                formData={formData} setFormData={setFormData}
                editingDomain={null} instances={instances}
                ovhCredentials={ovhCredentials}
                wildcardAnalysis={null} isAnalyzingWildcards={false}
                onSyncWildcards={() => {}} isSyncingWildcards={false}
                onSubmit={handleSubmit} onCancel={() => setShowCreate(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
