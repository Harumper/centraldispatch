// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — one lifecycle action of the UI: the request (refused at once with the server's reason,
 * kept on screen), then its job followed until the cert-manager has run it (requested → running →
 * done / failed), its outcome toasted and the certificate views refreshed. No action « into the void ».
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { certManagerApi } from '../../services/api';
import type { CertJob } from '../../services/certManagerApi';
import { getApiErrorMessage } from '../../lib/apiError';

const finished = (j: CertJob | undefined) => j?.status === 'DONE' || j?.status === 'FAILED';

export function useCertJob() {
  const { t } = useTranslation('certificates');
  const queryClient = useQueryClient();
  const [jobId, setJobId] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const { data: job } = useQuery({
    queryKey: ['cert-job', jobId], queryFn: () => certManagerApi.getJob(jobId!), enabled: !!jobId,
    refetchInterval: (q) => (finished(q.state.data) ? false : 2000),
  });
  useEffect(() => {
    if (!job || !finished(job)) return;
    if (job.status === 'DONE') toast.success(t(`jobs.done.${job.kind}`));
    else toast.error(t('jobs.failed', { kind: t(`jobs.kind.${job.kind}`), error: job.error ?? '' }));
    for (const key of ['cert-inventory', 'cert-detail', 'cert-manager', 'cert-master']) queryClient.invalidateQueries({ queryKey: [key] });
  }, [job?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const request = useMutation({
    mutationFn: (fn: () => Promise<CertJob>) => fn(),
    onMutate: () => setRefusal(null),
    onSuccess: (j) => { setJobId(j.id); toast.success(t('jobs.queued', { kind: t(`jobs.kind.${j.kind}`) })); queryClient.invalidateQueries({ queryKey: ['cert-manager'] }); queryClient.invalidateQueries({ queryKey: ['cert-master'] }); },
    onError: (e) => { const m = getApiErrorMessage(e, t('jobs.queueFailed')); setRefusal(m); toast.error(m); },
  });
  const current = jobId ? job : undefined;
  return {
    start: (fn: () => Promise<CertJob>) => request.mutate(fn),
    job: current,
    refusal,
    busy: request.isPending || (!!jobId && !finished(current)),
  };
}
