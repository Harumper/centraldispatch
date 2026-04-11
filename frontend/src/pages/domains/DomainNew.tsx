import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeftIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { domainApi, traefikApi } from '../../services/api';
import type { TraefikInstance } from '../../types/models';
import GeneralTab, { DOMAIN_FORM_INITIAL } from './GeneralTab';
import type { DomainFormData } from './GeneralTab';

export default function DomainNew() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [formData, setFormData] = useState<DomainFormData>({ ...DOMAIN_FORM_INITIAL });

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data),
  });

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => domainApi.createDomain(data),
    onSuccess: (r) => {
      toast.success('Domain created');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      const newId = r.data?.id as string | undefined;
      if (returnTo) navigate(returnTo);
      else if (newId) navigate(`/domains/${newId}`);
      else navigate('/domains');
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to create domain'),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    });
  };

  const handleCancel = () => {
    if (returnTo) navigate(returnTo);
    else navigate('/domains');
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={handleCancel}
        className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6">
        <ArrowLeftIcon className="h-4 w-4" />
        Back
      </button>

      <div className="flex items-center gap-4 mb-8">
        <div className="p-4 rounded-xl bg-cyan-500/20">
          <GlobeAltIcon className="h-8 w-8 text-cyan-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-content-primary">New domain</h1>
          <p className="text-content-secondary mt-1">
            Configure a domain to route incoming traffic through a Traefik instance.
          </p>
        </div>
      </div>

      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        <GeneralTab
          formData={formData}
          setFormData={setFormData}
          editingDomain={null}
          instances={instances}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      </div>
    </div>
  );
}
