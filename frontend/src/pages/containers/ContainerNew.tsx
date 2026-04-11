import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';
import type { TraefikInstance } from '../../types/models';
import InstanceFormFields from './InstanceFormFields';
import { INITIAL_FORM_DATA, type InstanceFormData } from './instanceFormTypes';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';

function getReturnHint(returnTo: string | null): { label: string; to: string } | null {
  if (!returnTo) return null;
  return { label: 'the previous page', to: returnTo };
}

export default function ContainerNew() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [formData, setFormData] = useState<InstanceFormData>({ ...INITIAL_FORM_DATA });
  const [error, setError] = useState<string | null>(null);

  const isDirty = formData.name !== '' || formData.description !== '';
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data),
  });

  const masterInstances = instances?.filter((i) => i.role === 'MASTER') || [];

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => traefikApi.createInstance(data),
    onSuccess: (r) => {
      toast.success('Instance created');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      const newId = r.data?.id as string | undefined;
      if (returnTo) navigate(returnTo);
      else if (newId) navigate(`/containers/${newId}`);
      else navigate('/containers');
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to create instance'),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setError('Instance name is required');
      return;
    }
    setError(null);
    createMutation.mutate({
      ...formData,
      httpPort: parseInt(String(formData.httpPort)),
      httpsPort: parseInt(String(formData.httpsPort)),
      dashboardPort: formData.dashboardPort ? parseInt(String(formData.dashboardPort)) : null,
      parentId: formData.parentId || null,
      dockerNetwork: formData.dockerNetwork || null,
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    if (returnTo) navigate(returnTo);
    else navigate('/containers');
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title="New Traefik instance"
          description="Create a Master (public entrypoint) or a Dispatcher (routes traffic behind a master)."
          icon={ServerStackIcon}
          crumbs={[{ label: 'Containers', to: '/containers' }, { label: 'New' }]}
          returnHint={getReturnHint(returnTo)}
        />

        <form onSubmit={handleSubmit} className="bg-surface-secondary rounded-xl border border-border p-8">
          <InstanceFormFields
            formData={formData}
            setFormData={setFormData}
            masterInstances={masterInstances}
          />

          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-sm text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-6 mt-6 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={busy}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {busy ? 'Creating...' : 'Create instance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
