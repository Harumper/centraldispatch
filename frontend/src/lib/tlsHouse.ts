// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS (skeleton) — the TLS story of each domain, AGGREGATED for reading, PURE: built only from what the
 * app already loads (domains, services, instances, the certificate inventory) and the existing rules — the
 * certificate lock (certLock), the service posture (servicePosture, briques 1-2) and the recommender (brique 5).
 * No rule of its own, nothing written: each block of the domain view links to the surface that manages it.
 */
import type { Domain, Service, TraefikInstance, WafLevel, WafMode, TlsTermination } from '../types/models';
import type { ManagedCertificate } from '../services/certManagerApi';
import { certLockTone, type CertLockTone } from './certLock';
import { servicePosture, POSTURE_ORDER, type PostureHead, type ServicePosture } from './servicePosture';
import type { TransitDomain, TransitInstance } from './transitPath';
import { recoSummary } from './postureRecommend';
import { nameCovered, redundantRows } from './certRedundancy';

export interface TlsServiceView { service: Service; posture: ServicePosture; reco: 'alert' | 'upgrade' | null }
export interface DomainTls {
  domain: Domain;
  /** The served certificate (the domain's own check) and the inventory certificates covering it (CD-managed). */
  cert: { tone: CertLockTone; status: Domain['certCheckStatus']; notAfter: string | null; managed: ManagedCertificate[]; renewalFailing?: boolean };
  /** Axis A: where the public TLS ends (the wish, and the active point while a handover runs). */
  /** `backend`: the « Backend » target — every live HTTP route of the domain in passthrough (Route.tlsPassthrough). */
  termination: { wish: TlsTermination; active: TlsTermination; handover: boolean; backend: boolean };
  waf: { on: boolean; mode: WafMode | null; level: WafLevel | null };
  /** Axis B: the weakest backend posture over this domain's paths, and its services. */
  backend: { head: PostureHead | null; services: TlsServiceView[]; /** Lot B: the head's clear kind (an internal clear hop reads neutral, alone on a pill). */ clear?: 'internal' | 'exposed' };
}

const rank = (s: PostureHead) => POSTURE_ORDER.indexOf(s as never);

/** An inventory certificate covers the domain: tied to it (cran), or one of its names is the domain or a wildcard of it. */
/** The « Backend » target as stored: every live HTTP route in passthrough (at least one). */
const passthroughAll = (domain: Domain): boolean => {
  const http = (domain.routes ?? []).filter((r) => r.type === 'HTTP' && r.enabled !== false);
  return http.length > 0 && http.every((r) => r.tlsPassthrough);
};

export function coversDomain(c: ManagedCertificate, name: string): boolean {
  return c.cran.domain?.name === name || nameCovered(c.names, name);
}

export function domainTlsViews(
  domains: readonly Domain[], services: readonly Service[], instances: readonly TraefikInstance[], certs: readonly ManagedCertificate[] = [],
  { now = new Date(), freshDays, servedFiles = null }: { now?: Date; freshDays?: number; servedFiles?: readonly string[] | null } = {},
): DomainTls[] {
  const byId = new Map(domains.map((d) => [d.id, d as unknown as TransitDomain]));
  // A redundant covered row (lib/certRedundancy) does not make its domain « failing »: the served certificate is healthy.
  const redundant = redundantRows({ all: certs, servedFiles, domainCheck: (id) => domains.find((d) => d.id === id)?.certCheckStatus });
  const postures = services.map((s) => ({ service: s, posture: servicePosture(s as never, byId, instances as unknown as TransitInstance[], now, freshDays) }));
  return domains.map((domain) => {
    const mine = postures.filter((p) => p.posture.entries.some((e) => e.domainId === domain.id));
    const judged = mine.flatMap((p) => p.posture.entries.filter((e) => e.domainId === domain.id && e.state));
    // the weakest; between two clear hops, an exposed one wins over an internal one (never hidden)
    const worst = judged.length ? judged.reduce((w, e) => (rank(e.state as PostureHead) < rank(w.state as PostureHead) || (e.state === w.state && e.clear === 'exposed' && w.clear === 'internal') ? e : w)) : null;
    const head = (worst?.state as PostureHead | undefined) ?? null;
    const managed = certs.filter((c) => coversDomain(c, domain.name));
    // C4: a covering certificate failing its renewal (or expired) in the inventory → the lock's « bad » tone (certLockTone's own rule)
    const renewalFailing = managed.some((c) => (c.state === 'FAILING' || c.state === 'EXPIRED') && !redundant.has(c.id));
    const wish = domain.tlsTermination ?? 'MASTER';
    const active = domain.tlsTerminationActive ?? wish;
    return {
      domain,
      cert: { tone: certLockTone(domain.certificateType, domain.certCheckStatus, renewalFailing), status: domain.certCheckStatus ?? null, notAfter: domain.certNotAfter ?? null, managed, renewalFailing },
      termination: { wish, active, handover: wish !== active, backend: passthroughAll(domain) },
      waf: { on: !!domain.wafEnabled, mode: domain.wafEnabled ? domain.wafMode ?? null : null, level: domain.wafEnabled ? domain.wafLevel ?? null : null },
      backend: {
        head, ...(worst?.clear ? { clear: worst.clear } : {}),
        services: mine.map(({ service, posture }) => ({
          service, posture,
          reco: posture.entries.some((e) => e.routeType === 'HTTP') ? recoSummary(service as never, { now, freshDays }) : null,
        })),
      },
    };
  });
}
