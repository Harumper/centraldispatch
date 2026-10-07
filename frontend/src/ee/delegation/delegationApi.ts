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
