// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * API client facade: ONE axios instance (httpClient) and the per-domain endpoint groups.
 * Components import from here; the biggest groups live in their own modules (Q4) and are
 * re-exported so no import site changes. (keycloakAdmin.ts is the same pattern.)
 */
import { AxiosResponse } from 'axios';
import api from './httpClient';

export default api;
export { traefikApi } from './traefikApi';
export { settingsApi } from './settingsApi';
export { trustAnchorApi } from './trustAnchorApi';
export { certManagerApi, masterTlsApi } from './certManagerApi';

// API functions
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
};

export const routeApi = {
  getRoutes: (params?: Record<string, unknown>) => api.get('/routes', { params }),
  getRoute: (id: string) => api.get(`/routes/${id}`),
  createRoute: (data: Record<string, unknown>) => api.post('/routes', data),
  updateRoute: (id: string, data: Record<string, unknown> | object) => api.put(`/routes/${id}`, data),
  toggleRoute: (id: string) => api.patch(`/routes/${id}/toggle`),
  deleteRoute: (id: string) => api.delete(`/routes/${id}`),
};

export const backendApi = {
  list: (params?: Record<string, unknown>) => api.get('/backends', { params }),
  get: (id: string) => api.get(`/backends/${id}`),
  create: (data: Record<string, unknown>) => api.post('/backends', data),
  update: (id: string, data: Record<string, unknown>) => api.put(`/backends/${id}`, data),
  // A remote backend is deleted by the VPN module (it revokes the machine first): the core answers
  // 409 REMOTE_BACKEND with the route to follow — same pattern as check, no import of the module.
  delete: (id: string) => api.delete(`/backends/${id}`).catch((e: { response?: { status?: number; data?: { code?: string; route?: string } } }) => {
    const r = e.response;
    if (r?.status === 409 && r.data?.code === 'REMOTE_BACKEND' && r.data.route) return api.delete(r.data.route.replace(/^\/api/, ''));
    throw e;
  }),
  // A remote backend is checked by the VPN module: the core answers 409 REMOTE_BACKEND with the
  // route to follow (no import of the module here).
  check: (id: string) => api.post(`/backends/${id}/check`).catch((e: { response?: { status?: number; data?: { code?: string; route?: string } } }) => {
    const r = e.response;
    if (r?.status === 409 && r.data?.code === 'REMOTE_BACKEND' && r.data.route) return api.post(r.data.route.replace(/^\/api/, ''));
    throw e;
  }),
  // Attach/detach a Backend to a Service
  attachToService: (serviceId: string, data: { backendId: string; port: number; protocol?: string; weight?: number }) =>
    api.post(`/services/${serviceId}/backends`, data),
  updateJunction: (serviceId: string, junctionId: string, data: Record<string, unknown>) =>
    api.put(`/services/${serviceId}/backends/${junctionId}`, data),
  detachFromService: (serviceId: string, junctionId: string) =>
    api.delete(`/services/${serviceId}/backends/${junctionId}`),
};

export const serviceApi = {
  getServices: (params?: Record<string, unknown>) => api.get('/services', { params }),
  getService: (id: string) => api.get(`/services/${id}`),
  createService: (data: Record<string, unknown>) => api.post('/services', data),
  updateService: (id: string, data: Record<string, unknown>) => api.put(`/services/${id}`, data),
  updatePosition: (id: string, position: { x: number; y: number }) => api.patch(`/services/${id}/position`, position),
  deleteService: (id: string) => api.delete(`/services/${id}`),
  permanentDeleteService: (id: string) => api.delete(`/services/${id}?permanent=true`),
  getArchivedServices: () => api.get('/services/archived'),
  restoreService: (id: string) => api.post(`/services/${id}/restore`),
  checkHealth: (id: string) => api.post(`/services/${id}/health`),
  checkAllHealth: () => api.post('/services/health/all'),
  /** Track 2 brique 2-bis: re-probe the TLS of every junction now (forced, bounded). */
  probeTls: (id: string) => api.post(`/services/${id}/tls-probe`),
  setTlsVerification: (id: string, data: { serverName: string | null; anchorId: string | null; confirm?: boolean }) => api.put(`/services/${id}/tls-verification`, data),
};

export const ovhApi = {
  getCredentials: () => api.get('/ovh/credentials'),
  getCredential: (id: string) => api.get(`/ovh/credentials/${id}`),
  createCredential: (data: Record<string, unknown>) => api.post('/ovh/credentials', data),
  updateCredential: (id: string, data: Record<string, unknown>) => api.put(`/ovh/credentials/${id}`, data),
  deleteCredential: (id: string) => api.delete(`/ovh/credentials/${id}`),
  testConnection: (id: string) => api.post(`/ovh/credentials/${id}/test`),
  listDomains: (id: string) => api.get(`/ovh/credentials/${id}/domains`),
  syncDomain: (domainId: string) => api.post(`/ovh/sync/${domainId}`),
};

export const dnsApi = {
  status: () => api.get('/dns/status'),
  listZones: () => api.get('/dns/zones'),
  createZone: (zone: string) => api.post('/dns/zones', { zone }),
  deleteZone: (zone: string) => api.delete(`/dns/zones/${encodeURIComponent(zone)}`),
  listRecords: (zone: string) => api.get(`/dns/zones/${encodeURIComponent(zone)}/records`),
  listAllRecords: (zone: string) => api.get(`/dns/zones/${encodeURIComponent(zone)}/records`, { params: { all: 'true' } }),
  addRecord: (zone: string, data: { subdomain: string; type: string; value: string; ttl?: number }) =>
    api.post(`/dns/zones/${encodeURIComponent(zone)}/records`, data),
  deleteRecord: (zone: string, data: { subdomain: string; type: string; value?: string }) =>
    api.delete(`/dns/zones/${encodeURIComponent(zone)}/records`, { data }),
  setupLocal: (domain: string, serverIp?: string) =>
    api.post('/dns/local/setup', { domain, ...(serverIp ? { serverIp } : {}) }),
  removeLocal: (domain: string) =>
    api.delete(`/dns/local/${encodeURIComponent(domain)}`),
  checkLocal: (domain: string) =>
    api.get(`/dns/local/check/${encodeURIComponent(domain)}`),
};

export interface GlobalRegionLatency { continent: string; country: string; city: string; status: 'ok' | 'failed'; latencyMs: number | null; lossPct: number | null }
/** POST /system/global-latency (G1): explicit non-measuring states, never a throw-shaped contract. */
export type GlobalLatencyAnswer =
  | { status: 'ok'; mode?: 'HTTP' | 'PING'; target: string; regions: GlobalRegionLatency[]; measuredAt: string }
  | { status: 'unavailable'; reason: string }
  | { status: 'disabled' }
  | { status: 'no_target' };

export const systemApi = {
  /** World latency via the backend Globalping proxy (opt-in; the backend polls and caches). */
  globalLatency: (): Promise<GlobalLatencyAnswer> => api.post('/system/global-latency').then(r => r.data),
  /** { status, version, auth: 'keycloak' | 'dev-mode' } — public, used to adapt admin forms to the auth mode. */
  getHealth: () => api.get('/health'),
  getStats: () => api.get('/system/stats'),
  getAuditLogs: (params?: Record<string, unknown>) => api.get('/system/audit', { params }),
  getPreferences: () => api.get('/system/preferences'),
  updatePreferences: (data: Record<string, unknown>) => api.put('/system/preferences', data),
  getRouteConflicts: (instanceId: string) => api.get('/system/validation/conflicts', { params: { instanceId } }),
  getRouteIssues: (instanceId: string) => api.get('/system/validation/issues', { params: { instanceId } }),
  validatePreDeploy: (instanceId: string) => api.get(`/system/validation/pre-deploy/${instanceId}`),
  getSchedulerStatus: () => api.get('/system/scheduler/status'),
  triggerBackup: () => api.post('/system/scheduler/backup'),
};

export const snapshotApi = {
  list: (level?: 'metadata' | 'config' | 'full') =>
    api.get('/snapshots', { params: level ? { level } : undefined }),
  create: (level: 'metadata' | 'config' | 'full') =>
    api.post('/snapshots', { level }),
  get: (name: string) => api.get(`/snapshots/${encodeURIComponent(name)}`),
  restore: (name: string, opts: { dryRun?: boolean; confirmed?: boolean } = {}) =>
    api.post(`/snapshots/${encodeURIComponent(name)}/restore`, opts),
  delete: (name: string) => api.delete(`/snapshots/${encodeURIComponent(name)}`),
  downloadUrl: (name: string) => `/api/snapshots/${encodeURIComponent(name)}/download`,
  upload: (file: File) =>
    api.post('/snapshots/upload', file, {
      headers: {
        'Content-Type': 'application/gzip',
        'X-Filename': file.name,
      },
    }),
};

export const dynhostApi = {
  getPublicIp: () => api.get('/dynhost/ip'),
  getSchedulerStatus: () => api.get('/dynhost/scheduler/status'),
  getAll: () => api.get('/dynhost'),
  getConfig: (domainId: string) => api.get(`/dynhost/domain/${domainId}`),
  saveConfig: (domainId: string, data: Record<string, unknown>) => api.post(`/dynhost/domain/${domainId}`, data),
  deleteConfig: (domainId: string) => api.delete(`/dynhost/domain/${domainId}`),
  testUpdate: (domainId: string) => api.post(`/dynhost/domain/${domainId}/test`),
};

// Certificate diagnostics only: Let's Encrypt is issued and renewed by Traefik itself (mkcert removed, S6).
export const certificateApi = {
  getLiveCertificate: (domainId: string) => api.get(`/certificates/domain/${domainId}/live`),
  getAcmeLogs: (domainId: string) => api.get(`/certificates/domain/${domainId}/acme-logs`),
};

export type ExportDetail = 'minimal' | 'standard' | 'full';
export interface ExportFilters {
  traefikId?: string | null;
  domainId?: string | null;
  tag?: string | null;
  environment?: string | null;
  detail?: ExportDetail;
}
const filterParams = (f: ExportFilters) => ({
  traefikId: f.traefikId || undefined,
  domainId: f.domainId || undefined,
  tag: f.tag || undefined,
  environment: f.environment || undefined,
  detail: f.detail || undefined,
});
export const importApi = {
  preview: (config: string, traefikId: string | null) => api.post('/import/yaml', { config, traefikId, dryRun: true }),
  import: (config: string, traefikId: string | null) => api.post('/import/yaml', { config, traefikId, dryRun: false }),
  importJson: (config: string, traefikId: string | null) => api.post('/import/json', { config, traefikId, dryRun: false }),
  previewJson: (config: string, traefikId: string | null) => api.post('/import/json', { config, traefikId, dryRun: true }),
  diff: (config: string) => api.post('/import/diff', { config }),
  export: (filters: ExportFilters = {}) => api.get('/import/yaml/export', { params: filterParams(filters) }),
  exportJson: (filters: ExportFilters = {}) => api.get('/import/json/export', { params: filterParams(filters) }),
  exportCsv: (filters: ExportFilters = {}) => api.get('/import/csv/export', { params: filterParams(filters) }),
};

export const middlewareApi = {
  getPresets: () => api.get('/middlewares/presets'),
  getPreset: (name: string) => api.get(`/middlewares/presets/${name}`),
  createPreset: (data: Record<string, unknown>) => api.post('/middlewares/presets', data),
  updatePreset: (name: string, data: Record<string, unknown>) => api.put(`/middlewares/presets/${name}`, data),
  deletePreset: (name: string) => api.delete(`/middlewares/presets/${name}`),
};

export const canvasApi = {
  getState: () => api.get('/canvas/state'),
  updateState: (state: Record<string, unknown>) => api.put('/canvas/state', state),
  getConnections: () => api.get('/canvas/connections'),
  toggleConnection: (edgeId: string, enabled: boolean) => api.put(`/canvas/connections/${edgeId}`, { enabled }),
  removeConnection: (edgeId: string) => api.delete(`/canvas/connections/${edgeId}`),
  getInternetNode: () => api.get('/canvas/internet'),
  updateInternetNode: (data: Record<string, unknown>) => api.put('/canvas/internet', data),
};


export const notificationsApi = {
  listChannels: () => api.get('/notifications/channels'),
  getChannel: (id: string) => api.get(`/notifications/channels/${id}`),
  createChannel: (data: Record<string, unknown>) => api.post('/notifications/channels', data),
  updateChannel: (id: string, data: Record<string, unknown>) => api.patch(`/notifications/channels/${id}`, data),
  toggleChannel: (id: string) => api.patch(`/notifications/channels/${id}/toggle`),
  deleteChannel: (id: string) => api.delete(`/notifications/channels/${id}`),
  testChannel: (id: string) => api.post(`/notifications/channels/${id}/test`),
  getEvents: () => api.get('/notifications/events'),
  getLogs: (params?: Record<string, unknown>) => api.get('/notifications/logs', { params }),
  clearLogs: (olderThanDays = 30) => api.delete('/notifications/logs', { params: { olderThanDays } }),
  getStats: () => api.get('/notifications/stats'),
};

export const containerUpdatesApi = {
  getConfig: () => api.get('/container-updates/config'),
  updateConfig: (data: Record<string, unknown>) => api.patch('/container-updates/config', data),
  checkAll: () => api.post('/container-updates/check'),
  checkInstance: (instanceId: string) => api.post(`/container-updates/check/${instanceId}`),
  updateInstance: (instanceId: string): Promise<AxiosResponse<{ jobId: string; message: string }>> => api.post(`/container-updates/update/${instanceId}`),
  runAutoUpdates: (target: 'opt-in' | 'all-available' = 'opt-in'): Promise<AxiosResponse<{ jobId: string; alreadyRunning: boolean }>> =>
    api.post('/container-updates/run-auto-updates', { target }),
  getAutoUpdatesJob: (jobId: string) => api.get(`/container-updates/run-auto-updates/${jobId}`),
  getLogs: (params?: Record<string, unknown>) => api.get('/container-updates/logs', { params }),
  getPending: () => api.get('/container-updates/pending'),
  getStatus: () => api.get('/container-updates/status'),
  clearLogs: () => api.delete('/container-updates/logs'),
  getSchedules: () => api.get('/container-updates/schedules'),
};

/** keycloak = really usable (flag + discovery); keycloakUnavailable = enabled but unreachable right now. */
export interface AuthProviders { keycloak: boolean; keycloakUnavailable?: boolean; local: boolean }
export interface LoginResponse { success: boolean; user: { email: string; name: string | null } }

export const authApi = {
  /** Public: which sign-in methods the server offers. */
  providers: (): Promise<AuthProviders> => api.get('/auth/providers').then(r => r.data),
  loginLocal: (email: string, password: string): Promise<LoginResponse> =>
    api.post('/auth/login/local', { email, password }).then(r => r.data),
  emergencyLogin: (email: string, password: string): Promise<LoginResponse> =>
    api.post('/auth/emergency-login', { email, password }).then(r => r.data),
};

/** needsSetup = no admin yet; setupCompleted = wizard finished (an admin may exist mid-wizard). */
/** claim: set when the caller is a signed-in pending Keycloak account that may claim admin with the install token. */
export interface SetupStatus { needsSetup: boolean; setupCompleted: boolean; claim?: { email: string } | null; auth: AuthProviders; features?: { vpn?: boolean; delegation?: boolean; agent?: boolean; masterHa?: boolean } }
export interface SetupAdminInput { email: string; name: string; password: string; token: string }

export const setupApi = {
  /** Public: whether the first-run wizard must run. */
  status: (): Promise<SetupStatus> => api.get('/setup/status').then(r => r.data),
  createAdmin: (data: SetupAdminInput): Promise<LoginResponse> => api.post('/setup/admin', data).then(r => r.data),
  claim: (token: string): Promise<{ success: boolean; user: { email: string } }> => api.post('/setup/claim', { token }).then(r => r.data),
  complete: (): Promise<{ success: boolean; setupCompletedAt: string }> => api.post('/setup/complete').then(r => r.data),
};

export const usersApi = {
  getMe: (): Promise<unknown> => api.get('/users/me').then(r => r.data),
  getRoles: (): Promise<unknown> => api.get('/users/roles').then(r => r.data),
  list: (params?: Record<string, unknown>): Promise<unknown> => api.get('/users', { params }).then(r => r.data),
  get: (id: string): Promise<unknown> => api.get(`/users/${id}`).then(r => r.data),
  /** Local accounts come back with `temporaryPassword` — the only time it is ever sent. */
  create: (data: Record<string, unknown>): Promise<{ id: string; email: string; temporaryPassword?: string }> => api.post('/users', data).then(r => r.data),
  update: (id: string, data: Record<string, unknown>): Promise<unknown> => api.put(`/users/${id}`, data).then(r => r.data),
  delete: (id: string): Promise<unknown> => api.delete(`/users/${id}`).then(r => r.data),
  approve: (id: string, role: string): Promise<unknown> => api.post(`/users/${id}/approve`, { role }).then(r => r.data),
  reject: (id: string): Promise<unknown> => api.post(`/users/${id}/reject`).then(r => r.data),
  getStats: (): Promise<unknown> => api.get('/users/stats/summary').then(r => r.data),
  changeMyPassword: (currentPassword: string, newPassword: string): Promise<{ success: boolean }> =>
    api.post('/users/me/password', { currentPassword, newPassword }).then(r => r.data),
  resetPassword: (id: string, password?: string): Promise<{ success: boolean; temporaryPassword?: string }> =>
    api.post(`/users/${id}/reset-password`, password ? { password } : {}).then(r => r.data),
  unlock: (id: string): Promise<{ success: boolean }> => api.post(`/users/${id}/unlock`).then(r => r.data),
  /** Guided tour finished or "Don't show again" (per user; Skip never calls it). */
  markOnboardingDone: (): Promise<{ success: boolean }> => api.post('/users/me/onboarding-done').then(r => r.data),
  /** Hide the first-steps checklist for this user (separate from the tour). */
  hideChecklist: (): Promise<{ success: boolean }> => api.post('/users/me/checklist-hidden').then(r => r.data),
};
