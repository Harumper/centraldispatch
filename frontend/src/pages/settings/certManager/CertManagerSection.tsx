// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager container (cd-certs) seen from the UI: alive / inert / down, a reported
 * drift (and its explicit recreate), what it manages and serves, the next expiry, what fails, the
 * jobs. Lot UI-1: the certificates themselves live in the « Certificates » view (linked, not duplicated
 * here) — « Renew » is on a certificate's detail. Lot UI-2a: the failing count opens the failing
 * certificates; the jobs are named and timed. The Master's TLS source switch and the acme.json import
 * are their own view (MasterTlsPanel). Settings socle: one SettingsSection, counters as StatTiles, tokens only.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../../services/api';
import type { CertManagerStatus } from '../../../services/certManagerApi';
import { BTN_PRIMARY } from '../../../lib/ui';
import SettingsSection from '../../../components/settings/SettingsSection';
import StatTiles from '../../../components/settings/StatTiles';
import CertJobsList from './CertJobsList';

function StatusBadge({ data }: { data: CertManagerStatus | undefined }) {
  const { t } = useTranslation('settings');
  if (!data) return null;
  const [cls, label] = !data.alive ? ['badge-danger', t('certManager.down')]
    : data.state?.active ? ['badge-success', t('certManager.active')] : ['badge-warning', t('certManager.inert')];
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
    <SettingsSection title={t('settings:certManager.title')} help={t('settings:certManager.help')} actions={<StatusBadge data={data} />} testId="cert-manager-section">
      {data?.state?.driftReason && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
          <span className="flex-1 min-w-0">{t('settings:certManager.drift')}</span>
          <button type="button" onClick={() => recreate.mutate()} disabled={recreate.isPending} className={`${BTN_PRIMARY} text-sm`}>{t('settings:certManager.recreate')}</button>
        </div>
      )}
      {h && (
        <StatTiles items={[
          { key: 'managed', label: t('settings:certManager.managed'), value: `${h.valid}/${h.managed}` },
          { key: 'next-expiry', label: t('settings:certManager.nextExpiry'), value: h.nextExpiry ? new Date(h.nextExpiry.notAfter).toLocaleDateString() : '—' },
          { key: 'failing', label: t('settings:certManager.failing'), value: h.failing.length, tone: h.failing.length ? 'danger' : 'neutral', to: '/certificates?state=FAILING' },
          { key: 'heartbeat', label: t('settings:certManager.heartbeat'), value: data?.state ? new Date(data.state.beatAt).toLocaleTimeString() : '—' },
        ]} />
      )}
      <Link to="/certificates" className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover" data-testid="cert-inventory-link">
        <LockClosedIcon className="h-4 w-4" />{t('settings:certManager.viewInventory', { count: data?.certificates.length ?? 0 })}
      </Link>
      <CertJobsList jobs={data?.jobs ?? []} />
    </SettingsSection>
  );
}
