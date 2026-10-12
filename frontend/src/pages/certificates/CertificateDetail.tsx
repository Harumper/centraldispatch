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
import { Link, useParams } from 'react-router-dom';
import { ArrowPathIcon, NoSymbolIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import LiveCertPanel from '../domains/LiveCertPanel';
import { ExpiryBadge, StateBadge, CranBadge, KeyLocation } from './certBadges';
import { ownerLabel } from './ownerLabel';
import { FailurePanel, HistoryTable, RateLimits } from './CertificateDetailSections';
import { useRenewJob } from './useRenewJob';

const card = 'bg-surface-secondary rounded-xl p-6 border border-border space-y-3';
const h2 = 'text-lg font-semibold text-content-primary';

export default function CertificateDetail() {
  const { id = '' } = useParams();
  const { t } = useTranslation(['certificates', 'common']);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const canWrite = useAuthStore((s) => s.hasPermission('settings:write')); // the RENEW job's permission
  const { data: cert, isLoading } = useQuery({ queryKey: ['cert-detail', id], queryFn: () => certManagerApi.certificate(id), refetchInterval: 15_000 });
  const { data: status } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus });
  const live = useQuery({ queryKey: ['cert-live', id], queryFn: () => certManagerApi.live(id), enabled: false }); // on demand: a live handshake
  const renew = useRenewJob(id);

  if (isLoading) return <p className="text-content-muted">{t('common:loading')}</p>;
  if (!cert) return <p className="text-red-400">{t('detail.notFound')}</p>;
  const canRenew = canWrite && !!status?.alive && !!status.state?.active && cert.custody === 'CENTRAL';
  return (
    <div className="space-y-6">
      <Link to="/certificates" className="text-sm text-primary-400 hover:text-primary-300">← {t('title')}</Link>
      <h1 className="text-2xl font-bold text-content-primary break-all">{cert.names.join(', ')}</h1>
      <div className="flex flex-wrap items-center gap-2"><StateBadge state={cert.state} /><KeyLocation cert={cert} /><CranBadge cert={cert} /><ExpiryBadge cert={cert} /></div>
      <FailurePanel cert={cert} />
      <section className={card}>
        <h2 className={h2}>{t('detail.identity')}</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <dt className="text-content-muted">{t('col.owner')}</dt><dd className="text-content-primary">{ownerLabel(cert, t)}</dd>
          <dt className="text-content-muted">{t('col.mode')}</dt><dd className="text-content-primary">{cert.challenge === 'DNS01' ? 'DNS-01' : 'HTTP-01'}</dd>
          <dt className="text-content-muted">{t('detail.directory')}</dt><dd className="text-content-primary break-all">{cert.directory}</dd>
          <dt className="text-content-muted">{t('detail.fingerprint')}</dt><dd className="text-content-primary font-mono text-xs break-all" data-testid="cert-fingerprint">{cert.fingerprint}</dd>
          <dt className="text-content-muted">{t('detail.validity')}</dt><dd className="text-content-primary">{new Date(cert.notBefore).toLocaleDateString()} → {new Date(cert.notAfter).toLocaleDateString()}</dd>
        </dl>
      </section>
      <section className={card}>
        <h2 className={h2}>{t('detail.termination')}</h2>
        <p className="text-sm text-content-secondary">{cert.cran.domain ? t('detail.terminationOf', { domain: cert.cran.domain.name }) : cert.cran.kind === 'BACKEND' ? t('detail.terminationBackend') : t('detail.terminationNone')}</p>
        {cert.cran.domain && (isAdmin
          ? <Link to={`/domains/${cert.cran.domain.id}?tab=certificate`} className="text-sm text-primary-400 hover:text-primary-300" data-testid="cran-edit-link">{t('detail.changeOnDomain')}</Link>
          : <p className="text-xs text-content-muted" data-testid="cran-admin-only">{t('detail.adminOnly')}</p>)}
      </section>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={h2}>{t('detail.served')}</h2>
          <button type="button" onClick={() => live.refetch()} className="px-3 py-1 text-sm bg-surface-tertiary hover:bg-surface-tertiary/70 text-content-primary rounded-lg" data-testid="cert-probe">{t('detail.probe', { host: cert.probeHost })}</button>
        </div>
        {(live.data || live.isFetching) ? <LiveCertPanel data={live.data} isLoading={live.isFetching} onRefresh={() => live.refetch()} /> : <p className="text-xs text-content-muted">{t('detail.probeHint')}</p>}
        {cert.cran.domain && <Link to={`/domains/${cert.cran.domain.id}?tab=certificate`} className="text-xs text-primary-400 hover:text-primary-300">{t('detail.acmeLogs')}</Link>}
      </section>
      <section className={card}><h2 className={h2}>{t('detail.history')}</h2><HistoryTable cert={cert} /></section>
      <section className={card}><h2 className={h2}>{t('detail.rateLimit')}</h2><RateLimits cert={cert} /></section>
      <div className="flex flex-wrap gap-3">
        {canRenew && <button type="button" onClick={renew.renew} disabled={renew.pending} data-testid="cert-renew" className="inline-flex items-center gap-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg"><ArrowPathIcon className={`h-4 w-4 ${renew.pending ? 'animate-spin' : ''}`} />{t('settings:certManager.renew')}</button>}
        <button type="button" disabled title={t('detail.revokeUnsupported')} className="inline-flex items-center gap-1 px-4 py-2 bg-surface-tertiary text-content-muted rounded-lg cursor-not-allowed" data-testid="cert-revoke">
          <NoSymbolIcon className="h-4 w-4" />{t('detail.revoke')}
        </button>
        <p className="w-full text-xs text-content-muted">{t('detail.revokeUnsupported')}</p>
      </div>
    </div>
  );
}
