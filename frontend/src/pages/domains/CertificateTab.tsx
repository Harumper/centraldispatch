// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — the domain's Certificate tab CONSULTS only: its TLS is managed in the TLS home (TLS / SSL › this
 * domain: which certificate, where TLS ends, renew, re-check, ACME logs) — the button leads there. Kept here, read
 * only: the certificate configuration at a glance and the served certificate (live, re-checkable). The TLS transit
 * moved to the TLS home (its Transit tab): an old `…?tab=certificate#transit-tls` link is sent there.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { certificateApi } from '../../services/api';
import { tlsDomainPath, tlsTransitPath } from '../../lib/tlsLinks';
import LiveCertPanel, { type LiveCertInfo } from './LiveCertPanel';
import type { Domain } from '../../types';

export default function CertificateTab({ domain }: { domain: Domain }) {
  const { t } = useTranslation(['domains', 'certificates', 'common']);
  const le = domain.certificateType === 'LETSENCRYPT';
  const { hash } = useLocation();
  const navigate = useNavigate();
  // A bookmarked / old `#transit-tls` link: the transit lives in the TLS home now — the anchor follows it there
  useEffect(() => { if (hash === '#transit-tls') navigate(tlsTransitPath(domain.id), { replace: true }); }, [hash, domain.id, navigate]);
  const live = useQuery<LiveCertInfo>({
    queryKey: ['domain-live-cert', domain.id],
    queryFn: () => certificateApi.getLiveCertificate(domain.id).then((r: { data: LiveCertInfo }) => r.data),
    enabled: le, staleTime: 60_000, retry: false,
  });
  const active = domain.tlsTerminationActive ?? domain.tlsTermination ?? 'MASTER';
  const facts: Array<[string, string]> = [
    [t('domains:certificate.type'), le ? "Let's Encrypt" : t('common:none')],
    ...(le ? [
      [t('domains:certMode.label'), t(`domains:certMode.${domain.certMode ?? 'DNS_WILDCARD'}.name`)] as [string, string],
      [t('domains:issuance.label'), domain.acmeCredentialId ? `${t('domains:issuance.direct.name')}${domain.acmeCredential?.name ? ` (${domain.acmeCredential.name})` : ''}` : t('domains:issuance.hub.name')] as [string, string],
      [t('domains:termination.title'), t(`certificates:house.termination.${active}`)] as [string, string],
    ] : []),
  ];

  return (
    <div className="space-y-8" data-testid="certificate-tab">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-content-secondary flex-1 min-w-[16rem]">{t('domains:certificate.managedInTls')}</p>
          <Link to={tlsDomainPath(domain.id)} data-testid="manage-in-tls"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-700 hover:bg-primary-800 text-white rounded-lg text-sm transition-colors">
            {t('domains:certificate.manageInTls')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
          </Link>
        </div>
        <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="certificate-facts">
          {facts.map(([k, v]) => (
            <div key={k} className="bg-surface-tertiary/50 rounded-lg p-3">
              <dt className="text-xs text-content-muted">{k}</dt>
              <dd className="text-sm text-content-primary">{v}</dd>
            </div>
          ))}
        </dl>
        {le
          ? <LiveCertPanel data={live.data} isLoading={live.isLoading} onRefresh={() => live.refetch()} />
          : <p className="text-sm text-content-secondary">{t('domains:certificate.noTls')}</p>}
      </section>

      <Link to={tlsTransitPath(domain.id)} data-testid="transit-in-tls" className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover">
        {t('domains:certificate.transitInTls')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
      </Link>
    </div>
  );
}
