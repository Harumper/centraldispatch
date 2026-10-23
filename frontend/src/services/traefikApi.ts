// SPDX-License-Identifier: AGPL-3.0-or-later
/** Traefik-instance endpoints, split out of api.ts (Q4). Same calls, re-exported by api.ts. */
import { AxiosResponse } from 'axios';
import api from './httpClient';
import type { TraefikInstance } from '../types/models';


// API functions
export const traefikApi = {
  /** Real instances only: a client's list also carries its parent Master as a silhouette, kept for the canvas alone. */
  getInstances: (): Promise<AxiosResponse<TraefikInstance[]>> => api.get<TraefikInstance[]>('/traefik/instances').then((r) => ({ ...r, data: r.data.filter((i) => !i.silhouette) })),
  /** Canvas: the structure, silhouettes included ({ id, role, silhouette: true } — no data). */
  getTopology: () => api.get('/traefik/instances'),
  getInstance: (id: string) => api.get(`/traefik/instances/${id}`),
  createInstance: (data: Record<string, unknown>) => api.post('/traefik/instances', data),
  updateInstance: (id: string, data: Record<string, unknown>) => api.put(`/traefik/instances/${id}`, data),
  setAutoUpdate: (id: string, autoUpdate: boolean) => api.patch(`/traefik/instances/${id}/auto-update`, { autoUpdate }),
  // FEAT-CUSTOMCFG-UI: raw dynamic-config escape hatch (Master, admin-only).
  updateCustomConfig: (id: string, customConfig: string | null) => api.patch(`/traefik/instances/${id}/custom-config`, { customConfig }),
  // Dry-run: validate shape + report (non-blocking) overrides of the generated config, without persisting.
  validateCustomConfig: (id: string, customConfig: string | null) => api.post(`/traefik/instances/${id}/custom-config/validate`, { customConfig }),
  updatePosition: (id: string, position: { x: number; y: number }) => api.patch(`/traefik/instances/${id}/position`, position),
  setParent: (id: string, parentId: string | null) => api.patch(`/traefik/instances/${id}/parent`, { parentId }),
  deleteInstance: (id: string) => api.delete(`/traefik/instances/${id}`),
  generateConfig: (id: string) => api.post(`/traefik/instances/${id}/generate-config`),
  deploy: (id: string) => api.post(`/traefik/instances/${id}/deploy`),
  start: (id: string) => api.post(`/traefik/instances/${id}/start`),
  stop: (id: string) => api.post(`/traefik/instances/${id}/stop`),
  update: (id: string) => api.post(`/traefik/instances/${id}/update`),
  /** B4: same image + current static config, no pull, rollback-protected (202 + jobId). */
  recreate: (id: string): Promise<AxiosResponse<{ jobId: string; message: string }>> => api.post(`/traefik/instances/${id}/recreate`),
  restart: (id: string) => api.post(`/traefik/instances/${id}/restart`),
  /** Delegation D4: the Master's hops FOR a dispatcher (its dispatcher service / one of its domains), isolated server-side. */
  getEdgeMetrics: (id: string, hop: 'dispatcher' | 'domain', domainId?: string) => api.get(`/traefik/instances/${id}/edge-metrics`, { params: { hop, domainId } }),
  getVersion: (id: string) => api.get(`/traefik/instances/${id}/version`),
  /** Canvas: live Docker stats of the instance's Traefik container, or of its WAF container. */
  getStats: (id: string, target: 'traefik' | 'waf' = 'traefik') => api.get(`/traefik/instances/${id}/stats`, { params: { target } }),
  /** Canvas: Traefik flow metrics (requests, codes, latency) of one service / router(s) / entry point, read from the container's /metrics. */
  getMetrics: (id: string, filter: { service?: string; routers?: string[]; entrypoint?: string }) =>
    api.get(`/traefik/instances/${id}/metrics`, { params: { service: filter.service, router: filter.routers?.join(','), entrypoint: filter.entrypoint } }),
  getAvailableVersions: () => api.get('/traefik/traefik-versions'),
  /** Supported Traefik range and default image (no network call on the server side). */
  getTraefikImagePolicy: () => api.get('/traefik/traefik-image-policy'),
  /** Ports already published on the Docker host by any running container (warn before a deploy). */
  getHostPorts: (excludeInstanceId?: string) => api.get('/traefik/host-ports', { params: excludeInstanceId ? { excludeInstanceId } : {} }),
  getHierarchy: () => api.get('/traefik/hierarchy'),
  // Entry Points
  getEntryPoints: (id: string) => api.get(`/traefik/instances/${id}/entrypoints`),
  createEntryPoint: (id: string, data: Record<string, unknown>) => api.post(`/traefik/instances/${id}/entrypoints`, data),
  updateEntryPoint: (id: string, epId: string, data: Record<string, unknown>) => api.put(`/traefik/instances/${id}/entrypoints/${epId}`, data),
  deleteEntryPoint: (id: string, epId: string) => api.delete(`/traefik/instances/${id}/entrypoints/${epId}`),
  createDefaultEntryPoints: (id: string) => api.post(`/traefik/instances/${id}/entrypoints/defaults`),
  getConfigPreview: (id: string) => api.get(`/traefik/instances/${id}/config-preview`),
  // Pending changes
  getPendingChanges: () => api.get('/traefik/pending-changes'),
  applyInstance: (id: string) => api.post(`/traefik/instances/${id}/apply`),
  applyAll: () => api.post('/traefik/apply-all'),
  // WAF management
  getWafStatus: (id: string) => api.get(`/traefik/instances/${id}/waf/status`),
  deployWaf: (id: string) => api.post(`/traefik/instances/${id}/waf/deploy`),
  /** WAF lot C — every domain's WAF off, then the reconcile removes the container (admin). */
  removeWaf: (id: string) => api.post(`/traefik/instances/${id}/waf/remove`),
  /** WAF lot A — suspend (every domain DetectionOnly) / reactivate (each domain's mode), hot reloaded (admin). */
  suspendWaf: (id: string) => api.post(`/traefik/instances/${id}/waf/suspend`),
  resumeWaf: (id: string) => api.post(`/traefik/instances/${id}/waf/resume`),
  redeployWaf: (id: string) => api.post(`/traefik/instances/${id}/waf/redeploy`),
  getWafLogs: (id: string, lines = 100) => api.get(`/traefik/instances/${id}/waf/logs`, { params: { lines } }),
  // WAF Exclusions
  getWafExclusions: (id: string) => api.get(`/traefik/instances/${id}/waf/exclusions`),
  getWafExclusionPresets: () => api.get('/traefik/waf/exclusion-presets'),
};
