// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { AxiosError, AxiosResponse } from 'axios';
import { containerUpdatesApi } from '../../services/api';
import type { AutoUpdateJob, AutoUpdateTarget } from '../../types/models';

const POLL_MS = 2000;
const MAX_POLLS = 600; // ~20 min

/**
 * Start a bulk update run (POST run-auto-updates) and poll the background job
 * until it ends. One hook per target; both share the same backend job (which
 * accepts a single run at a time) and the same polling, so "Run" (opt-in) and
 * "Update all" (all-available) behave identically once started.
 */
export function useAutoUpdatesRun(target: AutoUpdateTarget) {
  const queryClient = useQueryClient();
  const [job, setJob] = useState<AutoUpdateJob | null>(null);
  const label = target === 'all-available' ? 'Update all' : 'Auto-updates';

  const mutation = useMutation({
    mutationFn: async (): Promise<AutoUpdateJob | null> => {
      setJob(null);
      const { data } = await containerUpdatesApi.runAutoUpdates(target);
      if (data.alreadyRunning) toast(`A run is already in progress — following it`);
      let current: AutoUpdateJob | null = null;
      for (let i = 0; i < MAX_POLLS; i++) {
        const r: AxiosResponse<AutoUpdateJob> = await containerUpdatesApi.getAutoUpdatesJob(data.jobId);
        current = r.data;
        setJob(current);
        if (current.status !== 'running') break;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
      return current;
    },
    onSuccess: (done: AutoUpdateJob | null) => {
      if (done?.status === 'error') toast.error(`${label} run failed: ${done.error}`);
      else toast.success(`${label} done: ${done?.updated ?? 0}/${done?.total ?? 0} instance(s) updated`);
      queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || `Failed to run ${label.toLowerCase()}`),
  });

  const progressLabel = mutation.isPending && job?.status === 'running' && job.total > 0
    ? `${job.processed}/${job.total}${job.current ? ` · ${job.current}` : ''}`
    : null;

  return { mutate: mutation.mutate, isPending: mutation.isPending, progressLabel };
}

export type AutoUpdatesRun = ReturnType<typeof useAutoUpdatesRun>;
