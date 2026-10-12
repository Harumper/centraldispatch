// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM — the cert-manager container: its state, the certificates it manages, its jobs. Re-exported by api.ts. */
import api from './httpClient';

export type CertJobKind = 'ISSUE' | 'RENEW' | 'ISSUE_MISSING' | 'SYNC_TLS';
export type CertJobStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';

export interface CertJob {
  id: string; kind: CertJobKind; status: CertJobStatus; error: string | null; requestedBy: string | null;
  createdAt: string; startedAt: string | null; finishedAt: string | null; result?: unknown;
}
/** Lot UI-2a — the certificate check run now (the probe sweep): how many domains, which statuses. */
export interface CertCheckRun { checked: number; statuses: Record<string, number>; notified: number }

/** Lot UI-1 — one certificate of the inventory: who holds the key (owner + custody), where TLS ends (cran), its state. */
export type CertState = 'EXPIRED' | 'FAILING' | 'RENEWING' | 'EXPIRING' | 'VALID';
export type OwnerKind = 'CD' | 'AGENT' | 'DISPATCHER' | 'STANDBY' | 'CONSUMER';
export interface ManagedCertificate {
  id: string; names: string[]; nameKey: string; directory: string; staging: boolean; challenge: 'DNS01' | 'HTTP01'; custody: 'CENTRAL' | 'ISOLATED';
  owner: { kind: OwnerKind; consumerId: string | null; name: string | null };
  cran: { kind: 'MASTER' | 'DISPATCHER' | 'BACKEND' | null; wish: 'MASTER' | 'DISPATCHER' | null; active: 'MASTER' | 'DISPATCHER' | null; handover: boolean; domain: { id: string; name: string } | null };
  state: CertState; notBefore: string; notAfter: string; daysLeft: number; fingerprint: string;
  renewFailures: number; lastError: string | null; nextAttemptAt: string | null; updatedAt: string;
}

export interface CertificateDetail extends ManagedCertificate {
  probeHost: string;
  history: Array<{ ok: boolean; error: string | null; directory: string; createdAt: string }>;
  rateLimit: { baseDomain: string; domainWeek: Quota; failedHour: Quota; consumerDay: Quota | null; blocked: string | null };
}
export interface Quota { used: number; limit: number; left: number }
export interface InventoryFilters { state?: CertState[]; expiringWithinDays?: number; cran?: 'MASTER' | 'DISPATCHER' | 'BACKEND' | 'HANDOVER'; owner?: 'CD' | 'CONSUMER' | 'AGENT'; sort?: 'expiry' | 'state' | 'name' }
/** What the live TLS probe returns (the same shape the domain « live certificate » panel shows). */
export interface LiveProbe { ok: boolean; hostname: string; subject?: string; issuer?: string; validFrom?: string; validTo?: string; daysRemaining?: number; sans?: string[]; serialNumber?: string; error?: string }

export interface CertManagerHealth {
  issuer: boolean; directory: string; masterTlsSource: string; managed: number; valid: number; expired: number;
  nextExpiry: { names: string; notAfter: string } | null;
  failing: Array<{ names: string; notAfter: string; renewFailures: number; lastError: string | null; nextAttemptAt: string | null }>;
  lastFailedJob?: { kind: CertJobKind; error: string | null; finishedAt: string | null } | null;
  servedByMaster: Record<string, string[] | null>; pendingJobs: number;
}

export interface CertManagerStatus {
  alive: boolean;
  state: { active: boolean; beatAt: string; startedAt: string; driftReason: string | null; summary: CertManagerHealth | null } | null;
  certificates: ManagedCertificate[];
  jobs: CertJob[];
}

export const certManagerApi = {
  getStatus: (): Promise<CertManagerStatus> => api.get<CertManagerStatus>('/cert-manager').then((r) => r.data),
  renew: (certificateId: string): Promise<CertJob> => api.post<CertJob>('/cert-manager/jobs', { kind: 'RENEW', certificateId }).then((r) => r.data),
  issue: (names: string[], challenge: 'DNS01' | 'HTTP01'): Promise<CertJob> => api.post<CertJob>('/cert-manager/jobs', { kind: 'ISSUE', names, challenge }).then((r) => r.data),
  check: (): Promise<CertCheckRun> => api.post<CertCheckRun>('/cert-manager/check').then((r) => r.data),
  issueMissing: (): Promise<CertJob> => api.post<CertJob>('/cert-manager/jobs', { kind: 'ISSUE_MISSING' }).then((r) => r.data),
  getJob: (id: string): Promise<CertJob> => api.get<CertJob>(`/cert-manager/jobs/${id}`).then((r) => r.data),
  recreate: () => api.post('/cert-manager/recreate'),
  inventory: (f: InventoryFilters = {}): Promise<ManagedCertificate[]> => api.get<ManagedCertificate[]>('/cert-manager/certificates', { params: { ...f, state: f.state?.join(',') || undefined } }).then((r) => r.data),
  certificate: (id: string): Promise<CertificateDetail> => api.get<CertificateDetail>(`/cert-manager/certificates/${id}`).then((r) => r.data),
  live: (id: string): Promise<LiveProbe> => api.get<LiveProbe>(`/cert-manager/certificates/${id}/live`).then((r) => r.data),
};
