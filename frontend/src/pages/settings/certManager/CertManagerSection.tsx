// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager container (cd-certs) seen from the UI: alive / inert / down, a reported
 * drift (and its explicit recreate), what it manages and serves, the next expiry, what fails, the
 * jobs. Lot UI-1: the certificates themselves live in the « Certificates » view (linked, not duplicated
 * here) — « Renew » is on a certificate's detail. Lot UI-2a: the failing count opens the failing
 * certificates; the jobs are named and timed. Lot UI-2b: the Master's TLS source switch and the
 * acme.json import (admin-only).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CpuChipIcon, ExclamationTriangleIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../../services/api';
import type { CertManagerStatus } from '../../../services/certManagerApi';
import CertJobsList from './CertJobsList';
import MasterTlsPanel from './MasterTlsPanel';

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
  const { data } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, refetchInterval: 5000 });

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
          <span className="text-yellow-300 text-sm flex-1 min-w-0">{t('settings:certManager.drift')}</span>
          <button onClick={() => recreate.mutate()} disabled={recreate.isPending}
            className="px-3 py-1 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg">{t('settings:certManager.recreate')}</button>
        </div>
      )}
      {h && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-sm">
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.managed')}</div><div className="text-content-primary text-lg">{h.valid}/{h.managed}</div></div>
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.nextExpiry')}</div><div className="text-content-primary">{h.nextExpiry ? new Date(h.nextExpiry.notAfter).toLocaleDateString() : '—'}</div></div>
          <Link to="/certificates?state=FAILING" className="p-3 rounded-lg bg-surface-tertiary hover:bg-surface-tertiary/70" data-testid="cert-failing-link"><div className="text-content-muted">{t('settings:certManager.failing')}</div><div className={h.failing.length ? 'text-red-400 text-lg' : 'text-content-primary text-lg'}>{h.failing.length}</div></Link>
          <div className="p-3 rounded-lg bg-surface-tertiary"><div className="text-content-muted">{t('settings:certManager.heartbeat')}</div><div className="text-content-primary">{data?.state ? new Date(data.state.beatAt).toLocaleTimeString() : '—'}</div></div>
        </div>
      )}
      <Link to="/certificates" className="inline-flex items-center gap-1 mb-4 text-sm text-primary-400 hover:text-primary-300" data-testid="cert-inventory-link">
        <LockClosedIcon className="h-4 w-4" />{t('settings:certManager.viewInventory', { count: data?.certificates.length ?? 0 })}
      </Link>
      <CertJobsList jobs={data?.jobs ?? []} />
      <MasterTlsPanel />
    </div>
  );
}
