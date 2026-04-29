import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';

/**
 * Long-running container actions (deploy/start/stop/WAF) talk to dockerode
 * and may block 5-30 s. Without a leading loading toast users assume the
 * click did nothing. Helper installs a loading toast on mutate, swaps it
 * to success/error on resolve.
 */
function loadingToast(message: string) {
  return { id: toast.loading(message) };
}
function resolveToast(handle: { id: string }, kind: 'success' | 'error', message: string) {
  toast[kind](message, { id: handle.id });
}

export default function useContainerMutations(onCloseModal: () => void) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
  const onErr = (msg: string) => (error: any) => toast.error(error.response?.data?.error || msg);

  const onDeployError = (msg: string) => (error: any) => {
    const data = error.response?.data;
    if (data?.code === 'VALIDATION_FAILED' && data?.validation) {
      const { conflicts, issues } = data.validation;
      const lines: string[] = [data.error || msg];
      if (conflicts?.length) {
        for (const c of conflicts) {
          const names = c.routes.map((r: { name: string }) => r.name).join(', ');
          lines.push(`Conflit: ${c.host}${c.path !== '/' ? c.path : ''} → ${names}`);
        }
      }
      if (issues?.length) {
        for (const i of issues) lines.push(`${i.severity}: ${i.message}`);
      }
      toast.error(lines.join('\n'), { duration: 10000, style: { whiteSpace: 'pre-line' } });
    } else {
      toast.error(data?.error || msg);
    }
  };

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => traefikApi.createInstance(data),
    onSuccess: () => { toast.success('Instance created'); invalidate(); onCloseModal(); },
    onError: onErr('Failed to create'),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => traefikApi.updateInstance(id, data),
    onSuccess: () => { toast.success('Instance updated'); invalidate(); onCloseModal(); },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deleteInstance(id),
    onSuccess: () => { toast.success('Instance deleted'); invalidate(); },
    onError: onErr('Failed to delete'),
  });
  const deployMutation = useMutation({
    mutationFn: async (id: string) => {
      const handle = loadingToast('Deploying instance…');
      try { const r = await traefikApi.deploy(id); resolveToast(handle, 'success', 'Instance deployed'); return r; }
      catch (e) { resolveToast(handle, 'error', 'Failed to deploy'); throw e; }
    },
    onSuccess: () => invalidate(),
    onError: onDeployError('Failed to deploy'),
  });
  const startMutation = useMutation({
    mutationFn: async (id: string) => {
      const handle = loadingToast('Starting instance…');
      try { const r = await traefikApi.start(id); resolveToast(handle, 'success', 'Instance started'); return r; }
      catch (e) { resolveToast(handle, 'error', 'Failed to start'); throw e; }
    },
    onSuccess: () => invalidate(),
    onError: onDeployError('Failed to start'),
  });
  const stopMutation = useMutation({
    mutationFn: async (id: string) => {
      const handle = loadingToast('Stopping instance…');
      try { const r = await traefikApi.stop(id); resolveToast(handle, 'success', 'Instance stopped'); return r; }
      catch (e) { resolveToast(handle, 'error', 'Failed to stop'); throw e; }
    },
    onSuccess: () => invalidate(),
    onError: onErr('Failed to stop'),
  });
  const generateConfigMutation = useMutation({
    mutationFn: (id: string) => traefikApi.generateConfig(id),
    onSuccess: () => toast.success('Config generated'),
    onError: onErr('Failed to generate config'),
  });
  const deployWafMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deployWaf(id),
    onSuccess: () => { toast.success('WAF deployed'); invalidate(); },
    onError: onErr('Failed to deploy WAF'),
  });
  const undeployWafMutation = useMutation({
    mutationFn: (id: string) => traefikApi.undeployWaf(id),
    onSuccess: () => { toast.success('WAF removed'); invalidate(); },
    onError: onErr('Failed to remove WAF'),
  });

  return {
    createMutation, updateMutation, deleteMutation,
    deployMutation, startMutation, stopMutation,
    generateConfigMutation, deployWafMutation, undeployWafMutation,
  };
}
