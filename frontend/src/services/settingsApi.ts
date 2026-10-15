// SPDX-License-Identifier: AGPL-3.0-or-later
/** Application settings endpoints, split out of api.ts (300-line rule). Same calls, re-exported by api.ts. */
import api from './httpClient';

export const settingsApi = {
  getSettings: () => api.get('/settings'),
  updateSettings: (data: Record<string, unknown>) => api.put('/settings', data),
  updateAcmeEmail: (email: string) => api.patch('/settings/acme-email', { email }),
  getAcmeStatus: () => api.get('/settings/acme-status'),
};
