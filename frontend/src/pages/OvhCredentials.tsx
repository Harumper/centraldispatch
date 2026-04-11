import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ovhApi } from '../services/api';
import type { OvhCredential } from '../types/models';
import { PlusIcon, CloudIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import OvhCredentialForm from './ovhCredentials/OvhCredentialForm';
import type { OvhFormData } from './ovhCredentials/OvhCredentialForm';
import { formatDate } from '../utils/formatDate';

interface OvhCredentialWithCount extends OvhCredential {
  _count?: { domains?: number };
}

export default function OvhCredentials() {
  const { t } = useTranslation(['ovh', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);

  const { data: credentials, isLoading } = useQuery<OvhCredentialWithCount[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, OvhFormData>({
    mutationFn: (data) => ovhApi.createCredential(data as unknown as Record<string, unknown>),
    onSuccess: () => {
      toast.success('Credential added');
      queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
      setShowModal(false);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to add credential'),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>, formData: OvhFormData) => {
    e.preventDefault();
    createMutation.mutate(formData);
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('ovh:title')}</h1>
          <p className="text-content-secondary mt-1">{t('ovh:subtitle')}</p>
        </div>
        <button onClick={() => setShowModal(true)} className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-content-primary">
          <PlusIcon className="h-5 w-5 mr-2" />
          {t('ovh:addCredential')}
        </button>
      </div>

      <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
        <h3 className="text-blue-400 font-medium mb-2">How to get OVH API credentials</h3>
        <ol className="text-sm text-content-secondary space-y-1 list-decimal list-inside">
          <li>Go to <a href="https://api.ovh.com/createToken/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">https://api.ovh.com/createToken/</a></li>
          <li>Log in, set validity to &quot;Unlimited&quot;, add rights: GET/POST/PUT/DELETE on /domain/*</li>
          <li>Copy the Application Key, Application Secret, and Consumer Key</li>
        </ol>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : credentials && credentials.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {credentials.map((cred) => (
            <div key={cred.id} className={`bg-surface-secondary rounded-xl p-6 border transition-colors cursor-pointer hover:border-border-secondary ${
              cred.isActive ? 'border-green-500/30' : 'border-red-500/30'
            }`} onClick={() => navigate(`/ovh/${cred.id}`)}>
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-start gap-4">
                  <div className={`p-3 rounded-lg relative ${cred.isActive ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                    <CloudIcon className={`h-6 w-6 ${cred.isActive ? 'text-green-400' : 'text-red-400'}`} />
                    <span className={`absolute -top-1 -right-1 w-3 h-3 rounded-full border-2 border-surface-secondary ${cred.isActive ? 'bg-green-400' : 'bg-red-400'}`} />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-content-primary">{cred.name}</h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{cred.endpoint}</span>
                      <span className={`text-xs px-2 py-0.5 rounded ${cred.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                        {cred.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-xs text-content-muted">{t('ovh:domainsLinked')}</p>
                  <p className="text-content-primary mt-0.5">{cred._count?.domains || 0}</p>
                </div>
                <div>
                  <p className="text-xs text-content-muted">{t('common:time.lastUsed')}</p>
                  <p className="text-content-primary mt-0.5">{cred.lastUsedAt ? formatDate(cred.lastUsedAt) : t('common:never')}</p>
                </div>
                <div>
                  <p className="text-xs text-content-muted">{t('common:time.created')}</p>
                  <p className="text-content-primary mt-0.5">{formatDate(cred.createdAt)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 bg-surface-secondary rounded-xl border border-border">
          <CloudIcon className="h-12 w-12 text-content-muted mx-auto mb-4" />
          <p className="text-content-secondary">{t('ovh:noCredentials')}</p>
          <button onClick={() => setShowModal(true)} className="mt-4 text-primary-400 hover:text-primary-300">{t('ovh:addCredential')}</button>
        </div>
      )}

      {showModal && (
        <OvhCredentialForm
          onSubmit={handleCreate}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
