// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — the FAIL-CLOSED gate. Mounted once, before every API route. A CLIENT session
 * may only reach the endpoints listed in CLIENT_ALLOWLIST; everything else is 403 by default,
 * so a forgotten or new endpoint is refused, never exposed. Other roles pass untouched.
 * The role is read from the database (same lookup as requirePermission), never trusted from
 * the session cookie. With DELEGATION_ENABLED off, a CLIENT is refused everywhere.
 *
 * Opening an endpoint to clients (D1+) = adding it here AND making it filter by the client's
 * perimeter, with its BOLA tests. The route-inventory test forces that decision for every route.
 */
import type { Request, Response, NextFunction } from 'express';
import { accessFor } from '../../middleware/roleAuth.js';
import { isDelegationEnabled } from '../../utils/features.js';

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Pattern match: literal segments, `:param` = one UUID segment. Ids are UUIDs, and a UUID-only
 * param keeps `/api/domains/:id` from also opening a literal sibling such as `/api/domains/unassigned`.
 */
export function pathMatches(pattern: string, path: string): boolean {
  const norm = (p: string) => p.replace(/\/+$/, '').split('/');
  const a = norm(pattern); const b = norm(path);
  return a.length === b.length && a.every((seg, i) => (seg.startsWith(':') ? UUID.test(b[i]) : seg === b[i]));
}

export function findClientEntry(method: string, path: string, allowlist: AllowEntry[] = CLIENT_ALLOWLIST): AllowEntry | undefined {
  const m = method === 'HEAD' ? 'GET' : method;
  return allowlist.find((e) => e.method === m && pathMatches(e.path, path));
}

export function isClientAllowed(method: string, path: string, allowlist: AllowEntry[] = CLIENT_ALLOWLIST): boolean {
  return findClientEntry(method, path, allowlist) !== undefined;
}

export async function clientGate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.session?.user;
  if (!user || req.method === 'OPTIONS') return next(); // no session: the routes' own auth applies
  try {
    const { role } = await accessFor(req, user); // DB lookup, shared with requirePermission for this request
    if (role !== 'CLIENT') return next();
    if (!isDelegationEnabled()) {
      res.status(403).json({ error: 'Delegation is disabled on this server', code: 'DELEGATION_DISABLED' });
      return;
    }
    const entry = findClientEntry(req.method, req.path);
    if (entry) {
      (req as { clientPermission?: string }).clientPermission = entry.perm; // read by requirePermission
      return next();
    }
    res.status(403).json({ error: 'Not available to client accounts', code: 'CLIENT_FORBIDDEN' });
  } catch (error) {
    console.error('[Delegation] Gate check failed:', (error as Error).message);
    res.status(500).json({ error: 'Access check failed' }); // never fall through on error
  }
}
