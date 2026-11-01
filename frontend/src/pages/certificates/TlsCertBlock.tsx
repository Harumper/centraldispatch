// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C2 — a domain's certificates, ACTIONABLE through the existing routes: the served certificate re-checked
 * live (LiveCertPanel, GET /certificates/domain/:id/live — the domain tab's panel), each inventory certificate that
 * covers it with « Renew » (RenewButton: the RENEW job, POST /cert-manager/jobs — the inventory's action, its guards
 * and blocked reasons) and its detail, the ACME logs folded (GET …/acme-logs). No issuance of a free name set from
 * here: that route was removed on purpose (the socle issues the missing sets itself) — a domain with no certificate
 * served says the issuance is automatic.
 */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { certificateApi, settingsApi } from '../../services/api';
import { isStagingServer } from '../../lib/acmeServer';
import { certSettingsPath } from '../../lib/settingsSections';
import type { AppSettings } from '../../types';
import { certManagerApi } from '../../services/certManagerApi';
import LiveCertPanel, { type LiveCertInfo } from '../domains/LiveCertPanel';
import AcmeLogsPanel from '../domains/AcmeLogsPanel';
import { ExpiryBadge, CertStateCell } from './certBadges';
import { useCertRedundancy } from './useCertRedundancy';
import RenewButton from './RenewButton';
import type { DomainTls } from '../../lib/tlsHouse';
import { ACME_LOGS_HASH } from '../../lib/tlsLinks';
import { CERT_TYPE_ID } from './TlsAxisA';

type AcmeLogs = { lines: Array<{ type: string; message: string }>; error?: string };

export default function TlsCertBlock({ v }: { v: DomainTls }) {
  const { t } = useTranslation('certificates');
  const d = v.domain;
  const le = d.certificateType === 'LETSENCRYPT';
  // Same query keys as the domain's Certificate tab: one cache, one refresh.
  const live = useQuery<LiveCertInfo>({ queryKey: ['domain-live-cert', d.id], queryFn: () => certificateApi.getLiveCertificate(d.id).then((r: { data: LiveCertInfo }) => r.data), enabled: le, staleTime: 60_000, retry: false });
  const logs = useQuery<AcmeLogs>({ queryKey: ['domain-acme-logs', d.id], queryFn: () => certificateApi.getAcmeLogs(d.id).then((r: { data: AcmeLogs }) => r.data), enabled: false, retry: false });
  const redundancy = useCertRedundancy();
  const status = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, enabled: v.cert.managed.length > 0, retry: false });
  // Lot IA-4b (C3): the GLOBAL ACME server, said on the domain when it is Let's Encrypt staging (untrusted certificates)
  const { data: appSettings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  const staging = isStagingServer(appSettings?.acmeServer);
  // Lot IA-0b: a link to the ACME logs (`#acme-logs`, the certificate's page) lands on them UNFOLDED, brought into view.
  const logsRef = useRef<HTMLDetailsElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== ACME_LOGS_HASH || !logsRef.current) return;
    logsRef.current.open = true;
    logsRef.current.scrollIntoView?.({ block: 'start' });
  }, [hash, le]);

  // Lot IA-1a (H2): no dead end — the type is changed in the same tab, just below (this domain's certificate form).
  const toType = () => { const el = document.getElementById(CERT_TYPE_ID); el?.scrollIntoView?.({ block: 'center' }); el?.focus(); };
  if (!le) return (
    <p className="text-xs text-content-secondary" data-testid="tls-no-tls">{t('house.cert.none')}{' '}
      <button type="button" onClick={toType} className="text-link hover:text-link-hover underline" data-testid="tls-change-type">{t('house.cert.changeType')}</button>
    </p>
  );
  // D3: no certificate served yet (Traefik's default one, or never checked and none in the inventory) — issuance is
  // automatic (the socle issues the missing sets itself, about every 15 min): said, never a void, never an « issue » button.
  const notServed = d.certCheckStatus === 'DEFAULT_CERT' || (!d.certCheckStatus && v.cert.managed.length === 0);
  return (
    <div className="space-y-3" data-testid="tls-cert-block">
      {staging && (
        <p className="rounded-lg border border-warning-border bg-warning-bg px-3 py-2 text-xs text-warning" role="status" data-testid="tls-staging-banner">
          {t('house.cert.staging')}{' '}<Link to={certSettingsPath('emission')} className="text-link hover:text-link-hover underline">{t('house.cert.stagingLink')}</Link>
        </p>
      )}
      {notServed && <p className="rounded-lg border border-info-border bg-info-bg px-3 py-2 text-xs text-info" data-testid="tls-auto-issuance">{t('house.cert.autoIssuance')}</p>}
      <LiveCertPanel data={live.data} isLoading={live.isLoading} onRefresh={() => live.refetch()} />
      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-content-muted uppercase tracking-wide">{t('house.cert.inventory')}</h4>
        {v.cert.managed.length > 0 ? (
          <ul className="divide-y divide-border/50" data-testid="tls-managed-certs">
            {v.cert.managed.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm" data-testid="tls-managed-cert">
                <Link to={`/certificates/${c.id}`} className="text-link hover:text-link-hover [overflow-wrap:anywhere] flex-1 min-w-[10rem]">{c.names.join(', ')}</Link>
                <ExpiryBadge cert={c} /><CertStateCell cert={c} redundant={redundancy.byId.get(c.id)} />
                <RenewButton cert={c} status={status.data} compact />
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-content-muted">{t('house.noManaged')}</p>}
      </div>
      <details ref={logsRef} id="acme-logs" className="text-xs" data-testid="tls-acme-logs" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !logs.data) void logs.refetch(); }}>
        <summary className="cursor-pointer text-link hover:text-link-hover">{t('house.cert.acmeLogs')}</summary>
        <div className="mt-2">
          <AcmeLogsPanel lines={logs.data?.lines ?? []} error={logs.data?.error} isLoading={logs.isFetching} onRefresh={() => logs.refetch()} />
        </div>
      </details>
    </div>
  );
}
