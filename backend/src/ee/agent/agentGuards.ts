// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T6b — the agent routes' guards, FIRST in each chain (the scoped inventory checks it): who may reach an agent
 * route at all (an admin, an operator — operatorScope.ts), and, for a SCOPED operator, the 1:1 rule on the agent / the
 * backend / the route the request names, plus the domains its body names (perimeter, deployment). An admin and a global
 * operator pass straight through (the handlers keep their own 404s). Refusals: anyone else → 403 AGENT_FORBIDDEN; a
 * scoped operator outside the rule → 404, like a missing id (no oracle).
 */
import type { NextFunction, Request, Response } from 'express';
import prisma from '../../config/database.js';
import { agentAccess, mayManageAgent, type AgentAccess } from './operatorScope.js';

const FORBIDDEN = { error: 'Only an administrator, or an operator the backend is exclusively to, may manage a certificate agent', code: 'AGENT_FORBIDDEN' };
type Mw = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
type Scoped = Extract<AgentAccess, { kind: 'scoped' }>;

/** Runs `check` for a scoped operator only (404 when it says no); 403 for anyone else than an admin / operator. */
function guard(check: (req: Request, access: Scoped) => Promise<boolean>, notFound: string): Mw {
  return async (req, res, next) => {
    try {
      const access = await agentAccess(req);
      (req as Request & { agentAccess?: AgentAccess }).agentAccess = access;
      if (access.kind === 'none') return res.status(403).json(FORBIDDEN);
      if (access.kind === 'all' || (await check(req, access))) return next();
      return res.status(404).json({ error: `${notFound} not found` });
    } catch (e) {
      console.error('[Agent] access check failed:', (e as Error).message);
      return res.status(500).json({ error: 'Access check failed' });
    }
  };
}

/** The access resolved by the guard (a handler filtering a list for a scoped operator). */
export const accessOf = (req: Request): AgentAccess => (req as Request & { agentAccess?: AgentAccess }).agentAccess ?? { kind: 'none' };

const backendOfAgent = async (id: string) => (await prisma.certConsumer.findFirst({ where: { id, backendId: { not: null } }, select: { backendId: true } }))?.backendId ?? null;
const onInstances = async (domainIds: string[], access: Scoped) => {
  const rows = await prisma.domain.findMany({ where: { id: { in: domainIds } }, select: { traefikId: true } });
  return rows.length === new Set(domainIds).size && rows.every((d) => !!d.traefikId && access.scope.instanceIds.includes(d.traefikId));
};

/** Any agent route reachable: an admin / an operator (a list then filtered by the handler). */
export const agentReader: Mw = guard(async () => true, 'agent');
/** `:backendId` — the agent of this backend (enrollment). */
export const agentByBackend: Mw = guard((req) => mayManageAgent(req, req.params.backendId), 'backend');
/** `:id` — this agent (its backend's rule). */
export const agentById: Mw = guard(async (req) => {
  const backendId = await backendOfAgent(req.params.id);
  return !!backendId && mayManageAgent(req, backendId);
}, 'agent');
/** `:routeId` — a host of a domain on its instances; its attached agent, if any, its own (passthrough). */
export const agentByRoute: Mw = guard(async (req, access) => {
  const route = await prisma.route.findUnique({ where: { id: req.params.routeId }, select: { domain: { select: { id: true, traefikId: true, agentDeployments: { select: { consumer: { select: { backendId: true } } } } } } } }).catch(() => null);
  if (!route?.domain.traefikId || !access.scope.instanceIds.includes(route.domain.traefikId)) return false;
  const backends = route.domain.agentDeployments.map((d) => d.consumer.backendId).filter((b): b is string => !!b);
  for (const b of backends) if (!(await mayManageAgent(req, b, route.domain.id))) return false;
  return true;
}, 'route');
/** Body `domainIds` (the broker perimeter): every one on its instances. After agentById. */
export const scopedPerimeterBody: Mw = guard(async (req, access) => onInstances((req.body as { domainIds: string[] }).domainIds, access), 'domain');
/** Body `domainId` of a deployment: required for a scoped operator, on its instances, under the agent's rule. After agentById. */
export const scopedDeploymentBody: Mw = guard(async (req) => {
  const domainId = (req.body as { domainId?: string | null }).domainId;
  const backendId = await backendOfAgent(req.params.id);
  return !!domainId && !!backendId && mayManageAgent(req, backendId, domainId);
}, 'domain');

/** Lot T6-renfort — the head guards: every route under /api/agent starts with one of them (tests/ee/agent-routes-guarded). */
export const AGENT_HEAD_GUARDS: readonly Mw[] = [agentReader, agentByBackend, agentById, agentByRoute];
/**
 * Lot T6-renfort — the agent routes deliberately WITHOUT a head guard, each with why. Anything else under /api/agent
 * without one fails tests/ee/agent-routes-guarded.test.ts, naming the route.
 */
export const UNGUARDED_AGENT_ROUTES: Readonly<Record<string, string>> = {
  'GET /api/agent/services/:serviceId': 'read-only « served by » of the service page (services:read); refused to every scoped / client account by the gate (scopedDeniedRoutes, clientDeniedRoutes)',
};
