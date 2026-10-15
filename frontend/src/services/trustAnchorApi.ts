// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 3 — trust anchors (private CA / pinned certificate) backends are verified against. Re-exported by api.ts. */
import api from './httpClient';
import type { TrustAnchor } from '../types/models';

export const trustAnchorApi = {
  list: () => api.get<TrustAnchor[]>('/trust-anchors').then((r) => r.data),
  create: (data: { name: string; kind: 'CA' | 'PIN'; pem: string }) => api.post<TrustAnchor>('/trust-anchors', data).then((r) => r.data),
  remove: (id: string) => api.delete(`/trust-anchors/${id}`),
};
