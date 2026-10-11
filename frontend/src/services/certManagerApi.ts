// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM — the cert-manager container: its state, the certificates it manages, its jobs. Re-exported by api.ts. */
import api from './httpClient';

export type CertJobKind = 'ISSUE' | 'RENEW' | 'ISSUE_MISSING' | 'SYNC_TLS';
export type CertJobStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';

export interface CertJob {
  id: string; kind: CertJobKind; status: CertJobStatus; error: string | null; requestedBy: string | null;
  createdAt: string; startedAt: string | null; finishedAt: string | null;
}

export interface ManagedCertificate {
  id: string; names: string[]; directory: string; challenge: 'DNS01' | 'HTTP01'; custody: 'CENTRAL' | 'ISOLATED';
  consumerId: string | null; notAfter: string; renewFailures: number; lastError: string | null; nextAttemptAt: string | null; updatedAt: string;
}

export interface CertManagerHealth {
  issuer: boolean; directory: string; masterTlsSource: string; managed: number; valid: number; expired: number;
  nextExpiry: { names: string; notAfter: string } | null;
  failing: Array<{ names: string; notAfter: string; renewFailures: number; lastError: string | null }>;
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
  issueMissing: (): Promise<CertJob> => api.post<CertJob>('/cert-manager/jobs', { kind: 'ISSUE_MISSING' }).then((r) => r.data),
  getJob: (id: string): Promise<CertJob> => api.get<CertJob>(`/cert-manager/jobs/${id}`).then((r) => r.data),
  recreate: () => api.post('/cert-manager/recreate'),
};
