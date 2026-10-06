// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN module (opt-in) — /api/vpn exists only when the server runs with VPN_ENABLED=true. */
import api from '../../services/httpClient';

export type VpnContainerState = 'running' | 'stopped' | 'absent';

export interface VpnView {
  cidr: string;
  publicEndpoint: string | null;
  suggestedEndpoint: string | null;
  initialized: boolean;
  caExpiresAt: string | null;
  nodeAddress: string | null;
  nodeExpiresAt: string | null;
  listenPort: number;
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
  save: (body: { cidr: string; publicEndpoint: string | null }): Promise<VpnView> => api.put('/vpn', body).then((r) => r.data),
  preflight: (cidr: string): Promise<VpnPreflight> => api.post('/vpn/preflight', { cidr }).then((r) => r.data),
  reload: (): Promise<VpnView> => api.post('/vpn/reload').then((r) => r.data),
};

/** Remote backends — the machine behind one is internal; everything goes through /api/vpn/backends. */
export type VpnState = 'PENDING' | 'ACTIVE' | 'REVOKED';

export interface RemoteState {
  backendId: string;
  state: VpnState;
  meshIp: string;
  lastSeenAt: string | null;
  certExpiresAt: string;
  revokedAt: string | null;
}

export interface RemotePortTest {
  state: VpnState;
  joined: boolean;
  port: { number: number; responds: boolean; responseTimeMs: number | null };
  reachable: boolean;
}

export interface BlockingService { id: string; name: string; archived: boolean }

export const remoteApi = {
  /** Creates the backend (pending) and returns the copy-once command (machine private key). */
  enroll: (body: { name: string; description?: string | null }): Promise<{ backend: { id: string; name: string; host: string }; command: string }> =>
    api.post('/vpn/backends', body).then((r) => r.data),
  state: (id: string): Promise<RemoteState> => api.get(`/vpn/backends/${id}`).then((r) => r.data),
  check: (id: string): Promise<RemoteState> => api.post(`/vpn/backends/${id}/check`).then((r) => r.data),
  test: (id: string, port: number): Promise<RemotePortTest> => api.post(`/vpn/backends/${id}/test`, { port }).then((r) => r.data),
  cut: (id: string): Promise<RemoteState> => api.post(`/vpn/backends/${id}/cut`).then((r) => r.data),
  remove: (id: string): Promise<void> => api.delete(`/vpn/backends/${id}`).then(() => undefined),
};
