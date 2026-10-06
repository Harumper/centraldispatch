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
  machineCount: number;
  rangeLocked: boolean;
}

export type MachineStatus = 'PENDING' | 'ACTIVE' | 'REVOKED';
/** A machine outside the local network, as the API exposes it (never its key). */
export interface Machine {
  id: string;
  name: string;
  meshIp: string;
  status: MachineStatus;
  certFingerprint: string;
  certExpiresAt: string;
  platform: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  _count?: { backends?: number };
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

export const machinesApi = {
  list: (): Promise<Machine[]> => api.get('/vpn/machines').then((r) => r.data),
  /** The command carries the machine's private key: shown once, never fetchable again. */
  enroll: (name: string): Promise<{ machine: Machine; command: string }> => api.post('/vpn/machines', { name }).then((r) => r.data),
  check: (id: string): Promise<Machine> => api.post(`/vpn/machines/${id}/check`).then((r) => r.data),
  revoke: (id: string): Promise<{ machine: Machine; uninstallCommand: string }> => api.post(`/vpn/machines/${id}/revoke`).then((r) => r.data),
  remove: (id: string): Promise<void> => api.delete(`/vpn/machines/${id}`).then(() => undefined),
};

export interface OffLanTest {
  machine: { name: string; meshIp: string; status: MachineStatus; joined: boolean };
  port: { number: number; responds: boolean; responseTimeMs: number | null };
  reachable: boolean;
}

/** Off-LAN backends: host = the machine's VPN address, set by the server (never typed). */
export const offlanApi = {
  test: (meshNodeId: string, port: number): Promise<OffLanTest> => api.post('/vpn/backends/test', { meshNodeId, port }).then((r) => r.data),
  create: (body: { meshNodeId: string; name: string; description?: string | null; tags?: string[] }): Promise<{ id: string }> =>
    api.post('/vpn/backends', body).then((r) => r.data),
};
