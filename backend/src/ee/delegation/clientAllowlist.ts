// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — the CLIENT allow-list (what a client account may reach; everything else is refused by
 * the gate, clientGate.ts). Its own module so the scoped allow-list can derive from it without an
 * import cycle through the gate.
 */
/**
 * `perm`: the single permission this entry vouches for, when the handler itself calls
 * requirePermission (a CLIENT holds no global permission; it passes that one check on that route only).
 */
export interface AllowEntry { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; why: string; perm?: string }

/** D0: personal endpoints. D1: scoped reads (utils/scope.ts). D2: observation, D3: operations — own non-Master instances / own services. */
export const CLIENT_ALLOWLIST: AllowEntry[] = [
  { method: 'GET', path: '/api/auth/check', why: 'session probe' },
  { method: 'GET', path: '/api/auth/me', why: 'own identity' },
  { method: 'POST', path: '/api/auth/logout', why: 'sign out' },
  { method: 'GET', path: '/api/users/me', why: 'own profile' },
  { method: 'POST', path: '/api/users/me/password', why: 'own password' },
  { method: 'POST', path: '/api/users/me/onboarding-done', why: 'own onboarding flag' },
  { method: 'POST', path: '/api/users/me/checklist-hidden', why: 'own checklist flag' },
  { method: 'GET', path: '/api/setup/status', why: 'public app status' },
  { method: 'GET', path: '/api/health', why: 'D4 public health probe (canvas Internet latency) — no data' },
  { method: 'GET', path: '/api/traefik/instances', why: 'D1 granted instances + parent silhouette' },
  { method: 'GET', path: '/api/traefik/instances/:id', why: 'D1 granted instance' },
  { method: 'GET', path: '/api/domains', why: 'D1 domains of granted instances' },
  { method: 'GET', path: '/api/domains/:id', why: 'D1 domain in scope' },
  { method: 'GET', path: '/api/routes', why: 'D1 routes in scope' },
  { method: 'GET', path: '/api/routes/:id', why: 'D1 route in scope' },
  { method: 'GET', path: '/api/services', why: 'D1 exclusive services' },
  { method: 'GET', path: '/api/services/archived', why: 'D1 exclusive archived services' },
  { method: 'GET', path: '/api/services/:id', why: 'D1 exclusive service' },
  { method: 'GET', path: '/api/backends', why: 'D1 exclusive backends', perm: 'backends:read' },
  { method: 'GET', path: '/api/backends/:id', why: 'D1 exclusive backend', perm: 'backends:read' },
  { method: 'GET', path: '/api/certificates/domain/:domainId/live', why: 'D1 live cert of a domain in scope' },
  { method: 'GET', path: '/api/traefik/instances/:id/logs', why: 'D2 own container logs (observableInstance)' },
  { method: 'GET', path: '/api/traefik/instances/:id/logs/stream', why: 'D2 own container log stream (observableInstance)' },
  { method: 'GET', path: '/api/traefik/instances/:id/stats', why: 'D2 own container stats (observableInstance)', perm: 'traefik:read' },
  { method: 'GET', path: '/api/traefik/instances/:id/metrics', why: 'D2 own instance Traefik metrics (observableInstance)', perm: 'traefik:read' },
  { method: 'GET', path: '/api/traefik/instances/:id/waf/status', why: 'D2 own dispatcher WAF status (observableInstance)' },
  { method: 'GET', path: '/api/traefik/instances/:id/waf/logs', why: 'D2 own dispatcher WAF logs (observableInstance)' },
  { method: 'GET', path: '/api/traefik/instances/:id/waf/exclusions', why: 'D2 own dispatcher WAF exclusions, read (observableInstance)' },
  { method: 'GET', path: '/api/traefik/instances/:id/entrypoints', why: 'D2 own instance entry points (observableInstance)' },
  { method: 'GET', path: '/api/certificates/domain/:domainId/acme-logs', why: 'D2 ACME lines of a domain in scope, strictly filtered' },
  { method: 'GET', path: '/api/traefik/instances/:id/version', why: 'D4 own container version + recreate-required badge (observableInstance)' },
  { method: 'GET', path: '/api/traefik/instances/:id/edge-metrics', why: 'D4 Master hops of own dispatcher, isolated server-side (observableInstance)', perm: 'traefik:read' },
  { method: 'POST', path: '/api/traefik/instances/:id/restart', why: 'D3 restart own container (operableInstance first)', perm: 'traefik:deploy' },
  { method: 'POST', path: '/api/traefik/instances/:id/recreate', why: 'D3 recreate own container (operableInstance first)', perm: 'traefik:deploy' },
  { method: 'POST', path: '/api/services/:id/health', why: 'D3 health-check of an own service (operableService first)', perm: 'services:write' },
];
