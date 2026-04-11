import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { domainApi, traefikApi } from '../../services/api';
import type { TraefikInstance } from '../../types/models';
import GeneralTab, { DOMAIN_FORM_INITIAL } from './GeneralTab';
import type { DomainFormData } from './GeneralTab';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';

function getReturnHint(returnTo: string | null): { label: string; to: string } | null {
  if (!returnTo) return null;
  if (returnTo.startsWith('/services/new')) return { label: 'service creation', to: returnTo };
  return { label: 'the previous page', to: returnTo };
}

export default function DomainNew() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [formData, setFormData] = useState<DomainFormData>({ ...DOMAIN_FORM_INITIAL });

  const isDirty = formData.name !== '' || formData.description !== '' || formData.traefikId !== '';
  const { confirmLeave } = useUnsavedChanges(isDirty);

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
      if (returnTo && newId) {
        sessionStorage.setItem('pendingDomainId', newId);
        navigate(returnTo);
      } else if (newId) {
        navigate(`/domains/${newId}`);
      } else {
        navigate('/domains');
      }
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to create domain'),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Domain name is required');
      return;
    }
    createMutation.mutate({
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    if (returnTo) navigate(returnTo);
    else navigate('/domains');
  };

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title="New domain"
          description="Configure a domain to route incoming traffic through a Traefik instance."
          icon={GlobeAltIcon}
          crumbs={[{ label: 'Domains', to: '/domains' }, { label: 'New' }]}
          returnHint={getReturnHint(returnTo)}
        />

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
    </div>
  );
}
