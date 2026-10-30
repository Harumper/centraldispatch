// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — one certificate: where its key lives, where its TLS ends (wish and now), its state and
 * failure, its fingerprint (stored) and — on demand only, a live handshake — its serial number and
 * issuing CA; its issuance history and what the rate limits still allow. Read only but « Renew »
 * (the existing job); cran / custody are administrator decisions (lot C3), changed on the domain;
 * revocation is not supported by the socle — said, not faked.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LockClosedIcon, NoSymbolIcon } from '@heroicons/react/24/outline';
import DetailLayout from '../../components/DetailLayout';
import { certManagerApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import LiveCertPanel from '../domains/LiveCertPanel';
import { ExpiryBadge, CertStateCell, CranBadge, KeyLocation } from './certBadges';
import { useCertRedundancy } from './useCertRedundancy';
import { ownerLabel } from './ownerLabel';
import { FailurePanel, HistoryTable, RateLimits } from './CertificateDetailSections';
import RenewButton from './RenewButton';
import { tlsTerminationPath, tlsAcmeLogsPath } from '../../lib/tlsLinks';

const card = 'bg-surface-secondary rounded-xl p-4 sm:p-6 border border-border space-y-3 min-w-0';
const h2 = 'text-lg font-semibold text-content-primary';

export default function CertificateDetail() {
  const { id = '' } = useParams();
  const { t } = useTranslation(['certificates', 'common']);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const { data: cert, isLoading } = useQuery({ queryKey: ['cert-detail', id], queryFn: () => certManagerApi.certificate(id), refetchInterval: 15_000 });
  const redundancy = useCertRedundancy();
  const { data: status } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus });
  const live = useQuery({ queryKey: ['cert-live', id], queryFn: () => certManagerApi.live(id), enabled: false }); // on demand: a live handshake

  const navigate = useNavigate();
  // The shared detail shell (gutter from the sidebar, bounded width, wrap-safe header) — like every detail page.
  const back = { label: t('house.view.certificates'), onClick: () => navigate('/certificates?view=certificates') }; // maison TLS: back to the inventory view
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!cert) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('detail.notFound') }} />;
  return (
    <DetailLayout back={back} title={cert.names.join(', ')} maxWidth="5xl" card={false}
      icon={<div className="p-3 rounded-xl bg-surface-tertiary border border-border"><LockClosedIcon className="h-7 w-7 text-link" /></div>}
      badges={<><CertStateCell cert={cert} redundant={redundancy.byId.get(cert.id)} /><KeyLocation cert={cert} /><CranBadge cert={cert} /><ExpiryBadge cert={cert} /></>}>
    <div className="space-y-6 min-w-0">
      <FailurePanel cert={cert} />
      <section className={card}>
        <h2 className={h2}>{t('detail.identity')}</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-x-6 gap-y-1 sm:gap-y-2 text-sm">
          <dt className="text-content-muted">{t('col.owner')}</dt><dd className="text-content-primary">{ownerLabel(cert, t)}</dd>
          <dt className="text-content-muted">{t('col.mode')}</dt><dd className="text-content-primary">{cert.challenge === 'DNS01' ? 'DNS-01' : 'HTTP-01'}</dd>
          <dt className="text-content-muted">{t('detail.directory')}</dt><dd className="text-content-primary [overflow-wrap:anywhere] mb-2 sm:mb-0">{cert.directory}</dd>
          <dt className="text-content-muted">{t('detail.fingerprint')}</dt><dd className="text-content-primary font-mono text-xs break-all" data-testid="cert-fingerprint">{cert.fingerprint}</dd>
          <dt className="text-content-muted">{t('detail.validity')}</dt><dd className="text-content-primary">{new Date(cert.notBefore).toLocaleDateString()} → {new Date(cert.notAfter).toLocaleDateString()}</dd>
        </dl>
      </section>
      <section className={card}>
        <h2 className={h2}>{t('detail.termination')}</h2>
        <p className="text-sm text-content-secondary">{cert.cran.domain ? t('detail.terminationOf', { domain: cert.cran.domain.name }) : cert.cran.kind === 'BACKEND' ? t('detail.terminationBackend') : t('detail.terminationNone')}</p>
        {cert.cran.domain && (isAdmin
          ? <Link to={tlsTerminationPath(cert.cran.domain.id)} className="text-sm text-link hover:text-link-hover" data-testid="cran-edit-link">{t('detail.changeOnDomain')}</Link>
          : <p className="text-xs text-content-muted" data-testid="cran-admin-only">{t('detail.adminOnly')}</p>)}
      </section>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={h2}>{t('detail.served')}</h2>
          <button type="button" onClick={() => live.refetch()} className="px-3 py-1 text-sm bg-surface-tertiary hover:bg-surface-tertiary/70 text-content-primary rounded-lg" data-testid="cert-probe">{t('detail.probe', { host: cert.probeHost })}</button>
        </div>
        {(live.data || live.isFetching) ? <LiveCertPanel data={live.data} isLoading={live.isFetching} onRefresh={() => live.refetch()} /> : <p className="text-xs text-content-muted">{t('detail.probeHint')}</p>}
        {cert.cran.domain && <Link to={tlsAcmeLogsPath(cert.cran.domain.id)} className="text-xs text-link hover:text-link-hover" data-testid="cert-acme-logs-link">{t('detail.acmeLogs')}</Link>}
      </section>
      <section className={card}><h2 className={h2}>{t('detail.history')}</h2><HistoryTable cert={cert} /></section>
      <section className={card}><h2 className={h2}>{t('detail.rateLimit')}</h2><RateLimits cert={cert} /></section>
      <div className="flex flex-wrap gap-3">
        <RenewButton cert={cert} status={status} />
        <button type="button" disabled title={t('detail.revokeUnsupported')} className="inline-flex items-center gap-1 px-4 py-2 bg-surface-tertiary text-content-muted rounded-lg cursor-not-allowed" data-testid="cert-revoke">
          <NoSymbolIcon className="h-4 w-4" />{t('detail.revoke')}
        </button>
        <p className="w-full text-xs text-content-muted">{t('detail.revokeUnsupported')}</p>
      </div>
    </div>
    </DetailLayout>
  );
}
