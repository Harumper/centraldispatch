// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN module (opt-in) — /api/vpn exists only when the server runs with VPN_ENABLED=true. */
import api from '../../services/httpClient';

export type VpnContainerState = 'running' | 'stopped' | 'absent';

export interface VpnView {
  cidr: string;
  /** Public NAME the machines dial (settings). The port is infra: publicPort, below (.env). */
  publicHost: string | null;
  /** A DEDICATED vpn.<zone> name on this server's zone — a DNS record to create (DNS only). */
  suggestedHost: string | null;
  suggestionSource: 'host' | 'hub' | 'master' | null;
  hostAlternatives: string[];
  initialized: boolean;
  caExpiresAt: string | null;
  nodeAddress: string | null;
  nodeExpiresAt: string | null;
  /** VPN_LISTEN_PORT (.env): the UDP port the VPN node listens on. */
  listenPort: number;
  /** VPN_PUBLIC_PORT (.env, default = listenPort): the port the machines dial. */
  publicPort: number;
  container: VpnContainerState;
  interfaceUp: boolean | null;
  remoteBackendCount: number;
  rangeLocked: boolean;
}

export type VpnRangeProblem = 'malformed' | 'prefix' | 'notPrivate' | 'cgnat' | null;
export interface VpnPreflight {
  valid: boolean;
  problem: VpnRangeProblem;
  conflicts: Array<{ source: 'host' | 'docker'; name: string; cidr: string }>;
  hostRoutesChecked: boolean;
}

export const vpnApi = {
  get: (): Promise<VpnView> => api.get('/vpn').then((r) => r.data),
  save: (body: { cidr: string; publicHost: string | null }): Promise<VpnView> => api.put('/vpn', body).then((r) => r.data),
  preflight: (cidr: string): Promise<VpnPreflight> => api.post('/vpn/preflight', { cidr }).then((r) => r.data),
  reload: (): Promise<VpnView> => api.post('/vpn/reload').then((r) => r.data),
  checkEndpoint: (host: string): Promise<EndpointCheck> => api.post('/vpn/endpoint-check', { host }).then((r) => r.data),
};

export type EndpointVerdict = 'ok' | 'mismatch' | 'proxied' | 'unresolved' | 'private' | 'unknownPublicIp';
export interface EndpointCheck {
  host: string;
  port: number;
  resolved: string[];
  publicIp: string | null;
  proxy: 'cloudflare' | null;
  verdict: EndpointVerdict;
}

/** Remote backends — the machine behind one is internal; everything goes through /api/vpn/backends. */
export type VpnState = 'PENDING' | 'ACTIVE' | 'REVOKED';

export interface RemoteState {
  backendId: string;
  state: VpnState;
  meshIp: string;
  lastSeenAt: string | null;
  /** Null until the machine has fetched its certificate (just-in-time enrollment). */
  certExpiresAt: string | null;
  revokedAt: string | null;
  enrollment: EnrollWindow | null;
  /** Latest throwaway-identity enrollment session (v2; null = none). */
  throwaway: ThrowawayView | null;
}

/** Server view of a throwaway session: used = the machine got its real cert; superseded = relaunched. */
export type ThrowawayStatus = 'PENDING' | 'USED' | 'EXPIRED' | 'SUPERSEDED';
export interface ThrowawayView { sessionId: string; status: ThrowawayStatus; expiresAt: string; pendingIp: string | null }

/** A just-in-time enrollment window (single use, 10 min). */
export interface EnrollWindow { status: 'PENDING' | 'USED' | 'EXPIRED'; expiresAt: string; usedAt: string | null }
/** What the admin pastes (short), the exact script the link serves (no secret in it), and when it stops working. */
export interface Enrollment { command: string; script: string; expiresAt: string }

/** Throwaway-identity enrollment (v2): the paste line, the readable script, until when it works. */
export interface ThrowawaySession { sessionId: string; pendingIp: string; expiresAt: string; command: string; script: string }

export interface RemotePortTest {
  state: VpnState;
  joined: boolean;
  port: { number: number; responds: boolean; responseTimeMs: number | null };
  reachable: boolean;
}

export interface BlockingService { id: string; name: string; archived: boolean }

export const remoteApi = {
  /** Creates the backend (pending); `enrollment: 'throwaway'` (the UI) opens no just-in-time link. */
  enroll: (body: { name: string; description?: string | null; enrollment?: 'link' | 'throwaway' }): Promise<{ backend: { id: string; name: string; host: string }; enrollment: Enrollment | null }> =>
    api.post('/vpn/backends', body).then((r) => r.data),
  /** A new window for a machine that has not joined (the previous link stops working). */
  relaunch: (id: string): Promise<Enrollment> => api.post(`/vpn/backends/${id}/enrollment`).then((r) => r.data),
  /** ADMIN: a new throwaway enrollment session (any previous one stops working). */
  throwaway: (id: string): Promise<ThrowawaySession> => api.post(`/vpn/backends/${id}/throwaway`).then((r) => r.data),
  state: (id: string): Promise<RemoteState> => api.get(`/vpn/backends/${id}`).then((r) => r.data),
  check: (id: string): Promise<RemoteState> => api.post(`/vpn/backends/${id}/check`).then((r) => r.data),
  test: (id: string, port: number): Promise<RemotePortTest> => api.post(`/vpn/backends/${id}/test`, { port }).then((r) => r.data),
  cut: (id: string): Promise<RemoteState> => api.post(`/vpn/backends/${id}/cut`).then((r) => r.data),
  remove: (id: string): Promise<void> => api.delete(`/vpn/backends/${id}`).then(() => undefined),
};
