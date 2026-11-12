// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager container (cd-certs) seen from the UI: alive / inert / down, a recorded
 * failure to bring it in line with the API (CertEngineAlert, shared with the dashboard and the TLS page — its Recreate), what it manages and serves, the next expiry, what fails, the
 * jobs. Lot UI-1: the certificates themselves live in the « Certificates » view (linked, not duplicated
 * here) — « Renew » is on a certificate's detail. Lot UI-2a: the failing count opens the failing
 * certificates; the jobs are named and timed. The Master's TLS source switch and the acme.json import
 * are their own view (MasterTlsPanel). Settings socle: one SettingsSection, counters as StatTiles, tokens only.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LockClosedIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../../services/api';
import type { CertManagerStatus } from '../../../services/certManagerApi';
import SettingsSection from '../../../components/settings/SettingsSection';
import StatTiles from '../../../components/settings/StatTiles';
import CertJobsList from './CertJobsList';
import CertEngineAlert from '../../../components/certManager/CertEngineAlert';

function StatusBadge({ data }: { data: CertManagerStatus | undefined }) {
  const { t } = useTranslation('settings');
  if (!data) return null;
  const [cls, label] = !data.alive ? ['badge-danger', t('certManager.down')]
    : data.state?.active ? ['badge-success', t('certManager.active')] : ['badge-warning', t('certManager.inert')];
  return <span className={`text-xs px-2 py-1 rounded ${cls}`} data-testid="cert-manager-status">{label}</span>;
}

export default function CertManagerSection() {
  const { t } = useTranslation(['settings', 'common']);
  const { data } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, refetchInterval: 5000 });

  const h = data?.state?.summary;
  return (
    <SettingsSection title={t('settings:certManager.title')} help={t('settings:certManager.help')} actions={<StatusBadge data={data} />} testId="cert-manager-section">
      <CertEngineAlert withLink={false} />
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
