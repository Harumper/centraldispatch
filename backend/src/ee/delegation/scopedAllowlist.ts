// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — what a SCOPED viewer / operator (granted containers) may reach, by capability.
 * Same fail-closed rule as the client allow-list: a route listed nowhere is refused (403), so a
 * new or forgotten endpoint is never exposed. The route-inventory test forces every mounted route
 * into exactly one capability or into fixtures/scopedDeniedRoutes.json.
 *
 *  - self:   own session / profile / preferences — every scoped account;
 *  - read:   perimeter-filtered reads (utils/scope.ts) — every scoped account;
 *  - agent: OPERATOR only — a backend's cert agent under the 1:1 rule (lot T6b: ee/agent/agentGuards.ts, FIRST in each
 *    chain; reads filtered to the agents it may manage);
 *  - write / deploy / delete: OPERATOR only. Each runs a perimeter guard BEFORE the handler
 *    (middleware/scopeGuards.ts on the `:id`, scopeBodyGuards.ts on what a creation references).
 *    `delete` entries vouch for the one `*:delete` permission the OPERATOR role lacks globally:
 *    unlocked by the perimeter (exclusive resources only), never for an instance.
 * Never here: users, delegation, settings, DNS / credentials, raw Traefik config, a container's
 * wiring (instance PUT, entry points, parent), creating or deleting an instance, global actions.
 */
import { CLIENT_ALLOWLIST, type AllowEntry } from './clientAllowlist.js';

export type Capability = 'self' | 'read' | 'write' | 'deploy' | 'delete' | 'agent';
export interface ScopedEntry extends AllowEntry { cap: Capability }

const self = (method: AllowEntry['method'], path: string, why: string): ScopedEntry => ({ method, path, why, cap: 'self' });
const isPersonal = (path: string) => /^\/api\/(auth|users\/me)(\/|$)/.test(path) || path === '/api/setup/status' || path === '/api/health';
/**
 * The client's personal entries and reads are a scoped account's too (same filtering, same guards).
 * Its `perm` vouchers are dropped: a scoped account holds its role's permissions. Its operations
 * (restart, recreate, health) are listed below with the operator's other deploy actions.
 */
const fromClient: ScopedEntry[] = CLIENT_ALLOWLIST
  .filter((e) => e.method === 'GET' || isPersonal(e.path))
  .map((e): ScopedEntry => ({ method: e.method, path: e.path, why: e.why, cap: isPersonal(e.path) ? 'self' : 'read' }));

export const SCOPED_ALLOWLIST: ScopedEntry[] = [
  ...fromClient,
  self('GET', '/api/system/preferences', 'own UI preferences'),
  self('PUT', '/api/system/preferences', 'own UI preferences'),
  { method: 'GET', path: '/api/middlewares/presets', why: 'global middleware templates (route form)', cap: 'read' },
  { method: 'GET', path: '/api/middlewares/presets/:name', why: 'global middleware template', cap: 'read' },
  { method: 'GET', path: '/api/traefik/waf/exclusion-presets', why: 'static WAF exclusion presets', cap: 'read' },
  { method: 'POST', path: '/api/backends/:id/check', why: 'reachability of a backend in scope (scopedBackend)', cap: 'read' },
  // write — creations check what they reference, edits the `:id` first
  { method: 'POST', path: '/api/domains', why: 'domain on a granted container (scopedDomainCreate)', cap: 'write' },
  { method: 'PUT', path: '/api/domains/:id', why: 'domain in scope (scopedDomain + scopedDomainUpdate)', cap: 'write' },
  { method: 'PATCH', path: '/api/domains/:id/position', why: 'domain in scope (scopedDomain)', cap: 'write' },
  { method: 'PATCH', path: '/api/domains/:id/assign', why: 'between granted containers (scopedDomain + scopedDomainAssign)', cap: 'write' },
  { method: 'POST', path: '/api/routes', why: 'route on a domain in scope (scopedRouteCreate)', cap: 'write' },
  { method: 'POST', path: '/api/routes/bulk', why: 'routes on a domain in scope (scopedRouteBulk)', cap: 'write' },
  { method: 'PUT', path: '/api/routes/:id', why: 'route in scope (scopedRoute + scopedRouteUpdate)', cap: 'write' },
  { method: 'PATCH', path: '/api/routes/:id/toggle', why: 'route in scope (scopedRoute)', cap: 'write' },
  { method: 'POST', path: '/api/services', why: 'service with backends in scope (scopedServiceBackends)', cap: 'write' },
  { method: 'PUT', path: '/api/services/:id', why: 'exclusive service (scopedService + scopedServiceBackends)', cap: 'write' },
  { method: 'PATCH', path: '/api/services/:id/position', why: 'exclusive service (scopedService)', cap: 'write' },
  { method: 'POST', path: '/api/services/:id/restore', why: 'exclusive archived service (scopedService)', cap: 'write' },
  { method: 'POST', path: '/api/services/:id/backends', why: 'attach to an exclusive service (scopedService + scopedBackendAttach)', cap: 'write' },
  { method: 'PUT', path: '/api/services/:id/backends/:junctionId', why: 'junction of an exclusive service (scopedService)', cap: 'write' },
  { method: 'POST', path: '/api/backends', why: 'backend, never another perimeter\'s host (scopedBackendCreate)', cap: 'write' },
  { method: 'PUT', path: '/api/backends/:id', why: 'exclusive backend (scopedBackend)', cap: 'write' },
  { method: 'PATCH', path: '/api/traefik/instances/:id/waf/settings', why: 'own dispatcher WAF (operableInstance)', cap: 'write' },
  { method: 'PUT', path: '/api/traefik/instances/:id/waf/exclusions', why: 'own dispatcher WAF (operableInstance)', cap: 'write' },
  { method: 'GET', path: '/api/domains/:id/waf', why: 'brique 4: the WAF of an in-scope domain (scopedDomain)', cap: 'read' },
  { method: 'PUT', path: '/api/domains/:id/waf', why: 'brique 4: the WAF of an in-scope domain — the right the dispatcher-level WAF gave (scopedDomain)', cap: 'write' },
  // deploy — operations on an own, non-Master container / service
  ...['generate-config', 'deploy', 'stop', 'start', 'restart', 'recreate', 'update', 'apply', 'waf/deploy', 'waf/redeploy']
    .map((op): ScopedEntry => ({ method: 'POST', path: `/api/traefik/instances/:id/${op}`, why: `${op} own container (operableInstance)`, cap: 'deploy' })),
  { method: 'PATCH', path: '/api/traefik/instances/:id/mark-dirty', why: 'own container (operableInstance)', cap: 'deploy' },
  { method: 'POST', path: '/api/services/:id/health', why: 'health-check of an exclusive service (operableService)', cap: 'deploy' },
  { method: 'POST', path: '/api/services/:id/backends/health', why: 'junction health of an exclusive service (scopedService)', cap: 'deploy' },
  { method: 'POST', path: '/api/services/:id/tls-probe', why: 'backend TLS probe of an exclusive service — a read-only measure, same SSRF guard (scopedService)', cap: 'deploy' },
  // agent — lot T6b: the 1:1 rule (agentGuards: agentReader / agentByBackend / agentById / agentByRoute first)
  ...([
    ['GET', '/api/agent/agents', 'its agents only (agentReader + filter)'], ['GET', '/api/agent/agents/:id', 'its agent (agentById)'],
    ['GET', '/api/agent/releases', 'signed releases (agentReader)'], ['GET', '/api/agent/domain-coverage', 'its domains\' coverage, its agents only (agentReader + filter)'],
    ['GET', '/api/agent/domain-coverage/:domainId', 'the same, one domain (agentReader + filter)'],
    ['POST', '/api/agent/backends/:backendId/registration', 'enroll the agent of its exclusive backend (agentByBackend)'],
    ['PUT', '/api/agent/agents/:id/domains', 'its agent\'s perimeter, its domains only (agentById + scopedPerimeterBody)'],
    ['POST', '/api/agent/agents/:id/revoke', 'its agent (agentById)'], ['POST', '/api/agent/agents/:id/update', 'its agent (agentById)'],
    ['POST', '/api/agent/agents/:id/deployments', 'its agent, a domain of its own (agentById + scopedDeploymentBody)'],
    ['PUT', '/api/agent/agents/:id/deployments/:depId', 'the same (agentById + scopedDeploymentBody)'], ['DELETE', '/api/agent/agents/:id/deployments/:depId', 'its agent (agentById)'],
    ['GET', '/api/agent/routes/:routeId/passthrough', 'a host of its domain, its agent (agentByRoute)'], ['PUT', '/api/agent/routes/:routeId/passthrough', 'the same (agentByRoute)'],
  ] as const).map(([method, path, why]): ScopedEntry => ({ method, path, why, cap: 'agent' })),
  // delete — in scope and exclusive only; the cascade spares anything shared (utils/scopeCascade.ts)
  { method: 'DELETE', path: '/api/domains/:id', why: 'domain in scope + exclusive subtree (scopedDomain)', cap: 'delete', perm: 'domains:delete' },
  { method: 'DELETE', path: '/api/routes/:id', why: 'route in scope (scopedRoute)', cap: 'delete', perm: 'routes:delete' },
  { method: 'DELETE', path: '/api/services/:id', why: 'exclusive service, archive or purge (scopedService)', cap: 'delete', perm: 'services:delete' },
  { method: 'DELETE', path: '/api/services/:id/backends/:junctionId', why: 'detach from an exclusive service (scopedService)', cap: 'delete', perm: 'services:delete' },
  { method: 'DELETE', path: '/api/backends/:id', why: 'exclusive / own unused backend (scopedBackend)', cap: 'delete', perm: 'backends:delete' },
];

const VIEWER_CAPS: Capability[] = ['self', 'read'];
const OPERATOR_CAPS: Capability[] = ['self', 'read', 'write', 'deploy', 'delete', 'agent'];

/** The entries a scoped account of this role may reach — none for any other role (fail-closed). */
export function scopedAllowlistFor(role: string | null): ScopedEntry[] {
  const caps = role === 'OPERATOR' ? OPERATOR_CAPS : role === 'VIEWER' ? VIEWER_CAPS : [];
  return SCOPED_ALLOWLIST.filter((e) => caps.includes(e.cap));
}
