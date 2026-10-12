// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-1 — test fixtures for the certificate views (tests only). */
import type { ManagedCertificate, CertificateDetail } from '../../services/certManagerApi';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

export function aCert(over: Partial<ManagedCertificate> = {}): ManagedCertificate {
  return {
    id: 'c1', names: ['*.shop.example.net', 'shop.example.net'], nameKey: '*.shop.example.net,shop.example.net', directory: 'https://acme-v02.api.letsencrypt.org/directory', staging: false,
    challenge: 'DNS01', custody: 'CENTRAL', owner: { kind: 'CD', consumerId: null, name: null },
    cran: { kind: 'MASTER', wish: 'MASTER', active: 'MASTER', handover: false, domain: { id: 'd1', name: 'shop.example.net' } },
    state: 'VALID', notBefore: inDays(-10), notAfter: inDays(80), daysLeft: 80, fingerprint: 'AB:CD:EF', renewFailures: 0, lastError: null, nextAttemptAt: null, updatedAt: inDays(-10),
    ...over,
  };
}

export function aDetail(over: Partial<CertificateDetail> = {}): CertificateDetail {
  return {
    ...aCert(), probeHost: 'shop.example.net',
    history: [{ ok: true, error: null, directory: 'd', createdAt: inDays(-10) }, { ok: false, error: 'urn:acme:error:dns', directory: 'd', createdAt: inDays(-11) }],
    rateLimit: { baseDomain: 'example.net', domainWeek: { used: 3, limit: 50, left: 47 }, failedHour: { used: 0, limit: 5, left: 5 }, consumerDay: null, blocked: null },
    ...over,
  };
}
