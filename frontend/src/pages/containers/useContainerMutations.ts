import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';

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
    mutationFn: (id: string) => traefikApi.deploy(id),
    onSuccess: () => { toast.success('Instance deployed'); invalidate(); },
    onError: onDeployError('Failed to deploy'),
  });
  const startMutation = useMutation({
    mutationFn: (id: string) => traefikApi.start(id),
    onSuccess: () => { toast.success('Instance started'); invalidate(); },
    onError: onDeployError('Failed to start'),
  });
  const stopMutation = useMutation({
    mutationFn: (id: string) => traefikApi.stop(id),
    onSuccess: () => { toast.success('Instance stopped'); invalidate(); },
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
