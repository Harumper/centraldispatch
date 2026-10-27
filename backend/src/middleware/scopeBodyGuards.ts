// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — body guards for a scoped OPERATOR's creations and edits. A creation has no id to
 * check: what must be in the perimeter is every resource its body REFERENCES (the container a
 * domain is attached to, the domain of a route, the service and backends it links). Mounted after
 * validateBody (the body is the parsed one) and before the handler; no effect for unscoped accounts.
 *  - a reference outside the perimeter answers 404, like a missing id (no oracle);
 *  - attaching by host a backend that already exists outside the perimeter answers 409
 *    BACKEND_HOST_UNAVAILABLE (host is unique: the alternative would be sharing it silently), compared case-insensitively;
 *    so does a host with no backend row that a route URL outside the perimeter targets (G1);
 *  - every host a delegated account writes (create, attach, service list, route URL, EDIT) is an IPv4 literal checked by
 *    delegatedHost.ts (no name, no other perimeter's VPN machine, nothing of the CentralDispatch host);
 *  - the shared DNS / ACME credentials of a domain stay the admin's (403);
 *  - a route URL is a target, linked to a service or not (G2): one of its service's junctions, the same target as now, or
 *    a host under the rules above;
 *  - P1 v2, a scoped OPERATOR: a backend it uses must be GRANTED to it, in a mode that allows it (utils/backendGrants.ts —
 *    LOCKED: never attached / never a route URL / its junctions kept as they are; ports within the range), and a NEW host
 *    needs its canCreateBackends flag (403 BACKEND_CREATE_FORBIDDEN), re-pointing a backend's host included (G3) — on top
 *    of the host floor above, which is unchanged.
 */
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import prisma from '../config/database.js';
import { scopeFor, scopeWhere, withScope, isInScope, type Scope } from '../utils/scope.js';
import { delegatedHostRefusal } from './delegatedHost.js';
import { grantOf, useRefusal, mayCreateBackends, BACKEND_CREATE_FORBIDDEN } from '../utils/backendGrants.js';

type Body = Record<string, unknown>;
interface Refusal { status: number; error: string; code?: string }
type Check = (scope: Scope, body: Body, req: Request) => Promise<Refusal | null>;

function bodyGuard(check: Check): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scope = await scopeFor(req);
      if (!scope) return next();
      const refusal = await check(scope, (req.body ?? {}) as Body, req);
      if (!refusal) return next();
      res.status(refusal.status).json({ error: refusal.error, ...(refusal.code ? { code: refusal.code } : {}) });
    } catch (error) {
      console.error('[Delegation] Scope body guard failed:', (error as Error).message);
      res.status(500).json({ error: 'Access check failed' }); // never fall through on error
    }
  };
}

const notFound = (what: string): Refusal => ({ status: 404, error: `${what} not found` });
const CREDENTIALS = ['dnsCredentialId', 'acmeCredentialId'] as const;
const CREDENTIAL_REFUSAL: Refusal = { status: 403, error: 'DNS / ACME credentials are managed by an administrator', code: 'SHARED_CREDENTIAL_FORBIDDEN' };
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** A granted, non-Master container. */
async function instanceOk(scope: Scope, id: unknown): Promise<boolean> {
  const traefikId = str(id);
  return !!traefikId && (await prisma.traefikInstance.count({ where: withScope({ id: traefikId }, scopeWhere.observableInstance(scope)) })) > 0;
}

/** P1 v2 — a scoped operator USING a granted backend on `port` (404 when not granted: no oracle). */
async function grantedUse(grantee: string, backendId: string, port: number | null): Promise<Refusal | null> {
  const g = await grantOf(grantee, backendId);
  return g ? useRefusal(g, port) : notFound('Backend');
}

const HOST_UNAVAILABLE: Refusal = { status: 409, error: 'This host is already used outside your perimeter', code: 'BACKEND_HOST_UNAVAILABLE' };

/**
 * G1 — a host with NO backend row can still be another perimeter's target: a route's serviceUrl (a TCP / UDP route
 * targets it directly). Compared with the parser that reads the written URL (urlHost: no parser differential); a route
 * is outside when its domain's container is not granted (an unassigned domain included). Read only. A host that IS a
 * row is governed by its row (exclusivity / grants), never by this — a granted shared backend stays usable.
 */
async function urlTargetOutside(scope: Scope, host: string): Promise<boolean> {
  const routes = await prisma.route.findMany({
    where: { serviceUrl: { contains: host, mode: 'insensitive' } },
    select: { serviceUrl: true, domain: { select: { traefikId: true } } },
  });
  const target = host.toLowerCase();
  return routes.some((r) => !scope.instanceIds.includes(r.domain?.traefikId ?? '') && urlHost(r.serviceUrl)?.toLowerCase() === target);
}

/**
 * A host a delegated account writes. `use`: a junction / route URL on `port` (a granted backend's mode applies);
 * `create`: a host unknown so far becomes a backend / a target (a scoped operator needs its canCreateBackends flag).
 */
async function hostRefusal(scope: Scope, host: string | null, opts: { use?: boolean; port?: number | null; create?: boolean } = {}): Promise<Refusal | null> {
  if (!host) return null;
  const unsafe = await delegatedHostRefusal(scope, host);
  if (unsafe) return unsafe;
  // case-insensitive: a host differing only by case is the same host (legacy mixed-case rows included)
  const existing = await prisma.backend.findFirst({ where: { host: { equals: host, mode: 'insensitive' } }, select: { id: true } });
  if (existing ? !(await isInScope(scope, 'backend', existing.id)) : await urlTargetOutside(scope, host)) return HOST_UNAVAILABLE;
  if (!scope.grantee) return null;
  if (existing) return opts.use ? grantedUse(scope.grantee, existing.id, opts.port ?? null) : null;
  return opts.create && !(await mayCreateBackends(scope.grantee)) ? BACKEND_CREATE_FORBIDDEN : null;
}

/**
 * The host a route's serviceUrl targets. A TCP / UDP serviceUrl is `host:port` with no scheme (`new URL` alone read it as
 * a scheme and gave an EMPTY host — the guard then let it through): parsed as `tcp://host:port`. Unreadable → the raw text,
 * which the delegated check refuses (not an IP) and the case-insensitive lookup never matches.
 */
function urlHost(url: unknown): string | null {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) return null;
  try {
    const host = new URL(raw.includes('://') ? raw : `tcp://${raw}`).hostname.replace(/^\[|\]$/g, '');
    return host || raw;
  } catch { return raw; }
}

/** The port a route URL targets (explicit, else the scheme's default), null when unreadable. */
function urlPort(url: unknown): number | null {
  const raw = typeof url === 'string' ? url.trim() : '';
  try {
    const u = new URL(raw.includes('://') ? raw : `tcp://${raw}`);
    return u.port ? Number(u.port) : ({ 'http:': 80, 'https:': 443 } as Record<string, number>)[u.protocol] ?? null;
  } catch { return null; }
}

interface Junction { id?: string; backendId: string; port: number; protocol: string; weight: number }
const sameJunction = (j: Junction, backendId: string, e: Body) =>
  j.backendId === backendId && j.port === e.port && j.protocol === (str(e.protocol) ?? 'http') && j.weight === (typeof e.weight === 'number' ? e.weight : 1);

/**
 * Backend entries of a service ({ backendId } or { host }). `current`: the service's junctions (an edit) — for a scoped
 * operator an entry identical to an existing junction is left alone. The junctions it cannot detach (a LOCKED backend's,
 * a backend not granted to it) are PRESERVED by the handler whatever the list says (preservedJunctionIds) — silently:
 * an omission is no change, and the response never shows a backend it cannot see.
 */
async function backendsRefusal(scope: Scope, entries: unknown, current: Junction[] = []): Promise<Refusal | null> {
  const list = Array.isArray(entries) ? (entries as Body[]) : [];
  const resolved: Array<{ entry: Body; backendId: string | null }> = [];
  for (const entry of list) {
    const byId = str(entry.backendId);
    if (byId && !(await isInScope(scope, 'backend', byId))) return notFound('Backend');
    const host = str(entry.host);
    const backendId = byId ?? (scope.grantee && host
      ? (await prisma.backend.findFirst({ where: { host: { equals: host, mode: 'insensitive' } }, select: { id: true } }))?.id ?? null
      : null);
    resolved.push({ entry, backendId });
  }
  for (const { entry, backendId } of resolved) {
    if (scope.grantee && backendId && current.some((j) => sameJunction(j, backendId, entry))) continue; // unchanged
    const port = typeof entry.port === 'number' ? entry.port : null;
    const refusal = str(entry.backendId)
      ? (scope.grantee ? await grantedUse(scope.grantee, backendId!, port) : null)
      : await hostRefusal(scope, str(entry.host), { use: true, port, create: true });
    if (refusal) return refusal;
  }
  return null;
}

/** P1 v2 — the junctions a scoped operator cannot detach: a LOCKED backend's, or a backend not granted to it. */
async function protectedJunctionIds(grantee: string, current: Junction[]): Promise<string[]> {
  const ids: string[] = [];
  for (const j of current) {
    const g = await grantOf(grantee, j.backendId);
    if (j.id && (!g || g.mode === 'LOCKED')) ids.push(j.id);
  }
  return ids;
}

/** What scopedServiceBackends found protected on this request (none for anyone but a scoped operator). */
export const preservedJunctionIds = (req: Request): string[] => (req as Request & { preservedJunctions?: string[] }).preservedJunctions ?? [];

/**
 * G2 — a route URL naming one of ITS service's junctions (same host and port, a backend the account sees): the target is
 * that junction, already governed by the backend rules (the URL the UI derives from the service's primary backend).
 */
async function urlIsServiceJunction(scope: Scope, serviceId: string | null, url: unknown): Promise<boolean> {
  const host = urlHost(url); const port = urlPort(url);
  if (!serviceId || !host || port === null) return false;
  const junctions = await prisma.serviceBackend.findMany({ where: { serviceId, port, backend: { host: { equals: host, mode: 'insensitive' } } }, select: { backendId: true } });
  for (const j of junctions) if (await isInScope(scope, 'backend', j.backendId)) return true;
  return false;
}

/**
 * The target a route URL writes — linked to a service or not (G2: a TCP / UDP route serves its serviceUrl directly, a
 * service-less HTTP one too): one of its service's junctions, or a host under every host rule (floor, other perimeters,
 * grants, the creation flag).
 */
async function routeUrlRefusal(scope: Scope, serviceId: string | null, url: unknown, req?: Request): Promise<Refusal | null> {
  if (await urlIsServiceJunction(scope, serviceId, url)) return null;
  const refusal = await hostRefusal(scope, urlHost(url), { use: true, port: urlPort(url), create: true });
  if (!refusal && req) (req as Request & { newRouteTarget?: boolean }).newRouteTarget = true;
  return refusal;
}

/** G2 — this request's route URL was allowed as a NEW target (not a junction, not the same as now): the handler makes it a row. */
export const newRouteTarget = (req: Request): boolean => (req as Request & { newRouteTarget?: boolean }).newRouteTarget === true;

/** The service a route links (an existing one in the perimeter, or the one its URL will create) and its URL's target. */
async function routeTargetRefusal(scope: Scope, entry: Body, req: Request): Promise<Refusal | null> {
  const serviceId = str(entry.serviceId);
  if (serviceId && !(await isInScope(scope, 'service', serviceId))) return notFound('Service');
  return routeUrlRefusal(scope, serviceId, entry.serviceUrl, req);
}

const sameTarget = (a: unknown, b: unknown) => !!urlHost(a) && urlHost(a)?.toLowerCase() === urlHost(b)?.toLowerCase() && urlPort(a) === urlPort(b);

export const scopedDomainCreate: RequestHandler = bodyGuard(async (scope, body) => {
  if (!(await instanceOk(scope, body.traefikId))) return notFound('Instance');
  return CREDENTIALS.some((k) => body[k] != null) ? CREDENTIAL_REFUSAL : null;
});

export const scopedDomainUpdate: RequestHandler = bodyGuard(async (scope, body, req) => {
  if ('traefikId' in body && !(await instanceOk(scope, body.traefikId))) return notFound('Instance');
  if (!CREDENTIALS.some((k) => k in body)) return null;
  const current = await prisma.domain.findUnique({ where: { id: String(req.params.id) }, select: { dnsCredentialId: true, acmeCredentialId: true } });
  return CREDENTIALS.some((k) => k in body && (body[k] ?? null) !== (current?.[k] ?? null)) ? CREDENTIAL_REFUSAL : null;
});

/** Re-assigning a domain: the target container must be granted too (never « unassigned »). */
export const scopedDomainAssign: RequestHandler = bodyGuard(async (scope, body) => ((await instanceOk(scope, body.traefikId)) ? null : notFound('Instance')));

export const scopedRouteCreate: RequestHandler = bodyGuard(async (scope, body, req) => {
  if (!(await isInScope(scope, 'domain', String(body.domainId)))) return notFound('Domain');
  return routeTargetRefusal(scope, body, req);
});

export const scopedRouteUpdate: RequestHandler = bodyGuard(async (scope, body, req) => {
  if ('domainId' in body && !(await isInScope(scope, 'domain', String(body.domainId)))) return notFound('Domain');
  const serviceId = str(body.serviceId);
  if (serviceId && !(await isInScope(scope, 'service', serviceId))) return notFound('Service');
  // a TCP / UDP route (and an HTTP one over a junction-less service) targets its serviceUrl DIRECTLY: an edited one obeys
  // the host rules — unless it names the same target as now (the UI re-sends it with every edit) or a junction of the
  // route's service (G2). G3b: an edit that makes the URL live (HTTP → TCP / UDP…) is a rewrite, unchanged URL or not.
  const current = await prisma.route.findUnique({ where: { id: String(req.params.id) }, select: { serviceUrl: true, serviceId: true, type: true } });
  const linked = 'serviceId' in body ? serviceId : current?.serviceId ?? null;
  const goesLive = !!current && !(await urlIsLive(current.type, current.serviceId)) && (await urlIsLive(str(body.type) ?? current.type, linked));
  if (!('serviceUrl' in body) && !goesLive) return null;
  const url = 'serviceUrl' in body ? body.serviceUrl : current?.serviceUrl;
  if (!goesLive && sameTarget(url, current?.serviceUrl)) return null;
  return routeUrlRefusal(scope, linked, url, req);
});

/**
 * G3b — a route's serviceUrl is its LIVE target when the route is routed by it: linked to a service (a route without one
 * is never routed) and TCP / UDP, or HTTP over a service with no junction (the fallback).
 */
async function urlIsLive(type: string, serviceId: string | null): Promise<boolean> {
  if (!serviceId) return false;
  return type !== 'HTTP' || (await prisma.serviceBackend.count({ where: { serviceId } })) === 0;
}

export const scopedRouteBulk: RequestHandler = bodyGuard(async (scope, body) => {
  if (!(await isInScope(scope, 'domain', String(body.domainId)))) return notFound('Domain');
  for (const entry of Array.isArray(body.routes) ? (body.routes as Body[]) : []) {
    const serviceId = str(entry.serviceId);
    if (serviceId && !(await isInScope(scope, 'service', serviceId))) return notFound('Service');
    const refusal = await routeUrlRefusal(scope, null, entry.serviceUrl); // the handler links no service: no junction exemption
    if (refusal) return refusal;
  }
  return null;
});

/** Service create / update: its `backends` list. */
export const scopedServiceBackends: RequestHandler = bodyGuard(async (scope, body, req) => {
  if (body.backends === undefined) return null;
  const current = scope.grantee && req.params.id
    ? await prisma.serviceBackend.findMany({ where: { serviceId: String(req.params.id) }, select: { id: true, backendId: true, port: true, protocol: true, weight: true } })
    : [];
  const refusal = await backendsRefusal(scope, body.backends, current);
  if (!refusal && scope.grantee) (req as Request & { preservedJunctions?: string[] }).preservedJunctions = await protectedJunctionIds(scope.grantee, current);
  return refusal;
});
/** Attaching ONE backend to a service. */
export const scopedBackendAttach: RequestHandler = bodyGuard(async (scope, body) => backendsRefusal(scope, [body]));
/** Creating a backend (idempotent on host): never hands back a backend of another perimeter. */
export const scopedBackendCreate: RequestHandler = bodyGuard(async (scope, body) => hostRefusal(scope, str(body.host), { create: true }));
/**
 * Editing an own backend (scopedBackend checked the row): a new host obeys the same rules as a created one — and, G3,
 * re-pointing it IS adding a host: a scoped operator needs its creation flag, FULL access or not. The host the UI re-sends
 * unchanged with every edit is no re-pointing (name, description, tags stay editable) — nor a host write at all (G-dns).
 */
export const scopedBackendUpdate: RequestHandler = bodyGuard(async (scope, body, req) => {
  if (!('host' in body)) return null;
  const current = await prisma.backend.findUnique({ where: { id: String(req.params.id) }, select: { host: true } });
  // G-dns: the stored host re-sent EXACTLY is no host write — never re-judged by the floor (a grandfathered DNS name stays
  // editable); any other value is judged in full (the schema has already folded the case: one spelling)
  if (current && body.host === current.host) return null;
  return hostRefusal(scope, str(body.host), { create: str(body.host)?.toLowerCase() !== current?.host.toLowerCase() });
});
