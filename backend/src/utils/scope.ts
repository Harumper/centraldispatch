// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — the ONE perimeter helper. Every endpoint opened to a CLIENT or to a scoped
 * VIEWER / OPERATOR filters through here, server-side. A scope is the list of Traefik instances
 * granted to the account (UserInstanceGrant); for every other account it is null and every
 * fragment is `{}`, so the core behaves exactly as before.
 *
 * Exclusivity: a service is in scope only if ALL its routes are (and it has at least one);
 * a backend only if ALL the services using it are (and it has at least one). Anything shared
 * with another perimeter is invisible. Out-of-scope ids answer 404, like a missing id.
 */
import type { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { accessFor } from '../middleware/roleAuth.js';
import type { SessionUser } from '../types/api.js';
import { delegationHooks } from '../eeRegistry.js';

/**
 * `ownerId` (scoped staff only): a service without routes / a backend without services is in the
 * perimeter of the account that created it (createdById) — so a two-step creation can attach it.
 * `grantee` (P1 v2, a scoped OPERATOR only): its backends are the ones GRANTED to it (utils/backendGrants.ts), not
 * the ones derived by exclusivity — services, routes and domains still derive from its granted instances.
 */
export interface Scope { instanceIds: string[]; ownerId?: string; grantee?: string }
export type ScopeType = 'instance' | 'domain' | 'route' | 'service' | 'backend';

/**
 * Granted instances of a CLIENT or a scoped VIEWER / OPERATOR (from the delegation module), null
 * for any other account (global access). Without DB id or without the module: nothing (fail-closed).
 */
export async function resolveScope(req: object, user: SessionUser): Promise<Scope | null> {
  const { role, scoped } = await accessFor(req, user);
  if (role !== 'CLIENT' && !scoped) return null;
  const hooks = delegationHooks();
  if (!user?.dbUserId || !hooks) return { instanceIds: [] };
  const instanceIds = await hooks.grantedInstances(user);
  if (role === 'CLIENT') return { instanceIds };
  return role === 'OPERATOR' ? { instanceIds, ownerId: user.dbUserId, grantee: user.dbUserId } : { instanceIds, ownerId: user.dbUserId };
}

interface ScopedReq { session?: { user?: SessionUser }; scope?: Promise<Scope | null>; scopeVisible?: Partial<Record<'service' | 'backend', Promise<Set<string>>>> }

/** Scope of the request's user, resolved once per request (never cached across requests). */
export function scopeFor(req: object): Promise<Scope | null> {
  const r = req as ScopedReq;
  const user = r.session?.user;
  if (!user) return Promise.resolve(null);
  return (r.scope ??= resolveScope(req, user));
}

const routeIn = (s: Scope): Prisma.RouteWhereInput => ({ domain: { traefikId: { in: s.instanceIds } } });
const exclusiveService = (s: Scope): Prisma.ServiceWhereInput => ({ routes: { some: routeIn(s), every: routeIn(s) } });
const serviceIn = (s: Scope): Prisma.ServiceWhereInput => (s.ownerId
  ? { OR: [exclusiveService(s), { routes: { none: {} }, createdById: s.ownerId }] }
  : exclusiveService(s));
const backendIn = (s: Scope): Prisma.BackendWhereInput => {
  if (s.grantee) return { accessGrants: { some: { userId: s.grantee } } }; // P1 v2: a scoped operator's backends = its grants
  const exclusive: Prisma.BackendWhereInput = { services: { some: { service: serviceIn(s) }, every: { service: serviceIn(s) } } };
  return s.ownerId ? { OR: [exclusive, { services: { none: {} }, createdById: s.ownerId }] } : exclusive;
};

/** Prisma where-fragments; `{}` (no effect) when scope is null. */
export const scopeWhere = {
  instance: (s: Scope | null): Prisma.TraefikInstanceWhereInput => (s ? { id: { in: s.instanceIds } } : {}),
  domain: (s: Scope | null): Prisma.DomainWhereInput => (s ? { traefikId: { in: s.instanceIds } } : {}),
  route: (s: Scope | null): Prisma.RouteWhereInput => (s ? routeIn(s) : {}),
  service: (s: Scope | null): Prisma.ServiceWhereInput => (s ? serviceIn(s) : {}),
  backend: (s: Scope | null): Prisma.BackendWhereInput => (s ? backendIn(s) : {}),
  /**
   * Observation (logs, stats, metrics, WAF): a granted instance that is NEVER a Master — a Master
   * aggregates every client's traffic, so even a (mis)granted one stays off-limits to a client.
   */
  observableInstance: (s: Scope | null): Prisma.TraefikInstanceWhereInput => (s ? { id: { in: s.instanceIds }, role: { not: 'MASTER' } } : {}),
};

/** Combine a handler's own filter with the perimeter (AND, so a query param can never widen it). */
export function withScope<W extends object>(where: W, fragment: object): W {
  return Object.keys(fragment).length === 0 ? where : ({ AND: [where, fragment] } as unknown as W);
}

export class OutOfScopeError extends Error {
  readonly status = 404;
  constructor(readonly type: ScopeType) { super(`${type} not found`); }
}

async function countInScope(s: Scope, type: ScopeType, id: string): Promise<number> {
  switch (type) {
    case 'instance': return prisma.traefikInstance.count({ where: withScope({ id }, scopeWhere.instance(s)) });
    case 'domain': return prisma.domain.count({ where: withScope({ id }, scopeWhere.domain(s)) });
    case 'route': return prisma.route.count({ where: withScope({ id }, scopeWhere.route(s)) });
    case 'service': return prisma.service.count({ where: withScope({ id }, scopeWhere.service(s)) });
    case 'backend': return prisma.backend.count({ where: withScope({ id }, scopeWhere.backend(s)) });
  }
}

/** True when `id` is inside the scope (exclusive for services and backends). */
export async function isInScope(scope: Scope, type: ScopeType, id: string): Promise<boolean> {
  return (await countInScope(scope, type, id)) > 0;
}

/** Throws OutOfScopeError (→ 404, same answer as a missing id) when `id` is outside the scope. */
export async function assertInScope(scope: Scope | null, type: ScopeType, id: string): Promise<void> {
  if (!scope) return;
  if ((await countInScope(scope, type, id)) === 0) throw new OutOfScopeError(type);
}

/** Ids of the services / backends visible to the request's scope (for filtering nested includes). */
export function visibleIds(req: object, scope: Scope, type: 'service' | 'backend'): Promise<Set<string>> {
  const r = req as ScopedReq;
  r.scopeVisible ??= {};
  return (r.scopeVisible[type] ??= (type === 'service'
    ? prisma.service.findMany({ where: scopeWhere.service(scope), select: { id: true } })
    : prisma.backend.findMany({ where: scopeWhere.backend(scope), select: { id: true } })
  ).then((rows) => new Set(rows.map((x) => x.id))));
}
