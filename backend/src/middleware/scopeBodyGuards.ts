// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — body guards for a scoped OPERATOR's creations and edits. A creation has no id to
 * check: what must be in the perimeter is every resource its body REFERENCES (the container a
 * domain is attached to, the domain of a route, the service and backends it links). Mounted after
 * validateBody (the body is the parsed one) and before the handler; no effect for unscoped accounts.
 *  - a reference outside the perimeter answers 404, like a missing id (no oracle);
 *  - attaching by host a backend that already exists outside the perimeter answers 409
 *    BACKEND_HOST_UNAVAILABLE (host is unique: the alternative would be sharing it silently), compared case-insensitively;
 *  - every host a delegated account writes (create, attach, service list, route URL, EDIT) is an IPv4 literal checked by
 *    delegatedHost.ts (no name, no other perimeter's VPN machine, nothing of the CentralDispatch host);
 *  - the shared DNS / ACME credentials of a domain stay the admin's (403).
 */
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import prisma from '../config/database.js';
import { scopeFor, scopeWhere, withScope, isInScope, type Scope } from '../utils/scope.js';
import { delegatedHostRefusal } from './delegatedHost.js';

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

async function hostRefusal(scope: Scope, host: string | null): Promise<Refusal | null> {
  if (!host) return null;
  const unsafe = await delegatedHostRefusal(scope, host);
  if (unsafe) return unsafe;
  // case-insensitive: a host differing only by case is the same host (legacy mixed-case rows included)
  const existing = await prisma.backend.findFirst({ where: { host: { equals: host, mode: 'insensitive' } }, select: { id: true } });
  if (!existing || (await isInScope(scope, 'backend', existing.id))) return null;
  return { status: 409, error: 'This host is already used outside your perimeter', code: 'BACKEND_HOST_UNAVAILABLE' };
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

/** Backend entries of a service ({ backendId } or { host }). */
async function backendsRefusal(scope: Scope, entries: unknown): Promise<Refusal | null> {
  for (const entry of Array.isArray(entries) ? (entries as Body[]) : []) {
    const backendId = str(entry.backendId);
    if (backendId && !(await isInScope(scope, 'backend', backendId))) return notFound('Backend');
    const refusal = await hostRefusal(scope, str(entry.host));
    if (refusal) return refusal;
  }
  return null;
}

/** The service a route links: an existing one in the perimeter, or the one its URL will create. */
async function routeTargetRefusal(scope: Scope, entry: Body): Promise<Refusal | null> {
  const serviceId = str(entry.serviceId);
  if (serviceId) return (await isInScope(scope, 'service', serviceId)) ? null : notFound('Service');
  return hostRefusal(scope, urlHost(entry.serviceUrl));
}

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

export const scopedRouteCreate: RequestHandler = bodyGuard(async (scope, body) => {
  if (!(await isInScope(scope, 'domain', String(body.domainId)))) return notFound('Domain');
  return routeTargetRefusal(scope, body);
});

export const scopedRouteUpdate: RequestHandler = bodyGuard(async (scope, body) => {
  if ('domainId' in body && !(await isInScope(scope, 'domain', String(body.domainId)))) return notFound('Domain');
  const serviceId = str(body.serviceId);
  if (serviceId && !(await isInScope(scope, 'service', serviceId))) return notFound('Service');
  // a TCP / UDP route (and a service-less HTTP one) targets its serviceUrl DIRECTLY: an edited one obeys the host rules
  return 'serviceUrl' in body ? hostRefusal(scope, urlHost(body.serviceUrl)) : null;
});

export const scopedRouteBulk: RequestHandler = bodyGuard(async (scope, body) => {
  if (!(await isInScope(scope, 'domain', String(body.domainId)))) return notFound('Domain');
  for (const entry of Array.isArray(body.routes) ? (body.routes as Body[]) : []) {
    const refusal = await routeTargetRefusal(scope, entry);
    if (refusal) return refusal;
  }
  return null;
});

/** Service create / update: its `backends` list. */
export const scopedServiceBackends: RequestHandler = bodyGuard(async (scope, body) => backendsRefusal(scope, body.backends));
/** Attaching ONE backend to a service. */
export const scopedBackendAttach: RequestHandler = bodyGuard(async (scope, body) => backendsRefusal(scope, [body]));
/** Creating a backend (idempotent on host): never hands back a backend of another perimeter. */
export const scopedBackendCreate: RequestHandler = bodyGuard(async (scope, body) => hostRefusal(scope, str(body.host)));
/** Editing an own backend (scopedBackend checked the row): a new host obeys the same rules as a created one. */
export const scopedBackendUpdate: RequestHandler = bodyGuard(async (scope, body) => ('host' in body ? hostRefusal(scope, str(body.host)) : null));
