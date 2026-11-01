// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Backend cert agent module (opt-in) — /api/agent exists only when the server runs with AGENT_ENABLED=true. */
import api from '../../services/httpClient';

export type AgentHealth = 'healthy' | 'degraded' | 'offline' | 'revoked';

export interface AgentDeployment {
  id: string; names: string[]; certPath: string; keyPath: string; serviceId: string | null;
  reloadKind: string; reloadTarget: string | null; lastFingerprint: string | null; lastNotAfter: string | null; lastInstalledAt: string | null; lastError: string | null;
  reloadArgs?: string[]; checkAddress?: string | null;
  /** Lot UI-4b: a name fell outside the narrowed perimeter — nothing issued nor pushed for it any more. */
  outOfPerimeter?: boolean;
  /** Lot T3.1: the domain it is attached to (always set since lot T3.3b). */
  domainId?: string | null;
}
export type ReloadKind = 'NONE' | 'DOCKER_SIGNAL' | 'DOCKER_RESTART' | 'SYSTEMD_RELOAD' | 'SYSTEMD_RESTART' | 'COMMAND';
export interface DeploymentInput { names: string[]; certPath: string; keyPath: string; reloadKind: ReloadKind; reloadTarget?: string | null; reloadArgs?: string[]; checkAddress?: string | null; serviceId?: string | null; domainId?: string | null }
export interface Agent {
  id: string; name: string; backendId: string; revokedAt: string | null; lastUsedAt: string | null;
  agentVersion: string | null; agentHost: string | null; agentPlatform: string | null; agentTargetVersion: string | null; agentUpdateError: string | null;
  agentCertExpiresAt: string | null; online: boolean; health: AgentHealth; availableVersion: string | null;
  backend: { id: string; name: string; host: string }; domains: Array<{ id: string; name: string }>; agentDeployments: AgentDeployment[];
}
export interface Release { version: string; platform: string; sha256: string; minVersion: string | null; size: number }
export interface Registration { consumerId: string; url: string; command: string; expiresAt: string }
/** Lot T1 — a deployment covering a domain (its attachment, domainId): read-only. */
export interface DomainCoverage { deploymentId: string; names: string[]; lastInstalledAt: string | null; lastError: string | null; agent: { id: string; name: string; health: AgentHealth }; backend: { id: string; name: string } | null }
export type PassthroughBlocker = 'NO_INSTANCE' | 'NOT_HTTP' | 'NO_TLS' | 'WILDCARD_HOST' | 'PATH_PREFIX' | 'HOST_SHARED' | 'WAF' | 'NO_AGENT' | 'NO_HTTPS_JUNCTION' | 'MASTER_ON_DISPATCHER' | 'STANDALONE_DISPATCHER';
export interface PassthroughState { tlsPassthrough: boolean; blockers: PassthroughBlocker[] }
export interface ServiceAgent { deploymentId: string; names: string[]; lastNotAfter: string | null; agent: { id: string; name: string; version: string | null; health: AgentHealth } }

export const agentApi = {
  list: (): Promise<Agent[]> => api.get('/agent/agents').then((r) => r.data),
  get: (id: string): Promise<Agent> => api.get(`/agent/agents/${id}`).then((r) => r.data),
  releases: (): Promise<Release[]> => api.get('/agent/releases').then((r) => r.data),
  register: (backendId: string): Promise<Registration> => api.post(`/agent/backends/${backendId}/registration`).then((r) => r.data),
  update: (id: string, version: string) => api.post(`/agent/agents/${id}/update`, { version }),
  revoke: (id: string) => api.post(`/agent/agents/${id}/revoke`),
  // Lot UI-4b — the perimeter and the deployments (admin)
  setDomains: (id: string, domainIds: string[]): Promise<{ ok: true; outOfPerimeter: string[] }> => api.put(`/agent/agents/${id}/domains`, { domainIds }).then((r) => r.data),
  createDeployment: (id: string, d: DeploymentInput): Promise<AgentDeployment> => api.post(`/agent/agents/${id}/deployments`, d).then((r) => r.data),
  updateDeployment: (id: string, depId: string, d: DeploymentInput): Promise<AgentDeployment> => api.put(`/agent/agents/${id}/deployments/${depId}`, d).then((r) => r.data),
  deleteDeployment: (id: string, depId: string) => api.delete(`/agent/agents/${id}/deployments/${depId}`),
  forService: (serviceId: string): Promise<ServiceAgent[]> => api.get(`/agent/services/${serviceId}`).then((r) => r.data),
  /** Lot T1 — every domain's covering deployments, by domain id (admin). */
  /** Lot passthrough: a host's flag and what the matrix says (blockers by name); set (409 PASSTHROUGH_BLOCKED) or clear. */
  passthrough: (routeId: string): Promise<PassthroughState> => api.get(`/agent/routes/${routeId}/passthrough`).then((r) => r.data),
  setPassthrough: (routeId: string, enabled: boolean): Promise<{ id: string; tlsPassthrough: boolean }> => api.put(`/agent/routes/${routeId}/passthrough`, { enabled }).then((r) => r.data),
  coverage: (): Promise<Record<string, DomainCoverage[]>> => api.get('/agent/domain-coverage').then((r) => r.data),
};

/** Releases above the running version, for this agent's platform (the update button only offers those). */
export function updatableTo(agent: Agent, releases: Release[]): string[] {
  const cmp = (a: string, b: string) => {
    const [x, px] = a.split('-', 2); const [y, py] = b.split('-', 2);
    const xs = x.split('.').map(Number); const ys = y.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (xs[i] !== ys[i]) return xs[i] - ys[i];
    if (px === py) return 0;
    if (!px) return 1;
    if (!py) return -1;
    return px < py ? -1 : 1;
  };
  return releases.filter((r) => r.platform === agent.agentPlatform && (!agent.agentVersion || cmp(r.version, agent.agentVersion) > 0)).map((r) => r.version);
}

export const HEALTH_STYLE: Record<AgentHealth, string> = {
  healthy: 'badge-success', degraded: 'badge-warning', offline: 'bg-surface-tertiary text-content-secondary', revoked: 'badge-danger',
};
