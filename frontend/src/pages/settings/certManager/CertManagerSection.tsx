// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager container (cd-certs) seen from the UI: alive / inert / down, a reported
 * drift (and its explicit recreate), what it manages and serves, the next expiry, what fails, the
 * jobs. « Renew » writes a job; the cert-manager runs it and its status comes back here.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CpuChipIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../../services/api';
import type { CertManagerStatus } from '../../../services/certManagerApi';
import CertManagerTable from './CertManagerTable';
import CertJobsList from './CertJobsList';

function StatusBadge({ data }: { data: CertManagerStatus | undefined }) {
  const { t } = useTranslation('settings');
  if (!data) return null;
  const [cls, label] = !data.alive ? ['bg-red-500/20 text-red-300', t('certManager.down')]
    : data.state?.active ? ['bg-green-500/20 text-green-300', t('certManager.active')] : ['bg-yellow-500/20 text-yellow-300', t('certManager.inert')];
  return <span className={`text-xs px-2 py-1 rounded ${cls}`} data-testid="cert-manager-status">{label}</span>;
}

export default function CertManagerSection() {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Record<string, string>>({}); // certificate id → job id
  const { data } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, refetchInterval: 5000 });

  useEffect(() => {
    if (!data) return;
    const left = { ...pending };
    for (const [certId, jobId] of Object.entries(pending)) {
      const job = data.jobs.find((j) => j.id === jobId);
      if (job?.status === 'DONE') { toast.success(t('settings:certManager.renewDone')); delete left[certId]; }
      if (job?.status === 'FAILED') { toast.error(t('settings:certManager.renewFailed', { error: job.error ?? '' })); delete left[certId]; }
    }
    if (Object.keys(left).length !== Object.keys(pending).length) setPending(left);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const renew = useMutation({
    mutationFn: certManagerApi.renew,
    onSuccess: (job, certId) => { setPending((p) => ({ ...p, [certId]: job.id })); toast.success(t('settings:certManager.renewQueued')); queryClient.invalidateQueries({ queryKey: ['cert-manager'] }); },
    onError: () => toast.error(t('settings:certManager.queueFailed')),
  });
  const recreate = useMutation({
    mutationFn: certManagerApi.recreate,
    onSuccess: () => { toast.success(t('settings:certManager.recreated')); queryClient.invalidateQueries({ queryKey: ['cert-manager'] }); },
    onError: () => toast.error(t('settings:certManager.recreateFailed')),
  });

  const h = data?.state?.summary;
  return (
    <div>
      <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center gap-2">
        <CpuChipIcon className="h-5 w-5 text-cyan-400" />{t('settings:certManager.title')} <StatusBadge data={data} />
      </h2>
      <p className="text-sm text-content-muted mb-4">{t('settings:certManager.help')}</p>
      {data?.state?.driftReason && (
        <div className="mb-4 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 flex flex-wrap items-center gap-3">
          <ExclamationTriangleIcon className="h-5 w-5 text-yellow-400" />
          <span className="text-yellow-300 text-sm flex-1">{t('settings:certManager.drift')}</span>
          <button onClick={() => recreate.mutate()} disabled={recreate.isPending}
            className="px-3 py-1 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg">{t('settings:certManager.recreate')}</button>
        </div>
      )}
      {h && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-sm">
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.managed')}</div><div className="text-content-primary text-lg">{h.valid}/{h.managed}</div></div>
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.nextExpiry')}</div><div className="text-content-primary">{h.nextExpiry ? new Date(h.nextExpiry.notAfter).toLocaleDateString() : '—'}</div></div>
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.failing')}</div><div className={h.failing.length ? 'text-red-400 text-lg' : 'text-content-primary text-lg'}>{h.failing.length}</div></div>
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.heartbeat')}</div><div className="text-content-primary">{data?.state ? new Date(data.state.beatAt).toLocaleTimeString() : '—'}</div></div>
        </div>
      )}
      <CertManagerTable certificates={data?.certificates ?? []} canRenew={!!data?.alive && !!data.state?.active} pending={new Set(Object.keys(pending))} onRenew={(id) => renew.mutate(id)} />
      <CertJobsList jobs={data?.jobs ?? []} />
    </div>
  );
}
