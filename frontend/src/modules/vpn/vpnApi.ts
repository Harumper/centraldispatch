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
