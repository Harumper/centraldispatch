// SPDX-License-Identifier: AGPL-3.0-or-later
/** Domain endpoints, split out of api.ts (300-line rule). Same calls, re-exported by api.ts. */
import api from './httpClient';

export const domainApi = {
  getDomains: (params?: Record<string, unknown>) => api.get('/domains', { params }),
  getDomain: (id: string) => api.get(`/domains/${id}`),
  createDomain: (data: Record<string, unknown>) => api.post('/domains', data),
  updateDomain: (id: string, data: Record<string, unknown>) => api.put(`/domains/${id}`, data),
  updatePosition: (id: string, position: { x: number; y: number }) => api.patch(`/domains/${id}/position`, position),
  assignToTraefik: (id: string, traefikId: string | null) => api.patch(`/domains/${id}/assign`, { traefikId }),
  deleteDomain: (id: string) => api.delete(`/domains/${id}`),
  analyzeWildcards: (id: string) => api.get(`/domains/${id}/wildcards/analyze`),
  syncWildcards: (id: string, options: Record<string, unknown> = {}) => api.post(`/domains/${id}/wildcards/sync`, options),
  /** Lot 3 ACME: is `_acme-challenge.<name>` delegated to the hub zone? (authoritative NS lookup) */
  /** Hub delegation check; with `acmeCredentialId` (L3 direct issuance) the zone is checked against that credential's account instead. */
  checkDelegation: (name: string, acmeCredentialId?: string | null) => api.get('/domains/check-delegation', { params: acmeCredentialId ? { name, acmeCredentialId } : { name } }),
  /** Split-DNS S1: is the wildcard-cascade TXT blocker in place (TXT present + probe NXDOMAIN on authoritative NS and public resolvers)? */
  checkBlocker: (name: string) => api.get('/domains/check-blocker', { params: { name } }),
  /** Track 2 brique 4 — the WAF of this domain (on/off, mode, paranoia, path exclusions). */
  getWaf: (id: string) => api.get(`/domains/${id}/waf`),
  setWaf: (id: string, data: { wafEnabled?: boolean; wafMode?: string; wafLevel?: string; wafExclusions?: unknown[] }) => api.put(`/domains/${id}/waf`, data),
};
