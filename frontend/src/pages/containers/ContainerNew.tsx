import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeftIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';
import type { TraefikInstance } from '../../types/models';
import InstanceFormFields from './InstanceFormFields';
import { INITIAL_FORM_DATA, type InstanceFormData } from './instanceFormTypes';

export default function ContainerNew() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [formData, setFormData] = useState<InstanceFormData>({ ...INITIAL_FORM_DATA });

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
    if (returnTo) navigate(returnTo);
    else navigate('/containers');
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={handleCancel}
        className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6">
        <ArrowLeftIcon className="h-4 w-4" />
        Back
      </button>

      <div className="flex items-center gap-4 mb-8">
        <div className="p-4 rounded-xl bg-green-500/20">
          <ServerStackIcon className="h-8 w-8 text-green-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-content-primary">New Traefik instance</h1>
          <p className="text-content-secondary mt-1">
            Create a new Master or Dispatcher instance.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit}
        className="bg-surface-secondary rounded-xl border border-border p-8">
        <InstanceFormFields
          formData={formData}
          setFormData={setFormData}
          masterInstances={masterInstances}
        />

        <div className="flex justify-end gap-3 pt-6 mt-6 border-t border-border">
          <button type="button" onClick={handleCancel}
            className="px-4 py-2 text-content-secondary hover:text-content-primary">
            Cancel
          </button>
          <button type="submit" disabled={createMutation.isPending || !formData.name.trim()}
            className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
            {createMutation.isPending ? 'Creating...' : 'Create instance'}
          </button>
        </div>
      </form>
    </div>
  );
}
