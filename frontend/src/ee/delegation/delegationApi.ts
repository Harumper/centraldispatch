// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Delegation D5 — the admin grants API (/api/delegation/users/:id/grants). */
import api from '../../services/httpClient';

export interface Grant { traefikId: string; name: string; role: 'MASTER' | 'DISPATCHER'; grantedAt: string }

export const delegationApi = {
  grants: (userId: string): Promise<Grant[]> => api.get(`/delegation/users/${userId}/grants`).then((r) => r.data),
  /** Replaces the client's containers; any change revokes its sessions (server side). */
  setGrants: (userId: string, traefikIds: string[]): Promise<{ grants: Grant[]; changed: boolean }> =>
    api.put(`/delegation/users/${userId}/grants`, { traefikIds }).then((r) => r.data),
};

/** P1 v2-c — an operator's granted backends (its target perimeter) and its « may create backend hosts » flag (admin only). */
export type BackendAccessMode = 'FULL' | 'PORT_SCOPED' | 'LOCKED';
export interface BackendGrant { backendId: string; name: string; host: string; mode: BackendAccessMode; portStart: number | null; portEnd: number | null; hostIsName: boolean }
export interface BackendGrantInput { backendId: string; mode: BackendAccessMode; portStart?: number | null; portEnd?: number | null }
/** `holders`: per backend, how many OTHER accounts hold it (v2-d — an aid: a shared host suggests a port range). */
export interface BackendGrants { canCreateBackends: boolean; grants: BackendGrant[]; holders?: Record<string, number> }

/** v2-c finishing: what an operator's perimeter uses but it is not granted — PROPOSED (never written by this call). */
export interface SuggestedGrant { backendId: string; name: string; host: string; exclusive: boolean; hostIsName: boolean; suggestedMode: 'FULL' | 'LOCKED'; via: Array<'junction' | 'routeUrl'> }

export const backendGrantsApi = {
  get: (userId: string): Promise<BackendGrants> => api.get(`/delegation/users/${userId}/backend-grants`).then((r) => r.data),
  suggestions: (userId: string): Promise<SuggestedGrant[]> => api.get(`/delegation/users/${userId}/suggested-backend-grants`).then((r) => r.data),
  set: (userId: string, body: { canCreateBackends: boolean; grants: BackendGrantInput[] }): Promise<BackendGrants> =>
    api.put(`/delegation/users/${userId}/backend-grants`, body).then((r) => r.data),
  /** The shortcut: one backend granted to every operator of a container. */
  toDelegates: (traefikId: string, body: BackendGrantInput): Promise<{ granted: number }> =>
    api.post(`/delegation/instances/${traefikId}/backend-grants`, body).then((r) => r.data),
};

/** Lot UI-4a — the certificate consumers (machine identities of the broker): admin only, the secret returned ONCE. */
export interface CertConsumer {
  id: string; name: string; custody: 'ISOLATED' | 'CENTRAL'; instanceId: string | null; backendId: string | null; standbyHost: { id: string } | null;
  revokedAt: string | null; lastUsedAt: string | null; createdAt: string; agentVersion: string | null; agentHost: string | null;
  lastAuthFailureAt: string | null; lastAuthFailure: string | null; domains: Array<{ id: string; name: string }>;
}
export interface ConsumerSecret { username: string; password: string }
export interface BrokerRefusal { id: string; createdAt: string; resourceId: string; resourceName: string | null; message: string | null }

export const certConsumersApi = {
  list: (): Promise<CertConsumer[]> => api.get('/delegation/cert-consumers').then((r) => r.data),
  refusals: (): Promise<BrokerRefusal[]> => api.get('/delegation/cert-consumers/refusals').then((r) => r.data),
  create: (body: { name: string; domainIds: string[]; custody: 'ISOLATED' | 'CENTRAL' }): Promise<{ consumer: CertConsumer } & ConsumerSecret> => api.post('/delegation/cert-consumers', body).then((r) => r.data),
  setDomains: (id: string, domainIds: string[]): Promise<CertConsumer> => api.put(`/delegation/cert-consumers/${id}/domains`, { domainIds }).then((r) => r.data),
  rotate: (id: string): Promise<ConsumerSecret> => api.post(`/delegation/cert-consumers/${id}/rotate`).then((r) => r.data),
  revoke: (id: string): Promise<CertConsumer> => api.post(`/delegation/cert-consumers/${id}/revoke`).then((r) => r.data),
};
