// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive, actionable panel — Recreate from the canvas, reusing the B4 action
 * end to end: the instance page's confirmation text, POST /traefik/instances/:id/recreate,
 * the same progress modal. On close the version query is invalidated so the node's
 * "Recreate required" badge (useStaticDrift, same cache key) clears, plus the instance list.
 */
import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import type { AxiosError } from 'axios';
import { useConfirm } from '../../hooks/useConfirm';
import { traefikApi } from '../../services/api';
import UpdateProgressModal from '../../components/updateProgressModal';
import type { StatsSelection } from './nodeStats';

interface Job { instanceId: string; instanceName: string; jobId: string }

export function useCanvasRecreate() {
  const { t } = useTranslation(['containers']);
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [job, setJob] = useState<Job | null>(null);
  const [pending, setPending] = useState(false);

  const recreate = useCallback(async (sel: StatsSelection) => {
    const ok = await confirm({ title: t('containers:recreateTitle'), message: t('containers:recreateConfirm', { name: sel.title }), confirmLabel: t('containers:recreate'), variant: 'warning' });
    if (!ok) return;
    setPending(true);
    try {
      const res = await traefikApi.recreate(sel.instanceId);
      setJob({ instanceId: sel.instanceId, instanceName: sel.title, jobId: res.data.jobId });
    } catch (error) {
      toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || 'Failed to start recreate');
    } finally {
      setPending(false);
    }
  }, [confirm, t]);

  const onClose = useCallback(() => {
    if (job) {
      queryClient.invalidateQueries({ queryKey: ['traefik-instance-version', job.instanceId] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    }
    setJob(null);
  }, [job, queryClient]);

  const modal = job ? <UpdateProgressModal instanceId={job.instanceId} instanceName={job.instanceName} jobId={job.jobId} mode="recreate" onClose={onClose} /> : null;
  return { recreate, pending, modal };
}
