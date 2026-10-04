// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Admin Keycloak endpoints (K2/K3), on the shared axios instance of services/api.ts
 * (same base URL, interceptors and error handling — split out only for the 300-line cap).
 */
import api from './api';

export interface KeycloakCheck {
  id: 'variables' | 'reachable' | 'realm' | 'client' | 'redirectUri' | 'emailVerified';
  status: 'ok' | 'warning' | 'fail';
  detail: string;
  value?: string;
  source?: string;
}

export interface KeycloakGuideConfig {
  enabled: boolean;
  url: string | null;
  realm: string | null;
  clientId: string | null;
  secretSet: boolean;
  redirectUri: string;
  redirectUriSource: string;
  frontendUrl: string;
  webOrigin: string;
}

export const keycloakAdminApi = {
  /** Admin: known Keycloak config values for the prefilled guide (no Keycloak call, no secret). */
  config: (): Promise<KeycloakGuideConfig> => api.get('/auth/keycloak/config').then((r) => r.data),
  /** Admin, on demand: server-side Keycloak diagnostic, one { status, detail } per point. */
  diagnose: (): Promise<{ checks: KeycloakCheck[] }> => api.post('/auth/keycloak/diagnose').then((r) => r.data),
};
