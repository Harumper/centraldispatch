// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4c — the Master HA state (/api/master-ha), read only, and the explicit edge recreate (admin). */
import api from '../../services/httpClient';

export interface HaReplica { name: string; server: string; state: string; edge: string[] }
export interface HaStandby { id: string; name: string; online: boolean; revoked: boolean; agentVersion: string | null; host: string | null; lastSeenAt: string | null; lastSyncAt: string | null; lastError: string | null }
export interface HaMaster { id: string; name: string; containerName: string; edge: { name: string; state: string; drift: string | null }; replicas: HaReplica[]; standby: HaStandby[] }
export interface HaStatus { active: boolean; masterTlsSource: string; masterReplicas: number; edgeSubnet: string | null; rolling: { master: string; startedAt: string; step: string } | null; masters: HaMaster[] }

export const haApi = {
  status: (): Promise<HaStatus> => api.get('/master-ha/status').then((r) => r.data),
  edgeRecreate: (masterId: string): Promise<HaStatus> => api.post('/master-ha/edge-recreate', { masterId }).then((r) => r.data),
  /** Lot R2: revoke a standby host (admin): its identity, its agent channel cut. */
  revokeStandby: (id: string): Promise<{ ok: true }> => api.post(`/master-ha/standby/${id}/revoke`).then((r) => r.data),
};

/** A replica is serving when the edge sees it UP (and its container runs). */
export const replicaUp = (r: HaReplica): boolean => r.state === 'running' && r.edge.some((s) => s.startsWith('UP'));
