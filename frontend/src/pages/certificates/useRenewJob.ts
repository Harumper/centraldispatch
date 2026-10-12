// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-1 — « Renew » on a certificate's detail: writes the RENEW job, follows it, says how it ended. */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { certManagerApi } from '../../services/api';

export function useRenewJob(certificateId: string) {
  const { t } = useTranslation('settings');
  const queryClient = useQueryClient();
  const [jobId, setJobId] = useState<string | null>(null);
  const { data: job } = useQuery({ queryKey: ['cert-job', jobId], queryFn: () => certManagerApi.getJob(jobId!), enabled: !!jobId, refetchInterval: 3000 });
  useEffect(() => {
    if (job?.status !== 'DONE' && job?.status !== 'FAILED') return;
    if (job.status === 'DONE') toast.success(t('certManager.renewDone'));
    else toast.error(t('certManager.renewFailed', { error: job.error ?? '' }));
    setJobId(null);
    queryClient.invalidateQueries({ queryKey: ['cert-detail', certificateId] });
  }, [job]); // eslint-disable-line react-hooks/exhaustive-deps
  const renew = useMutation({
    mutationFn: () => certManagerApi.renew(certificateId),
    onSuccess: (j) => { setJobId(j.id); toast.success(t('certManager.renewQueued')); queryClient.invalidateQueries({ queryKey: ['cert-detail', certificateId] }); },
    onError: () => toast.error(t('certManager.queueFailed')),
  });
  return { renew: () => renew.mutate(), pending: renew.isPending || !!jobId };
}
