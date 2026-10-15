// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import type { AxiosError } from 'axios';
import { getApiErrorMessage } from '../../lib/apiError';
import { instanceConflictMessage } from '../../lib/instanceConflict';

interface DeployValidation {
  conflicts?: Array<{ host: string; path: string; routes: Array<{ name: string }> }>;
  issues?: Array<{ severity: string; message: string }>;
}
type ApiError = AxiosError<{ error?: string; code?: string; validation?: DeployValidation }>;

/**
 * Long-running container actions (deploy/start/stop) talk to dockerode
 * and may block 5-30 s. Without a leading loading toast users assume the
 * click did nothing. Helper installs a loading toast on mutate, swaps it
 * to success/error on resolve. (WAF mutations live in useWafActions.)
 */
function loadingToast(message: string) {
  return { id: toast.loading(message) };
}
function resolveToast(handle: { id: string }, kind: 'success' | 'error', message: string) {
  toast[kind](message, { id: handle.id });
}

export default function useContainerMutations(onCloseModal: () => void) {
  const { t } = useTranslation(['containers']);
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
  const onErr = (msg: string) => (error: ApiError) => toast.error(getApiErrorMessage(error, msg));

  const onDeployError = (msg: string) => (error: ApiError) => {
    const data = error.response?.data;
    if (data?.code === 'VALIDATION_FAILED' && data?.validation) {
      const { conflicts, issues } = data.validation;
      const lines: string[] = [data.error || msg];
      if (conflicts?.length) {
        for (const c of conflicts) {
          const names = c.routes.map((r: { name: string }) => r.name).join(', ');
          lines.push(t('containers:toasts.conflictLine', { host: `${c.host}${c.path !== '/' ? c.path : ''}`, routes: names }));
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
    onSuccess: () => { toast.success(t('containers:toasts.created')); invalidate(); onCloseModal(); },
    onError: onErr(t('containers:toasts.createFailed')),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => traefikApi.updateInstance(id, data),
    onSuccess: () => { toast.success(t('containers:toasts.updated')); invalidate(); onCloseModal(); },
    onError: (error: ApiError) => {
      const conflict = instanceConflictMessage(error, t); // Track 1 lots 2 / 2-bis: named domains, longer toast
      if (conflict) toast.error(conflict, { duration: 10_000 }); else onErr(t('containers:toasts.updateFailed'))(error);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deleteInstance(id),
    onSuccess: () => { toast.success(t('containers:toasts.deleted')); invalidate(); },
    onError: onErr(t('containers:toasts.deleteFailed')),
  });
  const deployMutation = useMutation({
    mutationFn: async (id: string) => {
      const handle = loadingToast(t('containers:toasts.deploying'));
      try { const r = await traefikApi.deploy(id); resolveToast(handle, 'success', t('containers:toasts.deployed')); return r; }
      catch (e) { resolveToast(handle, 'error', t('containers:toasts.deployFailed')); throw e; }
    },
    onSuccess: () => invalidate(),
    onError: onDeployError(t('containers:toasts.deployFailed')),
  });
  const startMutation = useMutation({
    mutationFn: async (id: string) => {
      const handle = loadingToast(t('containers:toasts.starting'));
      try { const r = await traefikApi.start(id); resolveToast(handle, 'success', t('containers:toasts.started')); return r; }
      catch (e) { resolveToast(handle, 'error', t('containers:toasts.startFailed')); throw e; }
    },
    onSuccess: () => invalidate(),
    onError: onDeployError(t('containers:toasts.startFailed')),
  });
  const stopMutation = useMutation({
    mutationFn: async (id: string) => {
      const handle = loadingToast(t('containers:toasts.stopping'));
      try { const r = await traefikApi.stop(id); resolveToast(handle, 'success', t('containers:toasts.stopped')); return r; }
      catch (e) { resolveToast(handle, 'error', t('containers:toasts.stopFailed')); throw e; }
    },
    onSuccess: () => invalidate(),
    onError: onErr(t('containers:toasts.stopFailed')),
  });
  const generateConfigMutation = useMutation({
    mutationFn: (id: string) => traefikApi.generateConfig(id),
    onSuccess: () => toast.success(t('containers:toasts.configGenerated')),
    onError: onErr(t('containers:toasts.configGenerateFailed')),
  });
  return {
    createMutation, updateMutation, deleteMutation,
    deployMutation, startMutation, stopMutation,
    generateConfigMutation,
  };
}
